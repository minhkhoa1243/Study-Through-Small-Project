"""Luồng G phía chuyên viên: hồ sơ được giao, kiểm tra từng mục, cam kết, ký biên bản."""
from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import checks, payments
from .core import L, assigned_booking, audit, notify, require_role, verifier_user
from .db import get_db
from .models import Booking, Document, Result, Review, Slot, User, now
from .views import COMMITMENT, booking_out, criterion_out, doc_out, result_out

router = APIRouter(prefix="/api/verifier")
any_verifier = require_role("verifier", "verifier_pending_ok")


@router.get("/bookings")
def my_bookings(user: User = Depends(any_verifier), db: Session = Depends(get_db)):
    if user.verifier_status != "approved":
        return []
    rows = db.scalars(select(Booking).where(Booking.verifier_id == user.id, Booking.status.notin_(["pending_payment", "cancelled"])).order_by(Booking.appointment))
    return [{**booking_out(db, b), "company": b.assessment.company.name, "period": b.assessment.period, "count": len(b.items or [])} for b in rows]


@router.get("/bookings/{bid}")
def booking_detail(bid: int, request: Request, user: User = Depends(verifier_user), db: Session = Depends(get_db)):
    b = assigned_booking(db, user, bid)
    a = b.assessment
    audit(db, request, user, "dossier_view", str(a.id), booking=b.id)
    db.commit()
    base = {**booking_out(db, b), "company": {"name": a.company.name, "tax_code": a.company.tax_code, "industry": a.company.industry,
                                              "size_group": a.company.size_group, "address": a.company.address}, "period": a.period,
            "commitment": COMMITMENT}
    if not b.conflict_declared_at:
        return {**base, "needs_conflict_declaration": True}  # phải khai báo xung đột lợi ích trước khi xem hồ sơ
    items = set(b.items or [])
    crits = [c for c in a.version.criteria if c.id in items]
    docs = [d for d in checks.live_docs(db, a) if set(d.criteria or []) & items and d.scan != "infected"]
    results = {r.criterion_id: r for r in db.scalars(select(Result).where(Result.assessment_id == a.id))}
    reviews = {r.criterion_id: r for r in db.scalars(select(Review).where(Review.booking_id == b.id))}
    return {**base, "needs_conflict_declaration": False,
            "criteria": [criterion_out(c) for c in crits], "documents": [doc_out(d) for d in docs],
            "results": {str(k): result_out(r) for k, r in results.items() if k in items},
            "reviews": {str(k): {"verdict": r.verdict, "reason": r.reason, "at": r.at.isoformat()} for k, r in reviews.items()}}


class ConflictIn(BaseModel):
    no_conflict: bool


@router.post("/bookings/{bid}/conflict")
def declare_conflict(bid: int, body: ConflictIn, request: Request, user: User = Depends(verifier_user), db: Session = Depends(get_db)):
    b = assigned_booking(db, user, bid)
    if b.status not in ("confirmed", "in_progress"):
        raise HTTPException(409, "bad_state")
    if not body.no_conflict:
        # Có quan hệ lợi ích: không được nhận hồ sơ. Huỷ lịch, hoàn đủ cho doanh nghiệp.
        owner = db.get(User, b.assessment.company.owner_id)
        out = payments.cancel_booking(db, b, by_verifier=True) if b.status == "confirmed" else {}
        if owner:
            notify(db, owner, "booking_changed", L("Chuyên viên không thể nhận hồ sơ của bạn", "The verifier cannot take your dossier"),
                   L("Chuyên viên khai có quan hệ lợi ích nên lịch đã huỷ và phí được hoàn đủ. Bạn có thể đặt lịch mới.",
                     "The verifier declared a conflict of interest; the booking was cancelled and fully refunded. You can book again."),
                   f"/assessments/{b.assessment_id}/booking")
        audit(db, request, user, "conflict_declared", str(b.id), conflict=True)
        db.commit()
        return {"cancelled": True, **out}
    b.conflict_declared_at = now()
    b.status, b.assessment.status = "in_progress", "verifying"
    audit(db, request, user, "conflict_declared", str(b.id), conflict=False)
    db.commit()
    return {"cancelled": False}


class ReviewIn(BaseModel):
    verdict: str = Field(pattern="^(confirm|supplement|reject)$")
    reason: str = ""


@router.put("/bookings/{bid}/reviews/{cid}")
def review_item(bid: int, cid: int, body: ReviewIn, request: Request, user: User = Depends(verifier_user), db: Session = Depends(get_db)):
    b = assigned_booking(db, user, bid)
    if b.status != "in_progress" or not b.conflict_declared_at:
        raise HTTPException(409, "bad_state")
    if cid not in (b.items or []):
        raise HTTPException(404, "not_found")
    if body.verdict != "confirm" and len(body.reason.strip()) < 5:
        raise HTTPException(422, "reason_required")  # 'Yêu cầu bổ sung' và 'Không xác nhận' bắt buộc ghi lý do
    r = db.scalar(select(Review).where(Review.booking_id == b.id, Review.criterion_id == cid))
    if r and r.verdict == "confirm" and body.verdict == "confirm":
        return {"ok": True}
    if r:
        r.verdict, r.reason, r.at = body.verdict, body.reason.strip(), now()
    else:
        db.add(Review(booking_id=b.id, criterion_id=cid, verdict=body.verdict, reason=body.reason.strip()))
    audit(db, request, user, "review", f"{b.id}/{cid}", verdict=body.verdict)
    db.commit()
    return {"ok": True}


