"""Luồng A: đăng nhập Google (OpenID Connect), chọn vai trò lần đầu, đường đăng nhập riêng cho quản trị."""
from authlib.integrations.starlette_client import OAuth
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field
from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from .config import settings
from .core import COOKIE, L, audit, company_of, current_user, hash_token, notify, start_session
from .db import get_db
from .models import AuthSession, Notification, User, now
from .views import company_out, user_out

router = APIRouter(prefix="/api")

oauth = OAuth()
if settings.google_client_id:
    oauth.register(
        name="google",
        client_id=settings.google_client_id,
        client_secret=settings.google_client_secret,
        server_metadata_url="https://accounts.google.com/.well-known/openid-configuration",
        client_kwargs={"scope": "openid email profile"},  # chỉ xin ba quyền: email, tên, ảnh đại diện
    )


def login_user(db: Session, email: str, name: str, picture: str, admin: bool) -> User:
    email = email.strip().lower()
    if admin and email not in settings.admin_emails:
        raise HTTPException(403, "admin_not_allowed")
    user = db.scalar(select(User).where(User.email == email))
    if not user:
        user = User(email=email, name=name or email.split("@")[0], picture=picture)
        db.add(user)
        db.flush()
    else:
        user.picture = picture or user.picture
    if admin:
        user.role, user.terms_at = "admin", user.terms_at or now()
    return user


@router.get("/auth/config")
def auth_config():
    return {"google": bool(settings.google_client_id), "dev_login": settings.dev_login, "dev_switch": settings.dev_login, "platform_name": settings.platform_legal_name,
            "idle_minutes": settings.session_idle_minutes, "payment_provider": settings.payment_provider}


@router.get("/auth/google/login")
async def google_login(request: Request, admin: int = 0):
    if not settings.google_client_id:
        raise HTTPException(404, "google_not_configured")
    request.session["admin"] = bool(admin)
    return await oauth.google.authorize_redirect(request, f"{settings.web_url}/api/auth/google/callback")


@router.get("/auth/google/callback")
async def google_callback(request: Request, db: Session = Depends(get_db)):
    try:
        token = await oauth.google.authorize_access_token(request)
    except Exception:
        return RedirectResponse(f"{settings.web_url}/login?error=google")
    info = token.get("userinfo") or {}
    if not info.get("email") or not info.get("email_verified", True):
        return RedirectResponse(f"{settings.web_url}/login?error=email")
    admin = bool(request.session.pop("admin", False))
    try:
        user = login_user(db, info["email"], info.get("name", ""), info.get("picture", ""), admin)
    except HTTPException:
        return RedirectResponse(f"{settings.web_url}/admin/login?error=not_allowed")
    resp = RedirectResponse(f"{settings.web_url}/")
    start_session(db, user, request, resp)
    audit(db, request, user, "login", "google", admin=admin)
    db.commit()
    return resp


