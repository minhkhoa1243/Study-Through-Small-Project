"""Lõi dùng chung: phiên khách = tenant, lỗi chuẩn, nhật ký audit chuỗi hash, state machine khai báo."""
import hashlib
import json
import secrets
from contextvars import ContextVar
from datetime import timedelta

from fastapi import Depends, HTTPException, Request, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import settings
from .db import get_db
from .models import AuditEvent, GuestSession, Organization, now

COOKIE = "glp_session"

ROLES = {"OWNER": "Chủ doanh nghiệp", "ANALYST": "Chuyên viên dữ liệu", "VIEWER": "Chỉ xem", "ADMIN": "Quản trị hệ số"}
# Người thực hiện của request hiện tại, để audit và lịch sử trạng thái ghi đúng ai làm.
ACTOR: ContextVar[str] = ContextVar("actor", default="khách")
# Các lệnh ghi Viewer vẫn được gọi: đổi phiên/đăng nhập tester và hỏi trợ lý.
VIEWER_ALLOWED = ("/api/v1/session", "/api/v1/auth/", "/api/v1/assistant/")


def actor_of(s: GuestSession) -> str:
    return f"{s.role.lower()}#{s.id}" + (" (tester)" if s.tester else "")


class ApiError(HTTPException):
    """Lỗi theo dạng chuẩn {code, message, details} với mã lỗi ổn định (mục 6.3)."""

    def __init__(self, status: int, code: str, message: str, details=None):
        super().__init__(status, {"code": code, "message": message, "details": details})


