"""Luồng B–I của doanh nghiệp: hồ sơ, tiêu chí, tài liệu, kiểm tra, thanh toán, đặt lịch, mã hồ sơ, danh bạ ngân hàng."""
import hashlib
import mimetypes
import secrets
from datetime import date, timedelta

import pymupdf
from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from . import checks, codes, payments, pdf, scoring
from .config import settings
from .core import audit, business_user, current_user, get_setting, own_assessment, readable_assessment, require_company, company_of
from .db import get_db
from .jobs import enqueue
from .models import Assessment, Bank, Booking, Company, CriteriaVersion, Document, DossierCode, LookupLog, Metric, Order, User, now
from .views import (FRAMEWORKS, assessment_brief, assessment_detail, booking_out, code_out, company_out, doc_out, matching_banks,
                    order_out, verification_report)

router = APIRouter(prefix="/api")

INDUSTRIES = ["manufacturing", "agriculture", "construction", "energy", "trade", "services", "logistics", "hospitality", "it"]
SIZES = ["household", "micro", "small", "medium", "large"]


class CompanyIn(BaseModel):
    name: str = Field(min_length=2, max_length=255)
    tax_code: str = Field(pattern=r"^\d{10}(-\d{3})?$")
    legal_type: str = Field(pattern="^(household|company)$")
    industry: str
    address: str = ""
    representative: str = ""
    employees: int = Field(ge=0, le=1_000_000)
    revenue: float = Field(ge=0)
    capital: float = Field(ge=0)
    size_group: str | None = None  # bỏ trống = dùng đề xuất của hệ thống
    intl_standard: bool = False
    exports: bool = False
    export_markets: list[str] = []
    products: str = ""
    cbam_goods: bool = False
    logistics: bool = False
    members: list[str] = []


@router.post("/company/size-preview")
def size_preview(body: CompanyIn, _: User = Depends(business_user)):
    size = scoring.suggest_size(body.legal_type, body.industry, body.employees, body.revenue, body.capital)
    return {"size_group": size, "threshold": scoring.threshold_for(size)}


@router.put("/company")
def save_company(body: CompanyIn, request: Request, user: User = Depends(business_user), db: Session = Depends(get_db)):
    if body.industry not in INDUSTRIES or (body.size_group and body.size_group not in SIZES):
        raise HTTPException(422, "bad_request")
    c = company_of(db, user)
    data = body.model_dump()
    data["size_group"] = body.size_group or scoring.suggest_size(body.legal_type, body.industry, body.employees, body.revenue, body.capital)
    data["members"] = sorted({m.strip().lower() for m in body.members if "@" in m})
    if not c:
        c = Company(owner_id=user.id, **data)
        db.add(c)
    else:
        if c.owner_id != user.id:
            data.pop("members")  # chỉ chủ doanh nghiệp mời được thành viên
        if (c.size_group, c.employees, c.revenue, c.capital) != (data["size_group"], data["employees"], data["revenue"], data["capital"]):
            # Lưu lịch sử thay đổi quy mô vì nó làm đổi ngưỡng tiêu chí.
            c.size_history = (c.size_history or []) + [{"at": now().isoformat(), "by": user.email, "from": c.size_group, "to": data["size_group"],
                                                         "employees": data["employees"], "revenue": data["revenue"], "capital": data["capital"]}]
        for k, v in data.items():
            setattr(c, k, v)
    audit(db, request, user, "company_save", c.name)
    db.commit()
    return company_out(c)


def current_version(db: Session) -> CriteriaVersion:
    v = db.scalar(select(CriteriaVersion).where(CriteriaVersion.status == "published").order_by(CriteriaVersion.published_at.desc()))
    if not v:
        raise HTTPException(503, "no_published_criteria")
    return v


# ---------- Đợt đánh giá ----------

