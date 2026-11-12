from contextlib import asynccontextmanager

from fastapi import FastAPI
from starlette.middleware.sessions import SessionMiddleware

from . import jobs, routes_admin, routes_assistant, routes_auth, routes_business, routes_public, routes_verifier
from .config import settings
from .db import Base, SessionLocal, engine
from .migrate import add_missing_columns
from .seed import seed


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(engine)
    add_missing_columns()
    with SessionLocal() as db:
        seed(db)
    stop = jobs.start_inline_worker() if settings.inline_worker else None
    yield
    if stop:
        stop.set()


app = FastAPI(title="Nền tảng thẩm định ESG — dịch vụ lõi", lifespan=lifespan)
# Chỉ dùng cho tham số 'state' của luồng OAuth; phiên đăng nhập nằm ở cookie HttpOnly riêng.
app.add_middleware(SessionMiddleware, secret_key=settings.secret_key, same_site="lax", https_only=settings.cookie_secure)

for r in (routes_public, routes_auth, routes_business, routes_verifier, routes_assistant, routes_admin):
    app.include_router(r.router)
