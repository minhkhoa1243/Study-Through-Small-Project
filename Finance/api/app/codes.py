"""Mã hồ sơ: đóng băng một bản chụp chỉ đọc, lập bảng kê mã băm, chỉ lưu dạng băm của mã."""
import hashlib
import io
import json
import os
import secrets
import shutil
import zipfile
from datetime import timedelta

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from . import checks
from .config import settings
from .core import hash_token
from .models import Assessment, Booking, Document, DossierCode, LookupLog, Result, Review, now

_B32 = "ABCDEFGHJKMNPQRSTVWXYZ23456789"  # bỏ ký tự dễ nhầm
MAX_FAILS, FAIL_WINDOW_MIN = 5, 15


def new_code() -> str:
    """5 nhóm × 5 ký tự trên bảng 30 ký tự ≈ 122 bit ngẫu nhiên."""
    return "ESG-" + "-".join("".join(secrets.choice(_B32) for _ in range(5)) for _ in range(5))


def normalize(code: str) -> str:
    return "".join(code.upper().split())


def sha256_file(path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def _digest(snapshot: dict, manifest: list) -> str:
    raw = json.dumps({"snapshot": snapshot, "manifest": manifest}, sort_keys=True, ensure_ascii=False).encode()
    return hashlib.sha256(raw).hexdigest()


def build_snapshot(db: Session, a: Assessment) -> dict:
    c = a.company
    mand, vol = checks.scope(db, a)
    results = {r.criterion_id: r for r in db.scalars(select(Result).where(Result.assessment_id == a.id))}
    basic = (a.basic or {}).get("items", {})
    rows = []
    for cr in mand + vol:
        r = results.get(cr.id)
        status = r.status if r else basic.get(str(cr.id), "missing")
        rows.append({
            "code": cr.code, "title": cr.title["vi"], "title_en": cr.title.get("en", ""), "grp": cr.grp, "kind": cr.kind,
            "status": status, "level": r.level if r else "self", "source": r.source if r else "basic",
            "reason": (r.reason or {}).get("vi", "") if r else "", "reason_en": (r.reason or {}).get("en", "") if r else "",
            "confidence": r.confidence if r else None, "evidence": r.evidence if r else [],
        })
    summary = checks.summarize(db, a)
    snap = {
        "company": {"name": c.name, "tax_code": c.tax_code, "industry": c.industry, "size_group": c.size_group,
                    "address": c.address, "representative": c.representative, "intl_standard": c.intl_standard},
        "period": a.period, "version": a.version.label, "issued_at": now().isoformat(),
        "summary": summary, "level": summary["level"] if summary else "self", "criteria": rows,
        "frameworks": a.frameworks or [], "verification": None,
    }
    b = db.scalar(select(Booking).where(Booking.assessment_id == a.id, Booking.status == "completed").order_by(Booking.id.desc()))
    if b:
        verdicts = [r.verdict for r in db.scalars(select(Review).where(Review.booking_id == b.id))]
        snap["verification"] = {
            "verifier": b.verifier.name, "signed_at": b.signed_at.isoformat(), "scope": b.scope, "mode": b.mode,
            "appointment": b.appointment.isoformat(), "confirmed": verdicts.count("confirm"), "rejected": verdicts.count("reject"),
            "booking_id": b.id,
        }
    return snap


def issue(db: Session, a: Assessment, expires_days: int | None) -> tuple[DossierCode, str]:
    snap = build_snapshot(db, a)
    folder = f"snapshots/{secrets.token_hex(12)}"
    root = settings.data_dir / folder
    root.mkdir(parents=True)
    manifest = []
    docs = db.scalars(select(Document).where(Document.assessment_id == a.id, Document.superseded.is_(False), Document.scan != "infected").order_by(Document.id))
    for i, d in enumerate(docs, start=1):
        name = f"{i:02d}-{d.filename}"
        dest = root / name
        shutil.copyfile(settings.data_dir / d.path, dest)
        os.chmod(dest, 0o444)
        manifest.append({"name": name, "sha256": sha256_file(dest), "size": d.size, "kind": d.kind})
    if snap["verification"]:
        from .views import verification_report
        from .pdf import verification_pdf

        data = verification_pdf(verification_report(db, db.get(Booking, snap["verification"]["booking_id"])))
        dest = root / "bien-ban-tham-tra.pdf"
        dest.write_bytes(data)
        os.chmod(dest, 0o444)
        manifest.append({"name": dest.name, "sha256": hashlib.sha256(data).hexdigest(), "size": len(data), "kind": "report"})
    code = new_code()
    row = DossierCode(
        assessment_id=a.id, code_hash=hash_token(normalize(code)), hint=code[-5:], snapshot=snap, manifest=manifest,
        snapshot_hash=_digest(snap, manifest), level=snap["level"], folder=folder,
        expires_at=now() + timedelta(days=expires_days) if expires_days else None,
    )
    db.add(row)
    a.status = "issued"
    db.flush()
    db.refresh(a)
    row.created_at = max(row.created_at, a.updated_at)  # mốc để biết hồ sơ có đổi sau khi phát hành hay không
    return row, code


def integrity(row: DossierCode) -> dict:
    """Phát hiện chỉnh sửa: tính lại mã băm từng tệp và mã băm của bản chụp."""
    root = settings.data_dir / row.folder
    bad = []
    for m in row.manifest:
        p = root / m["name"]
        if not p.exists() or sha256_file(p) != m["sha256"]:
            bad.append(m["name"])
    snapshot_ok = _digest(row.snapshot, row.manifest) == row.snapshot_hash
    return {"ok": not bad and snapshot_ok, "tampered_files": bad, "snapshot_ok": snapshot_ok}


def resolve(db: Session, code: str, ip: str, action: str = "view") -> DossierCode:
    """Tra mã từ trang công khai. Khoá tạm khi nhập sai nhiều lần; ghi nhật ký mỗi lần tra cứu và tải."""
    since = now() - timedelta(minutes=FAIL_WINDOW_MIN)
    fails = db.scalar(select(func.count()).select_from(LookupLog).where(LookupLog.action == "fail", LookupLog.ip == ip, LookupLog.at >= since))
    if fails >= MAX_FAILS:
        raise HTTPException(429, "too_many_attempts")
    row = db.scalar(select(DossierCode).where(DossierCode.code_hash == hash_token(normalize(code))))
    if not row:
        db.add(LookupLog(code_id=None, action="fail", ip=ip))
        db.commit()
        raise HTTPException(404, "invalid_code")
    if row.revoked_at:
        raise HTTPException(410, "revoked")
    if row.expires_at and row.expires_at < now():
        raise HTTPException(410, "expired")
    db.add(LookupLog(code_id=row.id, action=action, ip=ip))
    db.commit()
    return row


def has_newer(db: Session, row: DossierCode) -> bool:
    newer = db.scalar(select(func.count()).select_from(DossierCode).where(DossierCode.assessment_id == row.assessment_id, DossierCode.id > row.id))
    a = db.get(Assessment, row.assessment_id)
    return bool(newer) or bool(a and a.updated_at > row.created_at)


def build_zip(row: DossierCode, code: str) -> io.BytesIO:
    from .pdf import snapshot_pdf

    buf = io.BytesIO()
    root = settings.data_dir / row.folder
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("00-tom-tat-ho-so.pdf", snapshot_pdf(row.snapshot, row.manifest, code))
        for m in row.manifest:
            z.write(root / m["name"], f"tai-lieu/{m['name']}")
        lines = [f"{m['sha256']}  tai-lieu/{m['name']}" for m in row.manifest]
        z.writestr("bang-ke-ma-bam.sha256", "\n".join(lines) + "\n")
        z.writestr("ban-chup.json", json.dumps({"snapshot": row.snapshot, "manifest": row.manifest, "snapshot_sha256": row.snapshot_hash}, ensure_ascii=False, indent=2))
    buf.seek(0)
    return buf
