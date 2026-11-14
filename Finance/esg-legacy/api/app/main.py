from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from starlette.middleware.sessions import SessionMiddleware

from . import jobs, routes_admin, routes_assistant, routes_auth, routes_business, routes_public, routes_simple, routes_verifier
from .config import settings
from .db import Base, SessionLocal, engine
from .migrate import add_missing_columns
from .seed import seed


class WebFiles(StaticFiles):
    """Giao diện build tĩnh: /legal -> legal.html, / -> index.html, không có thì 404.html."""

    def lookup_path(self, path: str):
        # Ưu tiên legal.html hơn thư mục legal/ (Next.js xuất cả hai; thư mục chỉ chứa dữ liệu điều hướng).
        if path.strip("/") and "." not in path.rsplit("/", 1)[-1]:
            full, st = super().lookup_path(path.rstrip("/") + ".html")
            if st is not None:
                return full, st
        return super().lookup_path(path)


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(engine)
    add_missing_columns()
    with SessionLocal() as db:
        seed(db, demo=not settings.simple_mode)
    stop = jobs.start_inline_worker() if settings.inline_worker else None
    yield
    if stop:
        stop.set()


app = FastAPI(title="Nền tảng thẩm định ESG — dịch vụ lõi", lifespan=lifespan)
# Chỉ dùng cho tham số 'state' của luồng OAuth; phiên đăng nhập nằm ở cookie HttpOnly riêng.
app.add_middleware(SessionMiddleware, secret_key=settings.secret_key, same_site="lax", https_only=settings.cookie_secure)

if settings.simple_mode:
    # Tạm ngắt: thẩm tra (chuyên viên), quản trị, tra cứu mã hồ sơ cho ngân hàng và webhook thanh toán.
    # Đăng nhập Google và đăng nhập thử tự tắt qua config; /api/me vẫn còn để giao diện biết phiên khách.
    routers = (routes_simple, routes_auth, routes_business, routes_assistant)
else:
    routers = (routes_public, routes_auth, routes_business, routes_verifier, routes_assistant, routes_admin, routes_simple)
for r in routers:
    app.include_router(r.router)

# Giao diện đã build tĩnh (web/out) do chính FastAPI phục vụ: một tiến trình, một cổng, dễ đóng gói Docker.
if settings.static_dir and Path(settings.static_dir, "index.html").exists():
    app.mount("/", WebFiles(directory=settings.static_dir, html=True), name="web")