@router.get("/assessments")
def list_assessments(user: User = Depends(business_user), db: Session = Depends(get_db)):
    c = company_of(db, user)
    if not c:
        return []
    rows = db.scalars(select(Assessment).where(Assessment.company_id == c.id).order_by(Assessment.id.desc()))
    out = []
    for a in rows:
        b = assessment_brief(a)
        bk = payments.active_booking(db, a)
        b["booking"] = {"appointment": bk.appointment.isoformat(), "result_date": bk.result_date.isoformat(), "status": bk.status} if bk else None
        b["codes"] = db.scalar(select(func.count()).select_from(DossierCode).where(DossierCode.assessment_id == a.id, DossierCode.revoked_at.is_(None)))
        b["documents"] = db.scalar(select(func.count()).select_from(Document).where(Document.assessment_id == a.id, Document.superseded.is_(False)))
        out.append(b)
    return out


class AssessmentIn(BaseModel):
    period: str = Field(min_length=1, max_length=60)
    copy_from: int | None = None


@router.post("/assessments")
def create_assessment(body: AssessmentIn, request: Request, user: User = Depends(business_user), db: Session = Depends(get_db)):
    c = require_company(db, user)
    v = current_version(db)
    a = Assessment(company_id=c.id, period=body.period.strip(), version_id=v.id)
    db.add(a)
    db.flush()
    if body.copy_from:
        src = own_assessment(db, user, body.copy_from)
        if src.version_id == v.id:
            a.selected = list(src.selected or [])
        a.frameworks = list(src.frameworks or [])
        today = date.today().isoformat()
        for d in db.scalars(select(Document).where(Document.assessment_id == src.id, Document.superseded.is_(False), Document.scan != "infected")):
            expiry = (d.extracted or {}).get("expiry_date")
            if expiry and expiry < today:
                continue  # chỉ giữ lại tài liệu còn hiệu lực
            db.add(Document(assessment_id=a.id, kind=d.kind, filename=d.filename, ext=d.ext, size=d.size, sha256=d.sha256, path=d.path,
                            criteria=d.criteria if src.version_id == v.id else [], scan=d.scan, extracted=d.extracted, flags=d.flags))
    audit(db, request, user, "assessment_create", str(a.id), period=a.period)
    db.commit()
    return assessment_brief(a)


@router.get("/assessments/{aid}")
def get_assessment(aid: int, user: User = Depends(business_user), db: Session = Depends(get_db)):
    return assessment_detail(db, own_assessment(db, user, aid))


@router.delete("/assessments/{aid}")
def delete_assessment(aid: int, request: Request, user: User = Depends(business_user), db: Session = Depends(get_db)):
    a = own_assessment(db, user, aid)
    if a.status not in ("draft", "basic"):
        raise HTTPException(409, "only_draft_deletable")
    for d in db.scalars(select(Document).where(Document.assessment_id == a.id)):
        db.delete(d)
    for m in db.scalars(select(Metric).where(Metric.assessment_id == a.id)):
        db.delete(m)
    audit(db, request, user, "assessment_delete", str(a.id))
    db.delete(a)
    db.commit()
    return {"ok": True}


class SelectionIn(BaseModel):
    selected: list[int]
    frameworks: list[str] = []


@router.put("/assessments/{aid}/selection")
def save_selection(aid: int, body: SelectionIn, user: User = Depends(business_user), db: Session = Depends(get_db)):
    a = own_assessment(db, user, aid)
    if payments.locked_criteria(db, a):
        raise HTTPException(409, "locked_for_verification")
    voluntary = {c.id for c in a.version.criteria if c.kind == "voluntary"}
    a.selected = [i for i in dict.fromkeys(body.selected) if i in voluntary]
    a.frameworks = [f for f in dict.fromkeys(body.frameworks) if f in FRAMEWORKS]
    db.commit()
    return assessment_detail(db, a)


# ---------- Tài liệu ----------