@router.post("/bookings/{bid}/return")
def return_for_supplement(bid: int, request: Request, user: User = Depends(verifier_user), db: Session = Depends(get_db)):
    """Trả các mục 'Yêu cầu bổ sung' về cho doanh nghiệp. Mục đã xác nhận giữ nguyên."""
    b = assigned_booking(db, user, bid)
    if b.status != "in_progress":
        raise HTTPException(409, "bad_state")
    n = len([r for r in db.scalars(select(Review).where(Review.booking_id == b.id, Review.verdict == "supplement"))])
    if not n:
        raise HTTPException(409, "nothing_to_return")
    b.status, b.assessment.status = "needs_supplement", "needs_supplement"
    owner = db.get(User, b.assessment.company.owner_id)
    if owner:
        notify(db, owner, "supplement_requested", L(f"Chuyên viên yêu cầu bổ sung {n} mục", f"The verifier requested supplements for {n} item(s)"),
               L("Mở trang đặt lịch để xem lý do từng mục, tải bổ sung rồi gửi lại.", "Open the booking page to see the reason for each item, upload and resubmit."),
               f"/assessments/{b.assessment_id}/booking")
    audit(db, request, user, "return_for_supplement", str(b.id), items=n)
    db.commit()
    return {"ok": True}


class SignIn(BaseModel):
    commitment: bool


@router.post("/bookings/{bid}/sign")
def sign_report(bid: int, body: SignIn, request: Request, user: User = Depends(verifier_user), db: Session = Depends(get_db)):
    b = assigned_booking(db, user, bid)
    if b.status != "in_progress":
        raise HTTPException(409, "bad_state")
    if not body.commitment:
        raise HTTPException(422, "commitment_required")
    reviews = {r.criterion_id: r for r in db.scalars(select(Review).where(Review.booking_id == b.id))}
    if set(b.items or []) - set(reviews):
        raise HTTPException(409, "items_not_reviewed")
    if any(r.verdict == "supplement" for r in reviews.values()):
        raise HTTPException(409, "supplement_pending")
    a = b.assessment
    results = {r.criterion_id: r for r in db.scalars(select(Result).where(Result.assessment_id == a.id))}
    for cid, rv in reviews.items():
        r = results.get(cid)
        if rv.verdict == "confirm":
            status = "pass"
            prior = r.reason if r and r.status == "pass" else {}
            reason = {"vi": (prior.get("vi", "") + " Chuyên viên đã kiểm tra và xác nhận.").strip(),
                      "en": (prior.get("en", "") + " Checked and confirmed by the verifier.").strip()}
        else:
            status = "fail"
            reason = L(f"Chuyên viên không xác nhận: {rv.reason}", f"Not confirmed by the verifier: {rv.reason}")
        if r:
            r.status, r.reason, r.source, r.level, r.confidence = status, reason, "human", "verified", 1.0
        else:
            db.add(Result(assessment_id=a.id, criterion_id=cid, status=status, reason=reason, confidence=1.0, source="human", level="verified"))
    b.commitment_at = b.signed_at = now()
    b.status, a.status = "completed", "verified"
    db.flush()
    summary = checks.summarize(db, a)
    a.deep = {"at": (a.deep or {}).get("at", now().isoformat()), "runs": (a.deep or {}).get("runs", 0), "summary": summary}
    owner = db.get(User, a.company.owner_id)
    if owner:
        notify(db, owner, "verification_done", L("Đã có kết quả thẩm tra", "Verification results are ready"),
               L(f"Chuyên viên {user.name} đã ký biên bản thẩm tra cho đợt {a.period}.", f"Verifier {user.name} signed the verification report for {a.period}."),
               f"/assessments/{a.id}/results")
    audit(db, request, user, "report_signed", str(b.id), commitment=True)
    db.commit()
    return {"ok": True}


class SlotsIn(BaseModel):
    days: list[date]


@router.get("/slots")
def get_slots(user: User = Depends(any_verifier), db: Session = Depends(get_db)):
    rows = db.scalars(select(Slot).where(Slot.verifier_id == user.id, Slot.day >= date.today()).order_by(Slot.day))
    return [{"day": s.day.isoformat(), "booked": s.booking_id is not None} for s in rows]


@router.put("/slots")
def put_slots(body: SlotsIn, user: User = Depends(any_verifier), db: Session = Depends(get_db)):
    """Khai lịch rảnh. Ngày đã có lịch hẹn thì giữ nguyên."""
    wanted = {d for d in body.days if date.today() < d <= date.today() + timedelta(days=180)}
    existing = {s.day: s for s in db.scalars(select(Slot).where(Slot.verifier_id == user.id, Slot.day >= date.today()))}
    for day, s in existing.items():
        if day not in wanted and s.booking_id is None:
            db.delete(s)
    for day in wanted - set(existing):
        db.add(Slot(verifier_id=user.id, day=day))
    db.commit()
    return get_slots(user, db)
