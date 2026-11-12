"""Luồng K: quản trị nội dung. Quản trị không có đường nào đọc nội dung hồ sơ của doanh nghiệp."""
import csv
import io
from datetime import date

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from . import payments
from .assistant import chunk_text
from .core import DEFAULT_SETTINGS, L, admin_user, audit, get_setting, notify, set_setting
from .db import get_db
from .extract import extract_text
from .models import (Assessment, Audit, Bank, Booking, ChatMessage, Company, CriteriaVersion, Criterion, DossierCode, KChunk, KDoc,
                     Order, Result, Review, Slot, User, now)
from .views import booking_out, criterion_out, order_out, user_out

router = APIRouter(prefix="/api/admin", dependencies=[Depends(admin_user)])


@router.get("/stats")
def stats(db: Session = Depends(get_db)):
    count = lambda model, *where: db.scalar(select(func.count()).select_from(model).where(*where))  # noqa: E731
    deep = [a for a in db.scalars(select(Assessment)) if a.deep and a.deep.get("summary")]
    eligible = sum(1 for a in deep if a.deep["summary"]["eligible"])
    missing = db.execute(select(Result.criterion_id, func.count()).where(Result.status.in_(["missing", "fail"])).group_by(Result.criterion_id)
                         .order_by(func.count().desc()).limit(5)).all()
    reviews = count(Review)
    return {
        "companies": count(Company), "assessments": count(Assessment), "deep_checked": len(deep),
        "eligible_rate": round(100 * eligible / len(deep)) if deep else None,
        "codes": count(DossierCode), "paid_orders": count(Order, Order.status == "paid"),
        "revenue": db.scalar(select(func.coalesce(func.sum(Order.amount - Order.refund_amount), 0)).where(Order.status.in_(["paid", "refunded"]))),
        "top_missing": [{"criterion": criterion_out(db.get(Criterion, cid)), "count": n} for cid, n in missing],
        "verifier_disagree_rate": round(100 * count(Review, Review.verdict == "reject") / reviews) if reviews else None,
        "pending_verifiers": count(User, User.role == "verifier", User.verifier_status == "pending"),
        "chat_flags": count(ChatMessage, ChatMessage.rating == "down", ChatMessage.reviewed.is_(False)),
        "by_status": dict(db.execute(select(Assessment.status, func.count()).group_by(Assessment.status)).all()),
        "revenue_by_service": {svc: {"orders": n, "amount": int(amt or 0)} for svc, n, amt in db.execute(
            select(Order.service, func.count(), func.sum(Order.amount - Order.refund_amount))
            .where(Order.status.in_(["paid", "refunded"])).group_by(Order.service)).all()},
        "pending_orders": count(Order, Order.status == "pending"),
        "refunded": db.scalar(select(func.coalesce(func.sum(Order.refund_amount), 0))),
        "verdicts": dict(db.execute(select(Review.verdict, func.count()).group_by(Review.verdict)).all()),
        "levels": _levels(db),
        "upcoming": [{"id": b.id, "company": b.assessment.company.name, "verifier": b.verifier.name, "appointment": b.appointment.isoformat(),
                      "result_date": b.result_date.isoformat(), "status": b.status}
                     for b in db.scalars(select(Booking).where(Booking.status.in_(["confirmed", "in_progress", "needs_supplement"]))
                                         .order_by(Booking.appointment).limit(6))],
        "recent": [{"at": a.at.isoformat(), "email": a.email, "action": a.action, "target": a.target}
                   for a in db.scalars(select(Audit).where(Audit.action.notin_(["assistant_ask", "document_view"])).order_by(Audit.id.desc()).limit(10))],
        "knowledge_docs": count(KDoc, KDoc.status == "active"),
        "banks": count(Bank), "banks_stale": count(Bank, Bank.reviewed_at < date.fromordinal(date.today().toordinal() - 90)),
        "criteria_version": db.scalar(select(CriteriaVersion.label).where(CriteriaVersion.status == "published")),
        "users": dict(db.execute(select(User.role, func.count()).where(User.role.isnot(None)).group_by(User.role)).all()),
    }