def quick_flags(path, ext: str) -> list[str]:
    try:
        if ext == ".pdf":
            with pymupdf.open(path) as doc:
                if doc.needs_pass:
                    return ["password"]
                _ = doc.page_count
        elif ext in (".jpg", ".jpeg", ".png"):
            pix = pymupdf.Pixmap(str(path))
            return ["image"] + (["low_resolution"] if min(pix.width, pix.height) < 600 else [])
    except Exception:
        return ["corrupt"]
    return []


@router.post("/assessments/{aid}/documents")
async def upload_documents(aid: int, request: Request, files: list[UploadFile] = File(...), criterion_id: int | None = Form(None),
                           kind: str = Form("evidence"), user: User = Depends(business_user), db: Session = Depends(get_db)):
    a = own_assessment(db, user, aid)
    if kind not in ("evidence", "metric", "loan_contract"):
        raise HTTPException(422, "bad_kind")
    locked = payments.locked_criteria(db, a)
    if kind == "evidence" and locked and (criterion_id is None or criterion_id in locked):
        raise HTTPException(409, "locked_for_verification")
    if criterion_id is not None and criterion_id not in {c.id for c in a.version.criteria}:
        raise HTTPException(422, "bad_criterion")
    used = db.scalar(select(func.coalesce(func.sum(Document.size), 0)).where(Document.assessment_id == a.id, Document.superseded.is_(False)))
    folder = settings.data_dir / "files" / str(a.id)
    folder.mkdir(parents=True, exist_ok=True)
    saved, rejected = [], []
    for up in files:
        name = (up.filename or "tep").replace("\\", "/").split("/")[-1][:200]
        ext = ("." + name.rsplit(".", 1)[-1].lower()) if "." in name else ""
        if ext not in settings.allowed_ext:
            rejected.append({"filename": name, "reason": "bad_type"})
            continue
        tmp = folder / f".upload-{secrets.token_hex(8)}"
        h, size, too_big = hashlib.sha256(), 0, False
        with open(tmp, "wb") as out:
            while chunk := await up.read(1 << 20):
                size += len(chunk)
                if size > settings.max_file_mb << 20:
                    too_big = True
                    break
                h.update(chunk)
                out.write(chunk)
        if too_big or size == 0:
            tmp.unlink(missing_ok=True)
            rejected.append({"filename": name, "reason": "too_big" if too_big else "empty"})
            continue
        if used + size > settings.max_assessment_mb << 20:
            tmp.unlink(missing_ok=True)
            rejected.append({"filename": name, "reason": "quota"})
            continue
        digest = h.hexdigest()
        live = list(db.scalars(select(Document).where(Document.assessment_id == a.id, Document.superseded.is_(False))))
        dup = next((d for d in live if d.sha256 == digest), None)
        if dup:
            tmp.unlink(missing_ok=True)
            if criterion_id and criterion_id not in (dup.criteria or []):
                dup.criteria = (dup.criteria or []) + [criterion_id]  # tệp trùng: chỉ gắn thêm tiêu chí
                saved.append(doc_out(dup))
            else:
                rejected.append({"filename": name, "reason": "duplicate"})
            continue
        dest = folder / f"{digest[:20]}{ext}"
        tmp.replace(dest)
        older = next((d for d in live if d.filename.lower() == name.lower() and d.kind == kind), None)
        doc = Document(assessment_id=a.id, kind=kind, filename=name, ext=ext, size=size, sha256=digest,
                       path=str(dest.relative_to(settings.data_dir)), criteria=[criterion_id] if criterion_id else [],
                       flags=quick_flags(dest, ext))
        if older:  # bản mới thay bản cũ; bản cũ vẫn xem lại được
            if set(older.criteria or []) & locked:
                dest.unlink(missing_ok=True)
                rejected.append({"filename": name, "reason": "locked"})
                continue
            older.superseded = True
            doc.version = older.version + 1
            doc.criteria = doc.criteria or list(older.criteria or [])
        db.add(doc)
        db.flush()
        used += size
        saved.append(doc_out(doc))
    if saved:
        a.updated_at = now()
        audit(db, request, user, "document_upload", str(a.id), files=[s["filename"] for s in saved])
    db.commit()
    return {"saved": saved, "rejected": rejected}


