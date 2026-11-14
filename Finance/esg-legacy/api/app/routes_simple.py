"""Chế độ gọn (SIMPLE_MODE=1): bản dùng thử công khai, chỉ còn tải tài liệu, chấm điểm, trợ lý và tra cứu pháp lý.

- Không đăng nhập: lần đầu vào trang, trình duyệt nhận một tài khoản khách ẩn danh (cookie phiên HttpOnly).
  Mỗi khách chỉ thấy hồ sơ của mình nhờ lớp phân quyền sẵn có (own_assessment).
- Chấm điểm chạy thẳng dây chuyền kiểm tra chuyên sâu, không qua thanh toán.
- Trang tra cứu pháp lý đọc kho tri thức, không cần phiên."""
import secrets
import shutil
import threading
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from . import samples, scoring
from .codes import sha256_file
from .config import settings
from .core import L, audit, business_user, company_of, optional_user, start_session
from .db import get_db
from .jobs import enqueue
from .models import Assessment, Company, Document, KDoc, User, now
from .routes_business import INDUSTRIES, SIZES, current_version
from .views import assessment_brief, company_out

router = APIRouter(prefix="/api")
_sample_lock = threading.Lock()


def _enabled() -> None:
    if not settings.simple_mode:
        raise HTTPException(404, "not_found")


def _new_assessment(db: Session, c: Company) -> Assessment:
    a = Assessment(company_id=c.id, period=f"Hồ sơ ngày {date.today():%d/%m/%Y}", version_id=current_version(db).id, selected=[])
    db.add(a)
    db.flush()
    return a


def _latest(db: Session, c: Company) -> Assessment:
    a = db.scalar(select(Assessment).where(Assessment.company_id == c.id).order_by(Assessment.id.desc()).limit(1))
    return a or _new_assessment(db, c)


def _state(c: Company, a: Assessment) -> dict:
    return {"company": company_out(c), "assessment_id": a.id}


@router.get("/health")
def health():
    return {"status": "ok", "simple_mode": settings.simple_mode}


@router.post("/guest")
def guest(request: Request, response: Response, user: User | None = Depends(optional_user), db: Session = Depends(get_db)):
    """Trả về hồ sơ đang làm của trình duyệt này; chưa có thì tạo khách ẩn danh mới."""
    _enabled()
    c = company_of(db, user) if user and user.role == "business" else None
    if c:
        a = _latest(db, c)
        db.commit()
        return _state(c, a)
    user = User(email=f"khach-{secrets.token_hex(8)}@guest.local", name="Khách", role="business", terms_at=now())
    db.add(user)
    db.flush()
    c = Company(owner_id=user.id, name="", tax_code="", legal_type="company", industry="manufacturing", size_group="small")
    db.add(c)
    db.flush()
    a = _new_assessment(db, c)
    start_session(db, user, request, response)
    audit(db, request, user, "guest_start")
    db.commit()
    return _state(c, a)