def _levels(db: Session) -> dict:
    out = {"self": 0, "auto": 0, "verified": 0}
    for a in db.scalars(select(Assessment)):
        s = (a.deep or {}).get("summary")
        out[s["level"] if s else "self"] += 1
    return out


# ---------- Bộ tiêu chí có phiên bản ----------

@router.get("/versions")
def versions(db: Session = Depends(get_db)):
    out = []
    for v in db.scalars(select(CriteriaVersion).order_by(CriteriaVersion.id.desc())):
        used = db.scalar(select(func.count()).select_from(Assessment).where(Assessment.version_id == v.id))
        out.append({"id": v.id, "label": v.label, "status": v.status, "note": v.note, "criteria": len(v.criteria), "assessments": used,
                    "published_at": v.published_at.isoformat() if v.published_at else None})
    return out


@router.get("/versions/{vid}")
def version_detail(vid: int, db: Session = Depends(get_db)):
    v = db.get(CriteriaVersion, vid)
    if not v:
        raise HTTPException(404, "not_found")
    return {"id": v.id, "label": v.label, "status": v.status, "note": v.note, "criteria": [criterion_out(c) for c in v.criteria]}


class VersionIn(BaseModel):
    label: str = Field(min_length=2, max_length=120)
    note: str = ""
    clone_from: int | None = None


@router.post("/versions")
def create_version(body: VersionIn, request: Request, user: User = Depends(admin_user), db: Session = Depends(get_db)):
    v = CriteriaVersion(label=body.label, note=body.note)
    db.add(v)
    db.flush()
    if body.clone_from:
        src = db.get(CriteriaVersion, body.clone_from)
        if not src:
            raise HTTPException(404, "not_found")
        for c in src.criteria:
            db.add(Criterion(version_id=v.id, code=c.code, grp=c.grp, kind=c.kind, title=c.title, description=c.description, evidence=c.evidence,
                             legal_basis=c.legal_basis, keywords=c.keywords, applies=c.applies, position=c.position))
    audit(db, request, user, "version_create", v.label)
    db.commit()
    return {"id": v.id}


def _draft(db: Session, vid: int) -> CriteriaVersion:
    v = db.get(CriteriaVersion, vid)
    if not v:
        raise HTTPException(404, "not_found")
    if v.status != "draft":
        raise HTTPException(409, "version_not_draft")  # phiên bản đã công bố không sửa được: hồ sơ cũ phải giữ nguyên
    return v


class CriterionIn(BaseModel):
    code: str = Field(min_length=1, max_length=20)
    grp: str = Field(pattern="^[ESG]$")
    kind: str = Field(pattern="^(mandatory|voluntary)$")
    title: dict
    description: dict = {}
    evidence: dict = {}
    legal_basis: str = ""
    keywords: list[str] = []
    applies: dict | None = None
    position: int = 0


@router.post("/versions/{vid}/criteria")
def add_criterion(vid: int, body: CriterionIn, db: Session = Depends(get_db)):
    v = _draft(db, vid)
    c = Criterion(version_id=v.id, **body.model_dump())
    db.add(c)
    db.commit()
    return criterion_out(c)


@router.put("/criteria/{cid}")
def update_criterion(cid: int, body: CriterionIn, db: Session = Depends(get_db)):
    c = db.get(Criterion, cid)
    if not c:
        raise HTTPException(404, "not_found")
    _draft(db, c.version_id)
    for k, v in body.model_dump().items():
        setattr(c, k, v)
    db.commit()
    return criterion_out(c)


@router.delete("/criteria/{cid}")
def delete_criterion(cid: int, db: Session = Depends(get_db)):
    c = db.get(Criterion, cid)
    if not c:
        raise HTTPException(404, "not_found")
    _draft(db, c.version_id)
    db.delete(c)
    db.commit()
    return {"ok": True}


