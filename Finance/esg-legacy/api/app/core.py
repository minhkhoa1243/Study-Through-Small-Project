"""Phiên đăng nhập, phân quyền hai lớp (vai trò + từng hồ sơ), nhật ký, thông báo, cài đặt."""
import hashlib
import secrets
import smtplib
from datetime import timedelta
from email.message import EmailMessage

from fastapi import Depends, HTTPException, Request, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import settings
from .db import get_db
from .models import Assessment, Audit, AuthSession, Booking, Company, Notification, Setting, User, now

COOKIE = "esg_session"

DEFAULT_SETTINGS = {
    # Mức phí và tỷ lệ hoàn sớm là SỐ MẪU: Đặc tả mục 12 ghi các con số này chưa chốt. Sửa trong phần quản trị.
    "fees": {"deep_check": 500_000, "verification_desk": 5_000_000, "verification_onsite": 12_000_000},
    "refund_early_rate": {"value": 0.8},
    "weights": {"mandatory": 60, "voluntary": 40},
    "durations": {"desk": 5, "onsite": 10},
    "confidence": {"threshold": 0.6},
}


def L(vi: str, en: str) -> dict:
    return {"vi": vi, "en": en}


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def client_ip(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for", "")
    return fwd.split(",")[0].strip() if fwd else (request.client.host if request.client else "")


def get_setting(db: Session, key: str) -> dict:
    row = db.get(Setting, key)
    return {**DEFAULT_SETTINGS.get(key, {}), **(row.value if row else {})}


def set_setting(db: Session, key: str, value: dict) -> None:
    row = db.get(Setting, key)
    if row:
        row.value = value
    else:
        db.add(Setting(key=key, value=value))


def start_session(db: Session, user: User, request: Request, response: Response) -> None:
    token = secrets.token_urlsafe(32)
    db.add(AuthSession(token_hash=hash_token(token), user_id=user.id, user_agent=request.headers.get("user-agent", "")[:300]))
    response.set_cookie(COOKIE, token, httponly=True, samesite="lax", secure=settings.cookie_secure, path="/")


def optional_user(request: Request, db: Session = Depends(get_db)) -> User | None:
    token = request.cookies.get(COOKIE)
    if not token:
        return None
    sess = db.scalar(select(AuthSession).where(AuthSession.token_hash == hash_token(token)))
    if not sess:
        return None
    t = now()
    if t - sess.last_seen > timedelta(minutes=settings.session_idle_minutes):
        db.delete(sess)  # phiên hết hạn sau 30 phút không thao tác
        db.commit()
        return None
    if t - sess.last_seen > timedelta(seconds=30):
        sess.last_seen = t
        db.commit()
    return sess.user


def current_user(user: User | None = Depends(optional_user)) -> User:
    if not user:
        raise HTTPException(401, "not_authenticated")
    return user


def require_role(*roles: str):
    def dep(user: User = Depends(current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(403, "forbidden")
        if user.role == "verifier" and user.verifier_status != "approved" and "verifier_pending_ok" not in roles:
            raise HTTPException(403, "verifier_not_approved")
        return user

    return dep


business_user = require_role("business")
verifier_user = require_role("verifier")
admin_user = require_role("admin")


def audit(db: Session, request: Request | None, user: User | None, action: str, target: str = "", **detail) -> None:
    db.add(
        Audit(
            user_id=user.id if user else None,
            email=user.email if user else "",
            action=action,
            target=target,
            detail=detail,
            ip=client_ip(request) if request else "",
        )
    )


def send_mail(to: str, subject: str, body: str) -> None:
    """Gửi qua SMTP nếu đã cấu hình; nếu chưa thì ghi vào data/outbox để xem lại khi phát triển."""
    if settings.smtp_host:
        msg = EmailMessage()
        msg["From"], msg["To"], msg["Subject"] = settings.mail_from, to, subject
        msg.set_content(body)
        try:
            with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15) as s:
                s.starttls()
                if settings.smtp_user:
                    s.login(settings.smtp_user, settings.smtp_password)
                s.send_message(msg)
        except Exception as e:  # thư lỗi không được làm hỏng nghiệp vụ
            print(f"[mail] gửi lỗi tới {to}: {e}")
        return
    out = settings.data_dir / "outbox"
    out.mkdir(exist_ok=True)
    name = f"{now().strftime('%Y%m%d-%H%M%S-%f')}.txt"
    (out / name).write_text(f"To: {to}\nSubject: {subject}\n\n{body}\n", encoding="utf-8")


def notify(db: Session, user: User, kind: str, title: dict, body: dict | None = None, link: str = "") -> None:
    body = body or {"vi": "", "en": ""}
    db.add(Notification(user_id=user.id, kind=kind, title=title, body=body, link=link))
    if settings.simple_mode:
        return  # khách ẩn danh không có email thật
    if (user.email_prefs or {}).get(kind, True):
        lang = user.locale if user.locale in ("vi", "en") else "vi"
        text = body.get(lang, "") + (f"\n\n{settings.web_url}{link}" if link else "")
        send_mail(user.email, title.get(lang, ""), text)


def company_of(db: Session, user: User) -> Company | None:
    own = db.scalar(select(Company).where(Company.owner_id == user.id))
    if own:
        return own
    for c in db.scalars(select(Company)):
        if user.email.lower() in [m.lower() for m in (c.members or [])]:
            return c
    return None


def require_company(db: Session, user: User) -> Company:
    c = company_of(db, user)
    if not c:
        raise HTTPException(409, "company_required")
    return c


def own_assessment(db: Session, user: User, assessment_id: int) -> Assessment:
    """Doanh nghiệp chỉ đọc được đợt đánh giá của chính mình. Trả 404 để không lộ hồ sơ có tồn tại hay không."""
    a = db.get(Assessment, assessment_id)
    c = company_of(db, user) if user.role == "business" else None
    if not a or not c or a.company_id != c.id:
        raise HTTPException(404, "not_found")
    return a


def assigned_booking(db: Session, user: User, booking_id: int) -> Booking:
    """Chuyên viên chỉ thấy hồ sơ được giao và đã thanh toán."""
    b = db.get(Booking, booking_id)
    if not b or b.verifier_id != user.id or b.status in ("pending_payment", "cancelled"):
        raise HTTPException(404, "not_found")
    return b


def readable_assessment(db: Session, user: User, assessment_id: int) -> Assessment:
    """Đọc được nếu là doanh nghiệp chủ hồ sơ, hoặc chuyên viên đang được giao hồ sơ đó."""
    if user.role == "business":
        return own_assessment(db, user, assessment_id)
    if user.role == "verifier":
        b = db.scalar(
            select(Booking).where(
                Booking.assessment_id == assessment_id,
                Booking.verifier_id == user.id,
                Booking.status.notin_(["pending_payment", "cancelled"]),
            )
        )
        if b:
            return b.assessment
    raise HTTPException(404, "not_found")
