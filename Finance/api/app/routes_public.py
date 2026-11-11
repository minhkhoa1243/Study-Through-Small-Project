"""Trang tra cứu mã cho ngân hàng (không cần tài khoản) và webhook thanh toán."""
import mimetypes

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from fastapi.responses import FileResponse, Response, StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from . import codes, payments, pdf
from .config import settings
from .core import client_ip
from .db import get_db

router = APIRouter(prefix="/api")


class LookupIn(BaseModel):
    code: str = Field(min_length=8, max_length=80)


def _payload(db: Session, row, check_integrity: bool = True) -> dict:
    return {"snapshot": row.snapshot, "manifest": row.manifest, "snapshot_sha256": row.snapshot_hash, "level": row.level,
            "created_at": row.created_at.isoformat(), "expires_at": row.expires_at.isoformat() if row.expires_at else None,
            "newer_version": codes.has_newer(db, row), "integrity": codes.integrity(row) if check_integrity else None}


@router.post("/public/lookup")
def lookup(body: LookupIn, request: Request, db: Session = Depends(get_db)):
    row = codes.resolve(db, body.code, client_ip(request), "view")
    return _payload(db, row)


@router.post("/public/lookup/file")
def lookup_file(body: LookupIn, name: str, request: Request, db: Session = Depends(get_db)):
    row = codes.resolve(db, body.code, client_ip(request), "file")
    if name not in {m["name"] for m in row.manifest}:
        raise HTTPException(404, "not_found")
    media = mimetypes.guess_type(name)[0] or "application/octet-stream"
    return FileResponse(settings.data_dir / row.folder / name, media_type=media, filename=name, content_disposition_type="inline")


@router.post("/public/lookup/summary.pdf")
def lookup_summary(body: LookupIn, request: Request, db: Session = Depends(get_db)):
    row = codes.resolve(db, body.code, client_ip(request), "file")
    return Response(pdf.snapshot_pdf(row.snapshot, row.manifest, codes.normalize(body.code)), media_type="application/pdf")


@router.post("/public/lookup/zip")
def lookup_zip(body: LookupIn, request: Request, db: Session = Depends(get_db)):
    row = codes.resolve(db, body.code, client_ip(request), "download")
    buf = codes.build_zip(row, codes.normalize(body.code))
    return StreamingResponse(buf, media_type="application/zip", headers={"Content-Disposition": f'attachment; filename="ho-so-esg-{row.hint}.zip"'})


@router.post("/payments/webhook")
async def payment_webhook(request: Request, x_signature: str = Header(""), db: Session = Depends(get_db)):
    """Đơn vị trung gian thanh toán gọi vào đây khi tiền về. Kiểm chữ ký, chống xử lý trùng, khớp số tiền."""
    return payments.process_webhook(db, await request.body(), x_signature)


@router.get("/health")
def health():
    return {"status": "ok"}
