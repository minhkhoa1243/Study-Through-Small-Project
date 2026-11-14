"""Thu phí trước khi chạy dịch vụ; tự mở dịch vụ khi tiền về; đặt và huỷ lịch thẩm tra.

Cổng mặc định là 'mock' (mô phỏng chuyển khoản VietQR có webhook). Khi chọn được đơn vị trung gian thật
(payOS, SePay...) chỉ cần viết thêm phần đọc định dạng webhook của họ trong parse_webhook()."""
import hashlib
import hmac
import json
import re
import secrets
from datetime import date, timedelta

import segno
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from . import scoring
from .checks import scope as criteria_scope
from .config import settings
from .core import L, get_setting, notify
from .jobs import enqueue
from .models import Assessment, Booking, Order, PaymentEvent, Result, Review, Slot, User, now

ORDER_RE = re.compile(r"ESG[A-Z0-9]{8}")
_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def new_order(db: Session, user: User, a: Assessment, service: str, amount: int, booking_id: int | None = None) -> Order:
    code = "ESG" + "".join(secrets.choice(_ALPHABET) for _ in range(8))
    o = Order(code=code, user_id=user.id, company_id=a.company_id, assessment_id=a.id, service=service,
              amount=amount, booking_id=booking_id)
    db.add(o)
    db.flush()
    return o


def transfer_info(o: Order) -> dict:
    memo = f"{o.code} thanh toan dich vu ESG"
    qr = segno.make(f"{settings.bank_name}|{settings.bank_account}|{o.amount}|{memo}", error="m")
    return {
        "bank": settings.bank_name, "account": settings.bank_account, "holder": settings.bank_holder,
        "amount": o.amount, "memo": memo, "qr_svg": qr.svg_inline(scale=5, dark="#16241C", border=2),
        "provider": settings.payment_provider,
    }


def sign(raw: bytes) -> str:
    return hmac.new(settings.payment_webhook_secret.encode(), raw, hashlib.sha256).hexdigest()


def parse_webhook(raw: bytes) -> dict:
    data = json.loads(raw)
    return {"txn_id": str(data["txn_id"]), "amount": int(data["amount"]), "memo": str(data.get("memo", ""))}


def process_webhook(db: Session, raw: bytes, signature: str) -> dict:
    """Chỉ giao dịch hợp lệ mới mở dịch vụ: đúng chữ ký, chưa xử lý, khớp mã đơn và số tiền."""
    if not signature or not hmac.compare_digest(sign(raw), signature):
        raise HTTPException(401, "bad_signature")
    try:
        ev = parse_webhook(raw)
    except Exception:
        raise HTTPException(400, "bad_payload")

    m = ORDER_RE.search(ev["memo"].upper())
    order = db.scalar(select(Order).where(Order.code == m.group(0))) if m else None
    if not order:
        outcome = "order_not_found"
    elif order.status != "pending":
        outcome = "order_not_pending"
    elif ev["amount"] != order.amount:
        outcome = "amount_mismatch"
    else:
        outcome = "accepted"

    db.add(PaymentEvent(txn_id=ev["txn_id"], order_code=order.code if order else "", amount=ev["amount"], outcome=outcome))
    try:
        db.flush()
    except IntegrityError:  # cùng một thông báo đến hai lần: không mở dịch vụ lần hai
        db.rollback()
        return {"ok": True, "outcome": "duplicate"}
    if outcome == "accepted":
        order.status, order.paid_at, order.txn_id = "paid", now(), ev["txn_id"]
        fulfill(db, order)
    db.commit()
    return {"ok": outcome == "accepted", "outcome": outcome}


def fulfill(db: Session, order: Order) -> None:
    a = db.get(Assessment, order.assessment_id)
    user = db.get(User, order.user_id)
    amount = f"{order.amount:,}".replace(",", ".")
    if order.service == "deep_check":
        a.status = "deep_running"
        a.progress = {"kind": "deep", "step": 0, "total": 6, "label": L("Đang chờ xử lý", "Queued")}
        enqueue(db, "deep_check", assessment_id=a.id)
        notify(db, user, "receipt", L(f"Biên nhận {order.code}: kiểm tra chuyên sâu", f"Receipt {order.code}: deep check"),
               L(f"Đã nhận {amount} đ cho một lần chạy kiểm tra chuyên sâu, đợt {a.period}.",
                 f"Received VND {amount} for one deep check run, assessment {a.period}."), f"/payments/{order.code}")
    elif order.service == "verification":
        b = db.get(Booking, order.booking_id)
        slot = db.scalar(select(Slot).where(Slot.verifier_id == b.verifier_id, Slot.day == b.appointment))
        if slot and slot.booking_id not in (None, b.id):
            # Khung giờ đã bị giữ bởi đơn khác trong lúc chờ tiền: hoàn đủ.
            b.status = "cancelled"
            refund(db, order, order.amount, "Khung giờ không còn trống khi tiền về")
            return
        if slot:
            slot.booking_id = b.id
        b.status, a.status = "confirmed", "booked"
        d1, d2 = b.appointment.strftime("%d/%m/%Y"), b.result_date.strftime("%d/%m/%Y")
        notify(db, user, "booking_confirmed", L(f"Đã xác nhận lịch thẩm tra ngày {d1}", f"Verification confirmed for {d1}"),
               L(f"Biên nhận {order.code}: đã nhận {amount} đ. Chuyên viên: {b.verifier.name}. Ngày hẹn {d1}, dự kiến có kết quả {d2}.",
                 f"Receipt {order.code}: received VND {amount}. Verifier: {b.verifier.name}. Appointment {d1}, results expected {d2}."),
               f"/assessments/{a.id}/booking")
        notify(db, b.verifier, "booking_assigned", L(f"Hồ sơ mới được giao, hẹn ngày {d1}", f"New dossier assigned for {d1}"),
               L(f"{a.company.name}, đợt {a.period}.", f"{a.company.name}, assessment {a.period}."), f"/verifier/{b.id}")