def sha256(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


def canonical(obj) -> bytes:
    return json.dumps(obj, sort_keys=True, ensure_ascii=False, separators=(",", ":"), default=str).encode()


# ---------- Tenant ----------

def _hash(token: str) -> str:
    return sha256(token.encode())


def session_of(request: Request, db: Session) -> GuestSession | None:
    token = request.cookies.get(COOKIE)
    s = db.scalar(select(GuestSession).where(GuestSession.token_hash == _hash(token))) if token else None
    if not s or now() - s.last_seen > timedelta(days=settings.session_days):
        return None
    return s


async def current_session(request: Request, db: Session = Depends(get_db)) -> GuestSession:
    # async để ACTOR đặt trong task của request, các hàm sync chạy sau (threadpool) thấy được giá trị này.
    """Phiên lấy từ cookie HttpOnly. Tenant và vai trò luôn lấy từ phiên ở server, không bao giờ từ body hay URL.
    Quyền kiểm ở server: Viewer bị chặn mọi lệnh ghi dù giao diện có ẩn nút hay không."""
    s = session_of(request, db)
    if not s:
        raise ApiError(401, "no_session", "Phiên làm việc đã hết. Tải lại trang để bắt đầu.")
    if now() - s.last_seen > timedelta(minutes=5):
        s.last_seen = now()
        db.commit()
    ACTOR.set(actor_of(s))
    request.state.role = s.role
    if s.role == "VIEWER" and request.method not in ("GET", "HEAD", "OPTIONS") and not request.url.path.startswith(VIEWER_ALLOWED):
        raise ApiError(403, "forbidden_role", "Vai trò Chỉ xem không được thay đổi dữ liệu.")
    return s


def current_org(s: GuestSession = Depends(current_session), db: Session = Depends(get_db)) -> Organization:
    return db.get(Organization, s.org_id)


def require(*roles: str):
    """Dependency: chỉ các vai trò liệt kê mới gọi được endpoint."""
    def dep(s: GuestSession = Depends(current_session)) -> GuestSession:
        if s.role not in roles:
            raise ApiError(403, "forbidden_role", f"Cần vai trò {' hoặc '.join(ROLES[r] for r in roles)}.", {"role": s.role, "need": list(roles)})
        return s
    return dep


def new_session(db: Session, response: Response, org_id: int, role: str = "OWNER", tester: bool = False) -> GuestSession:
    token = secrets.token_urlsafe(32)
    s = GuestSession(token_hash=_hash(token), org_id=org_id, role=role, tester=tester)
    db.add(s)
    db.flush()
    response.set_cookie(COOKIE, token, httponly=True, samesite="lax", secure=settings.cookie_secure, path="/",
                        max_age=settings.session_days * 86400)
    ACTOR.set(actor_of(s))
    return s


def start_guest(db: Session, response: Response) -> Organization:
    org = Organization(status="ACTIVE")
    db.add(org)
    db.flush()
    new_session(db, response, org.id)
    return org


def owned(db: Session, model, obj_id: int, org: Organization):
    """Đọc một bản ghi của đúng tenant; sai tenant trả 404 như không tồn tại và ghi security event (GLP-014)."""
    obj = db.get(model, obj_id)
    if not obj or getattr(obj, "org_id", None) != org.id:
        if obj is not None:
            audit(db, org.id, "security_cross_tenant", f"{model.__tablename__}:{obj_id}")
            db.commit()
        raise ApiError(404, "not_found", "Không tìm thấy dữ liệu.")
    return obj


# ---------- Audit ----------

def audit(db: Session, org_id: int | None, action: str, target: str = "", reason: str = "", actor: str | None = None, **detail) -> None:
    actor = actor or ACTOR.get()
    prev = db.scalar(select(AuditEvent.hash).order_by(AuditEvent.id.desc()).limit(1)) or ""
    ts = now()
    h = sha256(canonical([prev, org_id, actor, action, target, reason, detail, ts.isoformat()]))
    db.add(AuditEvent(org_id=org_id, actor=actor, action=action, target=target, reason=reason, detail=detail, ts=ts, prev_hash=prev, hash=h))
    db.flush()


def verify_audit_chain(db: Session) -> bool:
    prev = ""
    for e in db.scalars(select(AuditEvent).order_by(AuditEvent.id)):
        h = sha256(canonical([prev, e.org_id, e.actor, e.action, e.target, e.reason, e.detail, e.ts.isoformat()]))
        if e.prev_hash != prev or e.hash != h:
            return False
        prev = e.hash
    return True


# ---------- State machine (mục 3.6) ----------

TRANSITIONS = {
    "import_job": {"QUEUED": {"SCANNING", "CANCELLED"}, "SCANNING": {"VALIDATING", "FAILED"}, "VALIDATING": {"PROCESSING", "FAILED"},
                   "PROCESSING": {"COMPLETED", "COMPLETED_WITH_WARNINGS", "FAILED"},
                   "COMPLETED": {"REVERTED"}, "COMPLETED_WITH_WARNINGS": {"REVERTED"}},
    "calculation_run": {"CREATED": {"QUEUED", "CANCELLED"}, "QUEUED": {"RUNNING", "CANCELLED"}, "RUNNING": {"COMPLETED", "FAILED"},
                        "COMPLETED": {"REVIEWED"}},
    "report": {"DRAFT": {"REVIEW", "SUPERSEDED", "WITHDRAWN"}, "REVIEW": {"PUBLISHED", "DRAFT", "SUPERSEDED", "WITHDRAWN"},
               "PUBLISHED": {"SUPERSEDED", "CORRECTED", "WITHDRAWN"}},
}


class TransitionError(ApiError):
    def __init__(self, kind: str, frm: str, to: str):
        super().__init__(409, "invalid_transition", f"Không chuyển được {kind} từ {frm} sang {to}.")


def transition(obj, kind: str, to: str, reason: str = "") -> None:
    frm = obj.status
    if to not in TRANSITIONS[kind].get(frm, set()):
        raise TransitionError(kind, frm, to)
    obj.status = to
    obj.events = list(obj.events or []) + [{"from": frm, "to": to, "at": now().isoformat(), "actor": ACTOR.get(), "reason": reason}]