def _own_doc(db: Session, user: User, doc_id: int) -> tuple[Document, Assessment]:
    d = db.get(Document, doc_id)
    if not d:
        raise HTTPException(404, "not_found")
    return d, own_assessment(db, user, d.assessment_id)


class DocPatch(BaseModel):
    criteria: list[int]


@router.patch("/documents/{doc_id}")
def patch_document(doc_id: int, body: DocPatch, user: User = Depends(business_user), db: Session = Depends(get_db)):
    d, a = _own_doc(db, user, doc_id)
    locked = payments.locked_criteria(db, a)
    if (set(d.criteria or []) ^ set(body.criteria)) & locked:
        raise HTTPException(409, "locked_for_verification")
    valid = {c.id for c in a.version.criteria}
    d.criteria, d.auto_linked = [i for i in dict.fromkeys(body.criteria) if i in valid], False
    a.updated_at = now()
    db.commit()
    return doc_out(d)


@router.delete("/documents/{doc_id}")
def delete_document(doc_id: int, request: Request, user: User = Depends(business_user), db: Session = Depends(get_db)):
    d, a = _own_doc(db, user, doc_id)
    if set(d.criteria or []) & payments.locked_criteria(db, a):
        raise HTTPException(409, "locked_for_verification")
    for m in db.scalars(select(Metric).where(Metric.document_id == d.id)):
        m.document_id = None
    audit(db, request, user, "document_delete", d.filename)
    db.delete(d)
    a.updated_at = now()
    db.commit()
    return {"ok": True}


@router.get("/documents/{doc_id}/file")
def document_file(doc_id: int, request: Request, user: User = Depends(current_user), db: Session = Depends(get_db)):
    d = db.get(Document, doc_id)
    if not d:
        raise HTTPException(404, "not_found")
    readable_assessment(db, user, d.assessment_id)  # chủ hồ sơ hoặc chuyên viên được giao
    if d.scan == "infected":
        raise HTTPException(410, "infected")
    audit(db, request, user, "document_view", d.filename, doc_id=d.id)
    db.commit()
    media = mimetypes.guess_type(d.filename)[0] or "application/octet-stream"
    return FileResponse(settings.data_dir / d.path, media_type=media, filename=d.filename, content_disposition_type="inline",
                        headers={"Cache-Control": "private, no-store"})


class MetricIn(BaseModel):
    key: str = Field(pattern="^(electricity|water|fuel|waste)$")
    value: float = Field(ge=0)
    unit: str = Field(max_length=20)
    document_id: int | None = None


@router.put("/assessments/{aid}/metrics")
def save_metrics(aid: int, body: list[MetricIn], user: User = Depends(business_user), db: Session = Depends(get_db)):
    a = own_assessment(db, user, aid)
    doc_ids = {d.id for d in db.scalars(select(Document).where(Document.assessment_id == a.id))}
    for m in db.scalars(select(Metric).where(Metric.assessment_id == a.id)):
        db.delete(m)
    db.flush()
    for m in {m.key: m for m in body}.values():
        db.add(Metric(assessment_id=a.id, key=m.key, value=m.value, unit=m.unit, document_id=m.document_id if m.document_id in doc_ids else None))
    a.updated_at = now()
    db.commit()
    return {"ok": True}


# ---------- Kiểm tra ----------