@router.post("/versions/{vid}/import")
async def import_criteria(vid: int, file: UploadFile = File(...), replace: bool = Form(True), db: Session = Depends(get_db)):
    """Nhập danh mục tiêu chí từ CSV (UTF-8). Cột: code, grp, kind, title_vi, title_en, description_vi, evidence_vi, legal_basis, keywords (cách nhau bằng ;)."""
    v = _draft(db, vid)
    text = (await file.read()).decode("utf-8-sig", errors="replace")
    rows = list(csv.DictReader(io.StringIO(text)))
    errors, items = [], []
    for i, r in enumerate(rows, start=2):
        r = {(k or "").strip().lower(): (val or "").strip() for k, val in r.items()}
        if not r.get("code") or r.get("grp") not in ("E", "S", "G") or r.get("kind") not in ("mandatory", "voluntary") or not r.get("title_vi"):
            errors.append(f"Dòng {i}: thiếu code/title_vi hoặc grp, kind không hợp lệ")
            continue
        items.append(Criterion(version_id=v.id, code=r["code"], grp=r["grp"], kind=r["kind"], position=i,
                               title=L(r["title_vi"], r.get("title_en") or r["title_vi"]),
                               description=L(r.get("description_vi", ""), r.get("description_en", "")),
                               evidence=L(r.get("evidence_vi", ""), r.get("evidence_en", "")), legal_basis=r.get("legal_basis", ""),
                               keywords=[k.strip() for k in r.get("keywords", "").split(";") if k.strip()]))
    if errors:
        raise HTTPException(422, {"errors": errors[:20]})
    if replace:
        for c in list(v.criteria):
            db.delete(c)
    db.add_all(items)
    db.commit()
    return {"imported": len(items)}


@router.post("/versions/{vid}/publish")
def publish_version(vid: int, request: Request, user: User = Depends(admin_user), db: Session = Depends(get_db)):
    v = _draft(db, vid)
    kinds = {c.kind for c in v.criteria}
    groups = {c.grp for c in v.criteria if c.kind == "voluntary"}
    if kinds != {"mandatory", "voluntary"} or groups != {"E", "S", "G"}:
        raise HTTPException(409, "version_incomplete")
    for old in db.scalars(select(CriteriaVersion).where(CriteriaVersion.status == "published")):
        old.status = "retired"  # đợt đánh giá và mã hồ sơ cũ vẫn trỏ về phiên bản cũ
    v.status, v.published_at = "published", now()
    audit(db, request, user, "version_publish", v.label)
    db.commit()
    return {"ok": True}


# ---------- Kho tri thức ----------

@router.get("/knowledge")
def knowledge(db: Session = Depends(get_db)):
    return [{"id": d.id, "title": d.title, "issuer": d.issuer, "grp": d.grp, "lang": d.lang, "url": d.url, "status": d.status,
             "effective": d.effective.isoformat() if d.effective else None, "chunks": len(d.chunks)}
            for d in db.scalars(select(KDoc).order_by(KDoc.id.desc()))]


@router.post("/knowledge")
async def add_knowledge(request: Request, title: str = Form(...), issuer: str = Form(""), grp: str = Form("domestic"), lang: str = Form("vi"),
                        url: str = Form(""), effective: str = Form(""), text: str = Form(""), file: UploadFile | None = File(None),
                        user: User = Depends(admin_user), db: Session = Depends(get_db)):
    if file is not None and file.filename:
        import tempfile
        from pathlib import Path

        ext = "." + file.filename.rsplit(".", 1)[-1].lower()
        data = await file.read()
        if ext in (".txt", ".md"):
            text = data.decode("utf-8", errors="replace")
        elif ext in (".pdf", ".docx"):
            with tempfile.NamedTemporaryFile(suffix=ext) as tmp:
                tmp.write(data)
                tmp.flush()
                text = "\n".join(extract_text(Path(tmp.name), ext)["pages"])
        else:
            raise HTTPException(422, "bad_type")
    chunks = chunk_text(text)
    if not chunks:
        raise HTTPException(422, "empty_text")
    d = KDoc(title=title.strip(), issuer=issuer.strip(), grp=grp, lang=lang if lang in ("vi", "en") else "vi", url=url.strip(),
             effective=date.fromisoformat(effective) if effective else None)
    d.chunks = [KChunk(ref=ref, text=t) for ref, t in chunks]
    db.add(d)
    audit(db, request, user, "knowledge_add", d.title, chunks=len(chunks))
    db.commit()
    return {"id": d.id, "chunks": len(chunks)}


class StatusIn(BaseModel):
    status: str