class CompanyIn(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    tax_code: str = Field("", pattern=r"^(\d{10}(-\d{3})?)?$")
    legal_type: str = Field("company", pattern="^(household|company)$")
    industry: str
    size_group: str


@router.put("/simple/company")
def save_company(body: CompanyIn, user: User = Depends(business_user), db: Session = Depends(get_db)):
    _enabled()
    if body.industry not in INDUSTRIES or body.size_group not in SIZES:
        raise HTTPException(422, "bad_request")
    c = company_of(db, user)
    c.name, c.tax_code, c.legal_type, c.industry = body.name.strip(), body.tax_code, body.legal_type, body.industry
    c.size_group = "household" if body.legal_type == "household" else body.size_group
    db.commit()
    return company_out(c)


@router.post("/simple/score")
def score(request: Request, user: User = Depends(business_user), db: Session = Depends(get_db)):
    """Chấm điểm miễn phí: chạy thẳng dây chuyền kiểm tra chuyên sâu, không tạo đơn thanh toán."""
    _enabled()
    c = company_of(db, user)
    a = _latest(db, c)
    if (a.progress or {}).get("kind") and not (a.progress or {}).get("failed"):
        raise HTTPException(409, "already_running")
    n = db.scalar(select(func.count()).select_from(Document).where(Document.assessment_id == a.id, Document.superseded.is_(False)))
    if not n:
        raise HTTPException(409, "no_documents")
    if not c.name.strip():
        raise HTTPException(409, "company_name_required")
    a.status = "deep_running"
    a.progress = {"kind": "deep", "step": 0, "total": 6, "label": L("Đang chờ xử lý", "Queued")}
    enqueue(db, "deep_check", assessment_id=a.id)
    audit(db, request, user, "simple_score", str(a.id))
    db.commit()
    return assessment_brief(a)


@router.post("/simple/reset")
def reset(user: User = Depends(business_user), db: Session = Depends(get_db)):
    """Bắt đầu hồ sơ mới (trống). Hồ sơ cũ vẫn nằm trong cơ sở dữ liệu nhưng không hiện nữa."""
    _enabled()
    c = company_of(db, user)
    a = _new_assessment(db, c)
    db.commit()
    return _state(c, a)


# Kịch bản dữ liệu mẫu: (tên, mô tả, [(thư mục, tệp bỏ ra)]). Tài liệu do app.samples sinh cho "Công ty TNHH Ví Dụ".
SCENARIOS = {
    "missing": (L("Hồ sơ còn thiếu", "Dossier with gaps"),
                L("18 tài liệu: giấy phép môi trường đã hết hạn, chưa có biên bản PCCC, kiểm kê khí nhà kính là bản quét. Khoảng 72 điểm, chưa đủ điều kiện.",
                  "18 documents: expired environmental permit, no fire safety report, scanned GHG inventory. About 72 points, not yet eligible."),
                [("ho-so-mau", set())]),
    "supplemented": (L("Hồ sơ đã bổ sung", "Supplemented dossier"),
                     L("Thay giấy phép môi trường còn hạn, thêm biên bản PCCC và bộ quy tắc ứng xử: đạt mọi tiêu chí bắt buộc nhưng còn thiếu tiêu chí tự nguyện. Khoảng 87 điểm.",
                       "Renewed permit, fire safety report and code of conduct added: all mandatory criteria met, voluntary still short. About 87 points."),
                     [("ho-so-mau", {"giay-phep-moi-truong.pdf"}), ("bo-sung", set())]),
    "eligible": (L("Hồ sơ đủ điều kiện", "Eligible dossier"),
                 L("Bản đã bổ sung, thêm 6 tài liệu tự nguyện (điện mặt trời, bình đẳng giới, chống tham nhũng, dữ liệu cá nhân, phụ trách ESG, kiểm kê khí nhà kính bản rõ). 100 điểm, đủ điều kiện.",
                   "The supplemented set plus 6 voluntary documents (solar, gender equality, anti-corruption, data protection, ESG lead, clear GHG inventory). 100 points, eligible."),
                 [("ho-so-mau", {"giay-phep-moi-truong.pdf", "bao-cao-kiem-ke-khi-nha-kinh-ban-quet.pdf"}), ("bo-sung", set()), ("day-du", set())]),
}


def _sample_dir():
    src = settings.data_dir / "demo-samples"
    with _sample_lock:  # nhiều người bấm cùng lúc lần đầu thì chỉ sinh bộ mẫu một lần
        if not all((src / f).exists() for f in ("ho-so-mau", "bo-sung", "day-du")):
            samples.generate(src)
    return src


def _scenario_files(name: str) -> list:
    if name not in SCENARIOS:
        raise HTTPException(422, "bad_scenario")
    src = _sample_dir()
    return [p for folder, skip in SCENARIOS[name][2] for p in sorted((src / folder).glob("*.pdf")) if p.name not in skip]


@router.get("/simple/samples")
def list_samples():
    _enabled()
    return [{"id": k, "title": t, "description": d} for k, (t, d, _) in SCENARIOS.items()]


@router.get("/simple/samples/{name}.zip")
def sample_zip(name: str):
    """Tải bộ tài liệu mẫu về máy, để thử tự tải lên."""
    _enabled()
    import io
    import zipfile

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for p in _scenario_files(name):
            z.write(p, p.name)
    return Response(buf.getvalue(), media_type="application/zip",
                    headers={"Content-Disposition": f'attachment; filename="ho-so-mau-{name}.zip"'})


class SampleIn(BaseModel):
    scenario: str = "missing"
    score: bool = True  # nạp xong thì chấm luôn


@router.post("/simple/sample")
def load_sample(request: Request, body: SampleIn | None = None, user: User = Depends(business_user), db: Session = Depends(get_db)):
    """Tự nhập dữ liệu mẫu: điền doanh nghiệp mẫu, nạp bộ tài liệu của kịch bản vào một hồ sơ mới, rồi (mặc định) chấm điểm luôn."""
    _enabled()
    body = body or SampleIn()
    files = _scenario_files(body.scenario)
    c = company_of(db, user)
    for k in ("name", "tax_code", "legal_type", "industry", "employees", "revenue", "capital"):
        setattr(c, k, samples.COMPANY[k])
    c.size_group = scoring.suggest_size(c.legal_type, c.industry, c.employees, c.revenue, c.capital)
    a = _new_assessment(db, c)
    a.period = f"Mẫu: {SCENARIOS[body.scenario][0]['vi']}"
    dest = settings.data_dir / "files" / str(a.id)
    dest.mkdir(parents=True, exist_ok=True)
    for p in files:
        digest = sha256_file(p)
        target = dest / f"{digest[:20]}.pdf"
        shutil.copyfile(p, target)
        db.add(Document(assessment_id=a.id, filename=p.name, ext=".pdf", size=p.stat().st_size, sha256=digest,
                        path=str(target.relative_to(settings.data_dir))))
    if body.score:
        a.status = "deep_running"
        a.progress = {"kind": "deep", "step": 0, "total": 6, "label": L("Đang chờ xử lý", "Queued")}
        enqueue(db, "deep_check", assessment_id=a.id)
    audit(db, request, user, "simple_sample", str(a.id), scenario=body.scenario, score=body.score)
    db.commit()
    return _state(c, a)


@router.get("/legal")
def legal(db: Session = Depends(get_db)):
    """Thư viện văn bản pháp lý đã tổng hợp và bộ tiêu chí kèm căn cứ. Công khai, không cần phiên."""
    docs = db.scalars(select(KDoc).where(KDoc.status == "active", KDoc.grp != "platform").order_by(KDoc.grp, KDoc.id))
    try:
        v = current_version(db)
        criteria = [{"code": c.code, "grp": c.grp, "kind": c.kind, "title": c.title, "evidence": c.evidence, "legal_basis": c.legal_basis}
                    for c in v.criteria]
        version = v.label
    except HTTPException:
        criteria, version = [], ""
    return {
        "docs": [{"id": d.id, "title": d.title, "issuer": d.issuer, "grp": d.grp, "lang": d.lang, "url": d.url,
                  "effective": d.effective.isoformat() if d.effective else None,
                  "chunks": [{"ref": ch.ref, "text": ch.text} for ch in d.chunks]} for d in docs],
        "criteria": criteria,
        "version": version,
    }