@router.post("/assessments/{aid}/basic-check")
def basic_check(aid: int, request: Request, user: User = Depends(business_user), db: Session = Depends(get_db)):
    a = own_assessment(db, user, aid)
    if (a.progress or {}).get("kind") and not (a.progress or {}).get("failed"):
        raise HTTPException(409, "already_running")
    a.progress = {"kind": "basic", "step": 0, "total": 3, "label": {"vi": "Đang chờ xử lý", "en": "Queued"}}
    enqueue(db, "basic_check", assessment_id=a.id)
    audit(db, request, user, "basic_check", str(a.id))
    db.commit()
    return assessment_brief(a)


@router.post("/assessments/{aid}/deep-check")
def deep_check(aid: int, request: Request, user: User = Depends(business_user), db: Session = Depends(get_db)):
    """Tạo đơn thanh toán. Kiểm tra chuyên sâu chỉ chạy sau khi tiền về; phí tính theo từng lần chạy."""
    a = own_assessment(db, user, aid)
    if a.status == "deep_running":
        raise HTTPException(409, "already_running")
    if payments.locked_criteria(db, a):
        raise HTTPException(409, "locked_for_verification")
    order = db.scalar(select(Order).where(Order.assessment_id == a.id, Order.service == "deep_check", Order.status == "pending"))
    fee = get_setting(db, "fees")["deep_check"]
    if order and order.amount != fee:
        order.status, order = "cancelled", None
    if not order:
        order = payments.new_order(db, user, a, "deep_check", fee)
    if a.status in ("draft", "basic"):
        a.status = "awaiting_payment"
    audit(db, request, user, "deep_check_order", order.code)
    db.commit()
    return order_out(order)


@router.get("/assessments/{aid}/report.pdf")
def report_pdf(aid: int, user: User = Depends(business_user), db: Session = Depends(get_db)):
    a = own_assessment(db, user, aid)
    if not a.deep:
        raise HTTPException(409, "deep_check_required")
    data = pdf.snapshot_pdf(codes.build_snapshot(db, a), title="Báo cáo kết quả đánh giá ESG")
    return Response(data, media_type="application/pdf", headers={"Content-Disposition": f'inline; filename="bao-cao-esg-{a.id}.pdf"'})


# ---------- Thanh toán ----------

def _own_order(db: Session, user: User, code: str) -> Order:
    o = db.scalar(select(Order).where(Order.code == code))
    c = company_of(db, user)
    if not o or not c or o.company_id != c.id:
        raise HTTPException(404, "not_found")
    return o


@router.get("/orders")
def list_orders(user: User = Depends(business_user), db: Session = Depends(get_db)):
    c = company_of(db, user)
    if not c:
        return []
    return [order_out(o) for o in db.scalars(select(Order).where(Order.company_id == c.id).order_by(Order.id.desc()))]


@router.get("/orders/{code}")
def get_order(code: str, user: User = Depends(business_user), db: Session = Depends(get_db)):
    o = _own_order(db, user, code)
    a = db.get(Assessment, o.assessment_id)
    out = {**order_out(o), "period": a.period, "transfer": payments.transfer_info(o) if o.status == "pending" else None,
           "can_simulate": settings.payment_provider == "mock"}
    if o.booking_id:
        out["booking"] = booking_out(db, db.get(Booking, o.booking_id))
    return out


@router.get("/orders/{code}/receipt.pdf")
def receipt(code: str, user: User = Depends(business_user), db: Session = Depends(get_db)):
    o = _own_order(db, user, code)
    if o.status == "pending":
        raise HTTPException(409, "not_paid")
    data = pdf.receipt_pdf({**order_out(o), "company": db.get(Company, o.company_id).name})
    return Response(data, media_type="application/pdf", headers={"Content-Disposition": f'inline; filename="bien-nhan-{o.code}.pdf"'})