@router.post("/knowledge/{did}/status")
def knowledge_status(did: int, body: StatusIn, db: Session = Depends(get_db)):
    d = db.get(KDoc, did)
    if not d or body.status not in ("active", "expired"):
        raise HTTPException(404, "not_found")
    d.status = body.status  # văn bản hết hiệu lực được đánh dấu chứ không xoá
    db.commit()
    return {"ok": True}


@router.delete("/knowledge/{did}")
def knowledge_delete(did: int, request: Request, user: User = Depends(admin_user), db: Session = Depends(get_db)):
    d = db.get(KDoc, did)
    if not d:
        raise HTTPException(404, "not_found")
    audit(db, request, user, "knowledge_delete", d.title)
    db.delete(d)
    db.commit()
    return {"ok": True}


# ---------- Danh bạ ngân hàng ----------

class BankIn(BaseModel):
    bank: str = Field(min_length=2)
    product: str = Field(min_length=2)
    product_type: str = "loan"
    target: str = ""
    conditions: str = ""
    url: str = ""
    source: str = ""
    industries: list[str] = []
    sizes: list[str] = []
    reviewed_at: date | None = None


@router.post("/banks")
def bank_create(body: BankIn, db: Session = Depends(get_db)):
    b = Bank(**{**body.model_dump(), "reviewed_at": body.reviewed_at or date.today()})
    db.add(b)
    db.commit()
    return {"id": b.id}


@router.put("/banks/{bid}")
def bank_update(bid: int, body: BankIn, db: Session = Depends(get_db)):
    b = db.get(Bank, bid)
    if not b:
        raise HTTPException(404, "not_found")
    for k, v in {**body.model_dump(), "reviewed_at": body.reviewed_at or date.today()}.items():
        setattr(b, k, v)
    b.sample = False
    db.commit()
    return {"ok": True}


@router.delete("/banks/{bid}")
def bank_delete(bid: int, db: Session = Depends(get_db)):
    b = db.get(Bank, bid)
    if b:
        db.delete(b)
        db.commit()
    return {"ok": True}


# ---------- Chuyên viên, lịch, hoàn tiền ----------

@router.get("/verifiers")
def verifiers(db: Session = Depends(get_db)):
    out = []
    for u in db.scalars(select(User).where(User.role == "verifier").order_by(User.id.desc())):
        free = db.scalar(select(func.count()).select_from(Slot).where(Slot.verifier_id == u.id, Slot.day >= date.today(), Slot.booking_id.is_(None)))
        out.append({**user_out(u), "free_slots": free})
    return out


@router.post("/verifiers/{uid}/status")
def verifier_status(uid: int, body: StatusIn, request: Request, user: User = Depends(admin_user), db: Session = Depends(get_db)):
    u = db.get(User, uid)
    if not u or u.role != "verifier" or body.status not in ("approved", "rejected", "pending"):
        raise HTTPException(404, "not_found")
    if body.status == "approved" and not u.contractor_agreed_at:
        raise HTTPException(409, "contractor_agreement_missing")
    u.verifier_status = body.status
    if body.status == "approved":
        notify(db, u, "verifier_approved", L("Tài khoản chuyên viên đã được duyệt", "Your verifier account was approved"),
               L("Hãy khai lịch rảnh để bắt đầu nhận hồ sơ.", "Add your availability to start receiving dossiers."), "/verifier")
    audit(db, request, user, "verifier_status", u.email, status=body.status)
    db.commit()
    return user_out(u)


@router.get("/bookings")
def bookings(db: Session = Depends(get_db)):
    rows = db.scalars(select(Booking).order_by(Booking.id.desc()).limit(200))
    return [{**booking_out(db, b), "company": b.assessment.company.name, "period": b.assessment.period, "verifier_email": b.verifier.email} for b in rows]


@router.post("/bookings/{bid}/cancel")
def admin_cancel(bid: int, request: Request, user: User = Depends(admin_user), db: Session = Depends(get_db)):
    """Chuyên viên huỷ hoặc trễ hẹn: hoàn đủ cho doanh nghiệp."""
    b = db.get(Booking, bid)
    if not b:
        raise HTTPException(404, "not_found")
    out = payments.cancel_booking(db, b, by_verifier=True)
    owner = db.get(User, b.assessment.company.owner_id)
    if owner:
        notify(db, owner, "booking_changed", L("Lịch thẩm tra đã bị huỷ, phí được hoàn đủ", "Verification booking cancelled with a full refund"),
               link=f"/assessments/{b.assessment_id}/booking")
    audit(db, request, user, "booking_admin_cancel", str(b.id), **out)
    db.commit()
    return out