class DevLogin(BaseModel):
    email: str = Field(pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$", max_length=255)
    name: str = ""
    admin: bool = False


@router.post("/auth/dev-login")
def dev_login(body: DevLogin, request: Request, response: Response, db: Session = Depends(get_db)):
    """Đăng nhập thử khi chưa cấu hình Google. Tắt hẳn khi đã có GOOGLE_CLIENT_ID (trừ khi DEV_LOGIN=1)."""
    if not settings.dev_login:
        raise HTTPException(404, "dev_login_disabled")
    user = login_user(db, body.email, body.name, "", body.admin)
    start_session(db, user, request, response)
    audit(db, request, user, "login", "dev", admin=body.admin)
    db.commit()
    return user_out(user)


class DevSwitch(BaseModel):
    role: str = Field(pattern="^(admin|business|verifier)$")


@router.post("/auth/dev-switch")
def dev_switch(body: DevSwitch, request: Request, response: Response, db: Session = Depends(get_db)):
    """Chế độ chạy thử: vào thẳng một vai trò bằng tài khoản demo, không qua đăng nhập.
    Chỉ có khi DEV_LOGIN đang bật (mặc định khi chưa cấu hình Google); tự tắt khi chạy thật."""
    if not settings.dev_login:
        raise HTTPException(404, "dev_login_disabled")
    from .seed import demo_user

    old = request.cookies.get(COOKIE)
    if old:
        db.execute(delete(AuthSession).where(AuthSession.token_hash == hash_token(old)))
    user = demo_user(db, body.role)
    start_session(db, user, request, response)
    audit(db, request, user, "login", "dev_switch", role=body.role)
    db.commit()
    return user_out(user)


@router.post("/auth/logout")
def logout(request: Request, response: Response, db: Session = Depends(get_db)):
    token = request.cookies.get(COOKIE)
    if token:
        db.execute(delete(AuthSession).where(AuthSession.token_hash == hash_token(token)))
        db.commit()
    response.delete_cookie(COOKIE, path="/")
    return {"ok": True}


@router.post("/auth/logout-all")
def logout_all(request: Request, response: Response, user: User = Depends(current_user), db: Session = Depends(get_db)):
    db.execute(delete(AuthSession).where(AuthSession.user_id == user.id))
    audit(db, request, user, "logout_all")
    db.commit()
    response.delete_cookie(COOKIE, path="/")
    return {"ok": True}


@router.get("/me")
def me(user: User = Depends(current_user), db: Session = Depends(get_db)):
    c = company_of(db, user) if user.role == "business" else None
    unread = len(list(db.scalars(select(Notification.id).where(Notification.user_id == user.id, Notification.read.is_(False)))))
    sessions = len(list(db.scalars(select(AuthSession.id).where(AuthSession.user_id == user.id))))
    return {"user": user_out(user), "company": company_out(c) if c else None, "unread": unread, "sessions": sessions}


class Onboarding(BaseModel):
    accept_terms: bool
    role: str = Field(pattern="^(business|verifier)$")
    expertise: list[str] = []
    certificate: str = ""
    accept_contractor: bool = False  # chuyên viên: đồng ý hợp đồng cộng tác thẩm tra với nền tảng


@router.post("/me/onboarding")
def onboarding(body: Onboarding, request: Request, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if not body.accept_terms:
        raise HTTPException(422, "terms_required")  # không đồng ý thì không vào được
    if user.role:
        raise HTTPException(409, "role_already_set")
    user.terms_at, user.role = now(), body.role
    if body.role == "verifier":
        if not body.expertise or not body.certificate.strip():
            raise HTTPException(422, "expertise_required")
        if not body.accept_contractor:
            raise HTTPException(422, "contractor_agreement_required")
        user.contractor_agreed_at = now()
        user.expertise, user.certificate, user.verifier_status = body.expertise, body.certificate.strip(), "pending"
        for admin in db.scalars(select(User).where(User.role == "admin")):
            notify(db, admin, "verifier_pending", L(f"Chuyên viên chờ duyệt: {user.name}", f"Verifier awaiting approval: {user.name}"), link="/admin?tab=verifiers")
    audit(db, request, user, "onboarding", body.role)
    db.commit()
    return user_out(user)


class ProfilePatch(BaseModel):
    name: str | None = Field(None, min_length=1, max_length=120)
    phone: str | None = Field(None, max_length=40)
    locale: str | None = Field(None, pattern="^(vi|en)$")
    email_prefs: dict[str, bool] | None = None


@router.patch("/me")
def patch_me(body: ProfilePatch, user: User = Depends(current_user), db: Session = Depends(get_db)):
    for k, v in body.model_dump(exclude_none=True).items():
        setattr(user, k, v)
    db.commit()
    return user_out(user)


@router.get("/notifications")
def notifications(user: User = Depends(current_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(Notification).where(Notification.user_id == user.id).order_by(Notification.id.desc()).limit(50))
    return [{"id": n.id, "kind": n.kind, "title": n.title, "body": n.body, "link": n.link, "read": n.read, "at": n.at.isoformat()} for n in rows]


@router.post("/notifications/read")
def notifications_read(user: User = Depends(current_user), db: Session = Depends(get_db)):
    db.execute(update(Notification).where(Notification.user_id == user.id).values(read=True))
    db.commit()
    return {"ok": True}