def refund(db: Session, order: Order, amount: int, note: str) -> None:
    order.refund_amount, order.refund_note, order.refunded_at = amount, note, now()
    order.status = "refunded" if amount > 0 else "cancelled"


# ---------- Lịch thẩm tra ----------

ACTIVE = ("confirmed", "in_progress", "needs_supplement")


def active_booking(db: Session, a: Assessment) -> Booking | None:
    return db.scalar(
        select(Booking).where(Booking.assessment_id == a.id, Booking.status.in_(ACTIVE + ("pending_payment",)))
        .order_by(Booking.id.desc())
    )


def locked_criteria(db: Session, a: Assessment) -> set[int]:
    """Phần hồ sơ đã gửi thẩm tra bị khoá sửa; mục bị yêu cầu bổ sung thì mở lại."""
    b = db.scalar(select(Booking).where(Booking.assessment_id == a.id, Booking.status.in_(ACTIVE)))
    if not b:
        return set()
    items = set(b.items or [])
    if b.status == "needs_supplement":
        reopened = {r.criterion_id for r in db.scalars(select(Review).where(Review.booking_id == b.id, Review.verdict == "supplement"))}
        items -= reopened
    return items


def quote(db: Session, a: Assessment, scope: str, mode: str, from_date: date | None) -> dict:
    if scope not in ("all", "self_declared") or mode not in ("desk", "onsite"):
        raise HTTPException(422, "bad_request")
    mand, vol = criteria_scope(db, a)
    ids = [c.id for c in mand + vol]
    if scope == "self_declared":
        levels = {r.criterion_id: r.level for r in db.scalars(select(Result).where(Result.assessment_id == a.id))}
        ids = [i for i in ids if levels.get(i, "self") == "self"]
    if not ids:
        raise HTTPException(409, "nothing_to_verify")
    start = max(from_date or date.today(), date.today() + timedelta(days=1))
    related = {e.lower() for e in (a.company.members or [])}
    verifiers = [
        v for v in db.scalars(select(User).where(User.role == "verifier", User.verifier_status == "approved"))
        if v.email.lower() not in related and v.id != a.company.owner_id
    ]
    slot = None
    if verifiers:
        slot = db.scalar(
            select(Slot).where(Slot.verifier_id.in_([v.id for v in verifiers]), Slot.day >= start, Slot.booking_id.is_(None))
            .order_by(Slot.day, Slot.verifier_id).limit(1)
        )
    if not slot:
        raise HTTPException(409, "no_verifier_available")
    verifier = db.get(User, slot.verifier_id)
    days = get_setting(db, "durations")[mode]
    fee = get_setting(db, "fees")[f"verification_{mode}"]
    return {
        "verifier": {"id": verifier.id, "name": verifier.name, "expertise": verifier.expertise},
        "appointment": slot.day.isoformat(), "result_date": (slot.day + timedelta(days=days)).isoformat(),
        "fee": fee, "items": ids, "scope": scope, "mode": mode, "duration_days": days,
    }


def cancel_booking(db: Session, b: Booking, today: date | None = None, by_verifier: bool = False) -> dict:
    """Doanh nghiệp huỷ: hoàn theo số ngày trước ngày hẹn. Chuyên viên huỷ: hoàn đủ."""
    if b.status not in ("pending_payment", "confirmed"):
        raise HTTPException(409, "cannot_cancel")
    order = db.scalar(select(Order).where(Order.booking_id == b.id).order_by(Order.id.desc()))
    rate, amount = 0.0, 0
    if order and order.status == "paid":
        days = (b.appointment - (today or date.today())).days
        rate = 1.0 if by_verifier else scoring.refund_rate(days, get_setting(db, "refund_early_rate")["value"])
        amount = round(order.amount * rate)
        refund(db, order, amount, f"Huỷ lịch trước ngày hẹn {days} ngày, hoàn {round(rate * 100)}%")
    elif order and order.status == "pending":
        order.status = "cancelled"
    for slot in db.scalars(select(Slot).where(Slot.booking_id == b.id)):
        slot.booking_id = None
    b.status, b.cancelled_at = "cancelled", now()
    a = b.assessment
    a.status = "deep_done" if a.deep else ("basic" if a.basic else "draft")
    return {"refund_rate": rate, "refund_amount": amount}