@router.get("/orders")
def orders(db: Session = Depends(get_db)):
    rows = db.scalars(select(Order).order_by(Order.id.desc()).limit(300))
    return [{**order_out(o), "company": db.get(Company, o.company_id).name} for o in rows]


class RefundIn(BaseModel):
    amount: int = Field(ge=1)
    note: str = Field(min_length=3)


@router.post("/orders/{code}/refund")
def refund(code: str, body: RefundIn, request: Request, user: User = Depends(admin_user), db: Session = Depends(get_db)):
    o = db.scalar(select(Order).where(Order.code == code))
    if not o or o.status != "paid" or body.amount > o.amount:
        raise HTTPException(409, "cannot_refund")
    payments.refund(db, o, body.amount, body.note)
    audit(db, request, user, "refund", o.code, amount=body.amount, note=body.note)
    db.commit()
    return order_out(o)


# ---------- Nhật ký, cài đặt, rà soát trợ lý ----------

@router.get("/audit")
def audit_log(limit: int = 200, action: str = "", db: Session = Depends(get_db)):
    q = select(Audit).order_by(Audit.id.desc()).limit(min(limit, 1000))
    if action:
        q = q.where(Audit.action == action)
    return [{"id": a.id, "email": a.email, "action": a.action, "target": a.target, "detail": a.detail, "ip": a.ip, "at": a.at.isoformat()} for a in db.scalars(q)]


@router.get("/settings")
def get_settings(db: Session = Depends(get_db)):
    return {k: get_setting(db, k) for k in DEFAULT_SETTINGS}


class SettingsIn(BaseModel):
    fees: dict[str, int]
    refund_early_rate: float = Field(gt=0.5, le=1)  # sớm hơn 7 ngày phải hoàn cao hơn 50%
    weights: dict[str, float]
    durations: dict[str, int]
    confidence: float = Field(ge=0.3, le=0.95)


@router.put("/settings")
def put_settings(body: SettingsIn, request: Request, user: User = Depends(admin_user), db: Session = Depends(get_db)):
    if set(body.fees) != set(DEFAULT_SETTINGS["fees"]) or min(body.fees.values()) < 0:
        raise HTTPException(422, "bad_fees")
    if round(body.weights.get("mandatory", 0) + body.weights.get("voluntary", 0)) != 100:
        raise HTTPException(422, "weights_must_sum_100")
    set_setting(db, "fees", body.fees)
    set_setting(db, "refund_early_rate", {"value": body.refund_early_rate})
    set_setting(db, "weights", {"mandatory": body.weights["mandatory"], "voluntary": body.weights["voluntary"]})
    set_setting(db, "durations", {"desk": max(1, body.durations.get("desk", 5)), "onsite": max(1, body.durations.get("onsite", 10))})
    set_setting(db, "confidence", {"threshold": body.confidence})
    audit(db, request, user, "settings_update", "", **body.model_dump())
    db.commit()
    return get_settings(db)


@router.get("/chat-review")
def chat_review(db: Session = Depends(get_db)):
    out = []
    for m in db.scalars(select(ChatMessage).where(ChatMessage.rating == "down", ChatMessage.reviewed.is_(False)).order_by(ChatMessage.id.desc()).limit(100)):
        q = db.scalar(select(ChatMessage).where(ChatMessage.user_id == m.user_id, ChatMessage.id < m.id, ChatMessage.role == "user").order_by(ChatMessage.id.desc()))
        out.append({"id": m.id, "question": q.content if q else "", "answer": m.content, "sources": m.sources, "at": m.at.isoformat()})
    return out


@router.post("/chat-review/{mid}/done")
def chat_review_done(mid: int, db: Session = Depends(get_db)):
    m = db.get(ChatMessage, mid)
    if m:
        m.reviewed = True
        db.commit()
    return {"ok": True}
