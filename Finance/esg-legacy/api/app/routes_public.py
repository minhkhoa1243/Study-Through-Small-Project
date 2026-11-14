"""Trang tra cứu mã cho ngân hàng (không cần tài khoản) và webhook thanh toán."""
import mimetypes

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from fastapi.responses import FileResponse, Response, StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from . import codes, payments, pdf
from .config import settings
from .core import L, client_ip, notify
from .models import Assessment, User
from .db import get_db

router = APIRouter(prefix="/api")


class CodeOnly(BaseModel):
    code: str = Field(min_length=8, max_length=80)


class StartIn(CodeOnly):
    email: str = Field(pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$", max_length=255)


class VerifyIn(CodeOnly):
    challenge_id: int
    otp: str = Field(min_length=4, max_length=10)


class LookupIn(CodeOnly):
    token: str = Field(min_length=10, max_length=100)


def _payload(db: Session, row, ch) -> dict:
    return {"snapshot": row.snapshot, "manifest": row.manifest, "snapshot_sha256": row.snapshot_hash, "level": row.level,
            "created_at": row.created_at.isoformat(), "expires_at": row.expires_at.isoformat() if row.expires_at else None,
            "newer_version": codes.has_newer(db, row), "integrity": codes.integrity(row),
            "recipient": {"email": ch.email, "org": row.recipient_org or "", "purpose": row.purpose or ""},
            "include_documents": bool(row.include_documents),
            "session_expires_at": ch.token_expires_at.isoformat()}


@router.post("/public/lookup/start")
def lookup_start(body: StartIn, request: Request, db: Session = Depends(get_db)):
    """Bước 1: mã + email người nhận. Mã xác thực được gửi tới đúng email doanh nghiệp đã chỉ định."""
    ch, otp = codes.start_challenge(db, body.code, body.email, client_ip(request))
    out = {"challenge_id": ch.id, "expires_in_min": codes.OTP_TTL_MIN, "sent_to": body.email.strip().lower()}
    if settings.dev_login:
        out["dev_otp"] = otp  # chỉ ở chế độ chạy thử, khi chưa có máy chủ gửi thư thật
    return out


@router.post("/public/lookup/verify")
def lookup_verify(body: VerifyIn, request: Request, db: Session = Depends(get_db)):
    row, token = codes.verify_challenge(db, body.code, body.challenge_id, body.otp, client_ip(request))
    owner = db.get(User, db.get(Assessment, row.assessment_id).company.owner_id)
    if owner:
        notify(db, owner, "code_viewed", L(f"Mã hồ sơ …{row.hint} vừa được mở", f"Dossier code …{row.hint} was opened"),
               L(f"Người nhận {row.recipient_email} đã xác thực và đang xem hồ sơ.", f"Recipient {row.recipient_email} verified and is viewing the dossier."),
               f"/assessments/{row.assessment_id}/codes")
        db.commit()
    return {"token": token, "expires_in_min": codes.TOKEN_TTL_MIN}


@router.post("/public/lookup")
def lookup(body: LookupIn, request: Request, db: Session = Depends(get_db)):
    row, ch = codes.authorize(db, body.code, body.token, client_ip(request), "view")
    return _payload(db, row, ch)


@router.post("/public/lookup/file")
def lookup_file(body: LookupIn, name: str, request: Request, db: Session = Depends(get_db)):
    row, _ = codes.authorize(db, body.code, body.token, client_ip(request), "file")
    if name not in {m["name"] for m in row.manifest}:
        raise HTTPException(404, "not_found")
    media = mimetypes.guess_type(name)[0] or "application/octet-stream"
    return FileResponse(settings.data_dir / row.folder / name, media_type=media, filename=name, content_disposition_type="inline")


@router.post("/public/lookup/summary.pdf")
def lookup_summary(body: LookupIn, request: Request, db: Session = Depends(get_db)):
    row, _ = codes.authorize(db, body.code, body.token, client_ip(request), "file")
    return Response(pdf.snapshot_pdf(row.snapshot, row.manifest, codes.normalize(body.code)), media_type="application/pdf")


@router.post("/public/lookup/zip")
def lookup_zip(body: LookupIn, request: Request, db: Session = Depends(get_db)):
    row, _ = codes.authorize(db, body.code, body.token, client_ip(request), "download")
    buf = codes.build_zip(row, codes.normalize(body.code))
    return StreamingResponse(buf, media_type="application/zip", headers={"Content-Disposition": f'attachment; filename="ho-so-esg-{row.hint}.zip"'})


@router.post("/payments/webhook")
async def payment_webhook(request: Request, x_signature: str = Header(""), db: Session = Depends(get_db)):
    """Đơn vị trung gian thanh toán gọi vào đây khi tiền về. Kiểm chữ ký, chống xử lý trùng, khớp số tiền."""
    return payments.process_webhook(db, await request.body(), x_signature)


@router.get("/health")
def health():
    return {"status": "ok"}