@router.post("/dev/pay/{code}")
def dev_pay(code: str, user: User = Depends(business_user), db: Session = Depends(get_db)):
    """Mô phỏng tiền về: tự ký và gửi đúng thông báo mà cổng thật sẽ gửi. Chỉ có khi PAYMENT_PROVIDER=mock."""
    if settings.payment_provider != "mock":
        raise HTTPException(404, "not_found")
    o = _own_order(db, user, code)
    import json

    raw = json.dumps({"txn_id": f"MOCK-{secrets.token_hex(6)}", "amount": o.amount, "memo": f"{o.code} thanh toan dich vu ESG"}).encode()
    return payments.process_webhook(db, raw, payments.sign(raw))


# ---------- Đặt lịch thẩm tra ----------

class BookingIn(BaseModel):
    scope: str
    mode: str
    from_date: date | None = None


@router.post("/assessments/{aid}/booking/quote")
def booking_quote(aid: int, body: BookingIn, user: User = Depends(business_user), db: Session = Depends(get_db)):
    q = payments.quote(db, own_assessment(db, user, aid), body.scope, body.mode, body.from_date)
    q["refund_early_rate"] = get_setting(db, "refund_early_rate")["value"]
    return q


@router.post("/assessments/{aid}/booking")
def create_booking(aid: int, body: BookingIn, request: Request, user: User = Depends(business_user), db: Session = Depends(get_db)):
    a = own_assessment(db, user, aid)
    existing = payments.active_booking(db, a)
    if existing and existing.status != "pending_payment":
        raise HTTPException(409, "booking_exists")
    if existing:
        payments.cancel_booking(db, existing)
    q = payments.quote(db, a, body.scope, body.mode, body.from_date)
    b = Booking(assessment_id=a.id, company_id=a.company_id, verifier_id=q["verifier"]["id"], scope=body.scope, mode=body.mode, items=q["items"],
                appointment=date.fromisoformat(q["appointment"]), result_date=date.fromisoformat(q["result_date"]))
    db.add(b)
    db.flush()
    order = payments.new_order(db, user, a, "verification", q["fee"], booking_id=b.id)
    audit(db, request, user, "booking_create", str(b.id), order=order.code)
    db.commit()
    return {"booking": booking_out(db, b), "order": order_out(order)}


def _own_booking(db: Session, user: User, bid: int) -> Booking:
    b = db.get(Booking, bid)
    if not b:
        raise HTTPException(404, "not_found")
    own_assessment(db, user, b.assessment_id)
    return b


@router.post("/bookings/{bid}/cancel")
def cancel_booking(bid: int, request: Request, user: User = Depends(business_user), db: Session = Depends(get_db)):
    b = _own_booking(db, user, bid)
    out = payments.cancel_booking(db, b)
    audit(db, request, user, "booking_cancel", str(b.id), **out)
    db.commit()
    return out


@router.post("/bookings/{bid}/resubmit")
def resubmit_booking(bid: int, request: Request, user: User = Depends(business_user), db: Session = Depends(get_db)):
    """Doanh nghiệp đã bổ sung xong các mục bị trả về: gửi lại cho chuyên viên."""
    from .core import L, notify

    b = _own_booking(db, user, bid)
    if b.status != "needs_supplement":
        raise HTTPException(409, "not_waiting_for_supplement")
    b.status, b.assessment.status = "in_progress", "verifying"
    notify(db, b.verifier, "supplement_submitted", L(f"{b.assessment.company.name} đã bổ sung hồ sơ", f"{b.assessment.company.name} submitted supplements"), link=f"/verifier/{b.id}")
    audit(db, request, user, "booking_resubmit", str(b.id))
    db.commit()
    return booking_out(db, b)


@router.get("/bookings/{bid}/report.pdf")
def booking_report(bid: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    b = db.get(Booking, bid)
    if not b or b.status != "completed":
        raise HTTPException(404, "not_found")
    readable_assessment(db, user, b.assessment_id)
    return Response(pdf.verification_pdf(verification_report(db, b)), media_type="application/pdf",
                    headers={"Content-Disposition": f'inline; filename="bien-ban-tham-tra-{b.id}.pdf"'})


# ---------- Mã hồ sơ ----------

class CodeIn(BaseModel):
    recipient_email: str = Field(pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$", max_length=255)
    recipient_org: str = Field("", max_length=255)
    purpose: str = Field("", max_length=300)
    include_documents: bool = False  # mặc định chỉ chia sẻ bản tóm tắt
    expires_days: int = Field(30, ge=1, le=180)
    confirm_personal_data: bool  # đã rà các tài liệu có thông tin cá nhân của người lao động


@router.post("/assessments/{aid}/codes")
def issue_code(aid: int, body: CodeIn, request: Request, user: User = Depends(business_user), db: Session = Depends(get_db)):
    a = own_assessment(db, user, aid)
    if not body.confirm_personal_data:
        raise HTTPException(422, "confirm_personal_data")
    if not a.basic and not a.deep:
        raise HTTPException(409, "check_required")
    if a.status in ("deep_running", "awaiting_payment") or (a.progress or {}).get("kind"):
        raise HTTPException(409, "busy")
    row, code = codes.issue(db, a, body.expires_days, body.recipient_email, body.recipient_org, body.purpose, body.include_documents)
    audit(db, request, user, "code_issue", str(row.id), level=row.level, recipient=row.recipient_email, documents=row.include_documents)
    db.commit()
    return {**code_out(row), "code": code, "url": f"{settings.web_url}/lookup?code={code}",
            "qr_svg": payments.segno.make(f"{settings.web_url}/lookup?code={code}", error="m").svg_inline(scale=4, dark="#16241C", border=2)}


def _own_code(db: Session, user: User, cid: int) -> DossierCode:
    row = db.get(DossierCode, cid)
    if not row:
        raise HTTPException(404, "not_found")
    own_assessment(db, user, row.assessment_id)
    return row


@router.post("/codes/{cid}/revoke")
def revoke_code(cid: int, request: Request, user: User = Depends(business_user), db: Session = Depends(get_db)):
    row = _own_code(db, user, cid)
    row.revoked_at = row.revoked_at or now()
    audit(db, request, user, "code_revoke", str(row.id))
    db.commit()
    return code_out(row)


class ExpiryIn(BaseModel):
    expires_days: int = Field(ge=1, le=180)


@router.post("/codes/{cid}/expiry")
def set_expiry(cid: int, body: ExpiryIn, user: User = Depends(business_user), db: Session = Depends(get_db)):
    row = _own_code(db, user, cid)
    if row.revoked_at:
        raise HTTPException(409, "revoked")
    row.expires_at = now() + timedelta(days=body.expires_days)
    db.commit()
    return code_out(row)


@router.get("/codes/{cid}/logs")
def code_logs(cid: int, user: User = Depends(business_user), db: Session = Depends(get_db)):
    row = _own_code(db, user, cid)
    logs = db.scalars(select(LookupLog).where(LookupLog.code_id == row.id).order_by(LookupLog.id.desc()).limit(200))
    return {"integrity": codes.integrity(row), "logs": [{"action": l.action, "ip": l.ip, "email": l.email or "", "at": l.at.isoformat()} for l in logs]}


# ---------- Danh bạ ngân hàng ----------

@router.get("/banks")
def banks(user: User = Depends(current_user), db: Session = Depends(get_db)):
    c = company_of(db, user) if user.role == "business" else None
    match = {b.id for b in matching_banks(db, c)} if c else set()
    stale = date.today() - timedelta(days=90)
    return [{"id": b.id, "bank": b.bank, "product": b.product, "product_type": b.product_type, "target": b.target, "conditions": b.conditions,
             "url": b.url, "source": b.source, "industries": b.industries, "sizes": b.sizes, "reviewed_at": b.reviewed_at.isoformat(),
             "needs_review": b.reviewed_at < stale, "sample": b.sample, "match": b.id in match}
            for b in db.scalars(select(Bank).order_by(Bank.bank, Bank.id))]
