"""Green Logistics Platform — API (bản demo M1). REST dưới /api/v1 (mục 6.3, 6.4).

Phạm vi: nhập dữ liệu → đối soát → DQI → tính phát thải trên snapshot → báo cáo có phiên bản → kịch bản và Readiness Pack,
cùng trợ lý tài liệu và tra cứu pháp lý. Chưa có: đăng nhập/MFA, thanh toán PayOS, kết nối GPS vendor, chia sẻ cho ngân hàng."""
import hashlib
import hmac
import io
import secrets
import time
import zipfile
from contextlib import asynccontextmanager
from decimal import Decimal
from pathlib import Path

from fastapi import Depends, FastAPI, File, Form, Request, Response, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session
from starlette.exceptions import HTTPException as StarletteHTTPException

from . import emissions, ingestion, knowledge, quality, reporting, samples, scenario
from .config import settings
from .core import (ROLES, ApiError, actor_of, audit, current_org, current_session, new_session, owned, require, session_of, start_guest,
                   verify_audit_chain)
from .db import Base, SessionLocal, engine, get_db, migrate
from .dqi import DQI_METHODS, LABELS
from .models import (AuditEvent, CalculationRun, EmissionFactor, EnergyTx, GpsPoint, GuestSession, ImportJob, Organization, QualityException,
                     Report, Shipment, Subcontract, TripLeg, Vehicle)
from .seed import seed

V1 = "/api/v1"


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(engine)
    migrate()
    with SessionLocal() as db:
        seed(db)
    yield


app = FastAPI(title="LogisTrust API", version="0.1.0-m1", lifespan=lifespan)


@app.middleware("http")
async def request_id(request: Request, call_next):
    rid = request.headers.get("x-request-id") or secrets.token_hex(8)
    request.state.rid = rid
    resp = await call_next(request)
    resp.headers["X-Request-ID"] = rid
    return resp


@app.exception_handler(StarletteHTTPException)
async def http_error(request: Request, exc: StarletteHTTPException):
    d = exc.detail if isinstance(exc.detail, dict) else {"code": "http_error", "message": str(exc.detail), "details": None}
    return JSONResponse({**d, "request_id": getattr(request.state, "rid", "")}, status_code=exc.status_code)


@app.exception_handler(RequestValidationError)
async def validation_error(request: Request, exc: RequestValidationError):
    return JSONResponse({"code": "validation_error", "message": "Dữ liệu gửi lên chưa hợp lệ.", "details": exc.errors(),
                         "request_id": getattr(request.state, "rid", "")}, status_code=422)


def get(path: str):
    return app.get(V1 + path)


def post(path: str):
    return app.post(V1 + path)


# ---------- Phiên, tổ chức, danh mục ----------

def org_out(o: Organization) -> dict:
    return {"id": o.id, "legal_name": o.legal_name, "tax_id": o.tax_id, "transport_type": o.transport_type, "status": o.status}


@get("/health")
def health():
    return {"status": "ok", "version": app.version}


def me_out(s: GuestSession) -> dict:
    return {"role": s.role, "role_label": ROLES[s.role], "actor": actor_of(s), "tester": s.tester}


@post("/session")
def session(request: Request, response: Response, db: Session = Depends(get_db)):
    """Không đăng nhập: trình duyệt chưa có phiên thì nhận một tổ chức (tenant) mới, vai trò Owner."""
    s = session_of(request, db)
    if s:
        return {**org_out(db.get(Organization, s.org_id)), "me": me_out(s)}
    org = start_guest(db, response)
    audit(db, org.id, "session_start")
    db.commit()
    s = session_of_org(db, org.id)
    return {**org_out(org), "me": me_out(s)}


def session_of_org(db: Session, org_id: int) -> GuestSession:
    return db.scalar(select(GuestSession).where(GuestSession.org_id == org_id).order_by(GuestSession.id.desc()).limit(1))


@post("/session/reset")
def session_reset(response: Response, db: Session = Depends(get_db)):
    """Bắt đầu không gian làm việc mới, trống. Dữ liệu cũ vẫn giữ trong hệ thống nhưng trình duyệt này không còn thấy."""
    org = start_guest(db, response)
    audit(db, org.id, "session_reset")
    db.commit()
    return org_out(org)


# ---------- Đăng nhập nhanh cho tester ----------

_FAILS: dict[str, list[float]] = {}
FAIL_LIMIT, FAIL_WINDOW = 5, 15 * 60


class ReasonIn(BaseModel):
    reason: str = Field(min_length=5, max_length=500)


class TesterIn(BaseModel):
    role: str = Field(pattern="^(OWNER|ANALYST|VIEWER|ADMIN)$")
    code: str = Field("", max_length=200)


@get("/auth/me")
def auth_me(s: GuestSession = Depends(current_session)):
    return {**me_out(s), "tester_login": settings.tester_login, "admin_enabled": bool(settings.tester_admin_code_sha256),
            "roles": [{"role": k, "label": v} for k, v in ROLES.items()]}


@post("/auth/tester")
def tester_login(body: TesterIn, request: Request, response: Response, db: Session = Depends(get_db)):
    """Đăng nhập nhanh cho tester: giữ nguyên tổ chức đang xem, cấp phiên mới với vai trò đã chọn (mỗi lần là một người dùng mới,
    để thử được maker-checker). Vai trò Admin cần mã; máy chủ chỉ giữ SHA-256 của mã và so sánh thời gian hằng định."""
    if not settings.tester_login:
        raise ApiError(404, "not_found", "Đăng nhập tester đã tắt.")
    cur = session_of(request, db)
    org_id = cur.org_id if cur else start_guest(db, response).id
    if body.role == "ADMIN":
        ip = request.client.host if request.client else "?"
        t = time.time()
        fails = [x for x in _FAILS.get(ip, []) if t - x < FAIL_WINDOW]
        if len(fails) >= FAIL_LIMIT:
            raise ApiError(429, "too_many_attempts", "Nhập sai quá 5 lần. Thử lại sau 15 phút.")
        if not settings.tester_admin_code_sha256:
            raise ApiError(403, "admin_disabled", "Máy chủ chưa cấu hình mã Admin (TESTER_ADMIN_CODE_SHA256).")
        given = hashlib.sha256(body.code.strip().encode()).hexdigest()
        if not hmac.compare_digest(given, settings.tester_admin_code_sha256):
            _FAILS[ip] = fails + [t]
            audit(db, org_id, "tester_login_failed", "role:ADMIN", actor="khách")
            db.commit()
            raise ApiError(403, "bad_code", f"Mã Admin không đúng. Còn {FAIL_LIMIT - len(fails) - 1} lần thử.")
        _FAILS.pop(ip, None)
    s = new_session(db, response, org_id, body.role, tester=True)
    audit(db, org_id, "tester_login", f"role:{body.role}")
    db.commit()
    return {**org_out(db.get(Organization, org_id)), "me": me_out(s)}


@post("/auth/logout")
def tester_logout(request: Request, response: Response, db: Session = Depends(get_db)):
    """Thoát vai trò tester: về lại khách (Owner) của cùng tổ chức."""
    cur = session_of(request, db)
    if not cur:
        raise ApiError(401, "no_session", "Phiên làm việc đã hết.")
    audit(db, cur.org_id, "tester_logout", f"role:{cur.role}")
    s = new_session(db, response, cur.org_id, "OWNER", tester=False)
    db.commit()
    return {**org_out(db.get(Organization, cur.org_id)), "me": me_out(s)}


class OrgIn(BaseModel):
    legal_name: str = Field("", max_length=255)
    tax_id: str = Field("", pattern=r"^(\d{10}(-\d{3})?)?$")
    transport_type: str = Field("Vận tải hàng hóa đường bộ nội địa", max_length=60)


@app.put(V1 + "/org", dependencies=[Depends(require("OWNER", "ADMIN"))])
def save_org(body: OrgIn, org: Organization = Depends(current_org), db: Session = Depends(get_db)):
    org.legal_name, org.tax_id, org.transport_type = body.legal_name.strip(), body.tax_id, body.transport_type
    audit(db, org.id, "org_update")
    db.commit()
    return org_out(org)


@get("/org")
def get_org(org: Organization = Depends(current_org)):
    return org_out(org)


@get("/meta")
def meta():
    return {
        "vehicle_types": ingestion.VEHICLE_TYPES, "fuel_types": ingestion.FUEL_TYPES,
        "templates": {k: {"title": t["title"], "required": t["required"], "optional": t["optional"], "notes": t["notes"]} for k, t in ingestion.TEMPLATES.items()},
        "bands": [{"vehicle_type": vt, "energy": en, "low": lo, "high": hi} for (vt, en), (lo, hi) in quality.BANDS.items()],
        "bands_version": quality.BANDS_VERSION, "dqi": {**DQI_METHODS["dqi_v1"], "version": "dqi_v1", "labels": LABELS},
        "method_version": emissions.METHOD_VERSION, "boundary": reporting.BOUNDARY, "disclaimer": reporting.DISCLAIMER,
    }


# ---------- Đội xe ----------

def vehicle_out(v: Vehicle) -> dict:
    return {"id": v.id, "plate": v.plate, "vehicle_type": v.vehicle_type, "payload_t": v.payload_t, "fuel_type": v.fuel_type, "year": v.year,
            "ownership": v.ownership, "rate_per_100km": v.rate_per_100km, "status": v.status, "history": v.history}


@get("/vehicles")
def vehicles(org: Organization = Depends(current_org), db: Session = Depends(get_db)):
    return [vehicle_out(v) for v in db.scalars(select(Vehicle).where(Vehicle.org_id == org.id).order_by(Vehicle.plate))]


class VehicleIn(BaseModel):
    plate: str
    vehicle_type: str
    payload_t: str
    fuel_type: str
    year: str = ""
    ownership: str = "OWNED"
    rate_per_100km: str = ""


@post("/vehicles")
def add_vehicle(body: VehicleIn, org: Organization = Depends(current_org), db: Session = Depends(get_db)):
    ctx = {"vehicles": ingestion._vehicle_map(db, org), "seen": set()}
    try:
        v = ingestion._row_vehicles(db, org, body.model_dump(), ctx)
    except ingestion.RowError as e:
        raise ApiError(409 if e.code == "duplicate_plate" else 422, e.code, e.message, {"field": e.field})
    v.raw_hash = "manual"
    db.add(v)
    db.flush()
    audit(db, org.id, "vehicle_create", f"vehicle:{v.id}", plate=v.plate)
    db.commit()
    return vehicle_out(v)


class VehiclePatch(BaseModel):
    rate_per_100km: str | None = None
    status: str | None = Field(None, pattern="^(ACTIVE|INACTIVE|SOLD|LEASE_ENDED)$")
    reason: str = Field(min_length=5)


@app.patch(V1 + "/vehicles/{vid}")
def patch_vehicle(vid: int, body: VehiclePatch, org: Organization = Depends(current_org), db: Session = Depends(get_db)):
    v = owned(db, Vehicle, vid, org)
    change = {}
    if body.rate_per_100km is not None:
        rate = ingestion.parse_dec(body.rate_per_100km, "rate_per_100km") if body.rate_per_100km.strip() else None
        change["rate_per_100km"] = [v.rate_per_100km, str(rate) if rate else None]
        v.rate_per_100km = str(rate) if rate else None
    if body.status:
        change["status"] = [v.status, body.status]
        v.status = body.status
    v.history = list(v.history or []) + [{"at": reporting.now().isoformat(), "change": change, "reason": body.reason}]
    audit(db, org.id, "vehicle_update", f"vehicle:{v.id}", body.reason, **change)
    db.commit()
    return vehicle_out(v)


# ---------- Data Import Center ----------

def job_out(j: ImportJob) -> dict:
    return {"id": j.id, "template": j.template, "filename": j.filename, "file_hash": j.file_hash, "status": j.status, "counts": j.counts,
            "errors": j.errors[:200], "error_count": len(j.errors), "events": j.events, "created_at": j.created_at.isoformat()}


@app.get(V1 + "/templates/{name}.csv")
def template_file(name: str):
    if name not in ingestion.TEMPLATES:
        raise ApiError(404, "not_found", "Không có template này.")
    return Response(ingestion.template_csv(name).encode("utf-8-sig"), media_type="text/csv",
                    headers={"Content-Disposition": f'attachment; filename="{name}.csv"'})


@post("/imports")
async def create_import(template: str = Form(...), file: UploadFile = File(...), org: Organization = Depends(current_org), db: Session = Depends(get_db)):
    content = await file.read(settings.max_upload_mb * 1024 * 1024 + 1)
    job, existed = ingestion.run_import(db, org, template, file.filename or "tep.csv", content)
    return {**job_out(job), "reused": existed}


@get("/imports")
def list_imports(org: Organization = Depends(current_org), db: Session = Depends(get_db)):
    return [job_out(j) for j in db.scalars(select(ImportJob).where(ImportJob.org_id == org.id).order_by(ImportJob.id.desc()))]


@post("/imports/{jid}/revert")
def revert_import(jid: int, body: ReasonIn, org: Organization = Depends(current_org), db: Session = Depends(get_db)):
    """Hoàn tác một lần nhập: xóa các bản ghi do lần nhập đó tạo; raw và job giữ lại để truy vết. Báo cáo cũ không đổi vì đã
    đóng băng snapshot; kỳ bị ảnh hưởng cần tính lại."""
    j = owned(db, ImportJob, jid, org)
    return {**job_out(ingestion.revert_import(db, org, j, body.reason))}


@app.get(V1 + "/imports/{jid}/errors.csv")
def import_errors(jid: int, org: Organization = Depends(current_org), db: Session = Depends(get_db)):
    j = owned(db, ImportJob, jid, org)
    return Response(ingestion.errors_csv(j).encode("utf-8-sig"), media_type="text/csv",
                    headers={"Content-Disposition": f'attachment; filename="loi-import-{jid}.csv"'})


@get("/samples.zip")
def samples_zip():
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for name, b in samples.files().items():
            z.writestr(f"{name}.csv", b)
    return Response(buf.getvalue(), media_type="application/zip", headers={"Content-Disposition": 'attachment; filename="logistrust-du-lieu-mau.zip"'})


class SampleIn(BaseModel):
    full: bool = False  # True: nạp xong tự xử lý ngoại lệ bằng lý do mẫu, tính và tạo báo cáo


@post("/samples/load")
def load_samples(body: SampleIn, org: Organization = Depends(current_org), db: Session = Depends(get_db)):
    if not org.legal_name:
        org.legal_name, org.tax_id = samples.ORG["legal_name"], samples.ORG["tax_id"]
    files = samples.files()
    jobs = []
    for name in samples.ORDER:
        job, _ = ingestion.run_import(db, org, name, f"{name}.csv", files[name])
        jobs.append(job_out(job))
    period = samples.sample_period()
    out = {"period": period, "imports": jobs}
    if body.full:
        for p in samples.months():  # cũ → mới, để kỳ gần nhất là run và báo cáo mới nhất
            if db.scalar(select(Report.id).where(Report.org_id == org.id, Report.period == p).limit(1)):
                continue  # kỳ đã có báo cáo: không tạo thêm phiên bản khi bấm lại
            a = quality.analyze(db, org, p)
            for e in a["exceptions"]:
                if e.status == "OPEN" and e.actions:
                    quality.resolve(db, e, e.actions[0], "Xử lý tự động khi nạp dữ liệu mẫu (demo) — với dữ liệu thật, người phụ trách phải xem từng ngoại lệ.")
            quality.analyze(db, org, p)  # chạy lại để áp dụng cách xử lý (ước tính, leg rỗng)
            run = reporting.create_run(db, org, p)
            rep = reporting.create_report(db, org, run, "Báo cáo từ dữ liệu mẫu")
            out |= {"run_id": run.id, "report_id": rep.id}
    db.commit()
    return out


# ---------- Kỳ, vận hành, chất lượng ----------

@get("/periods")
def list_periods(org: Organization = Depends(current_org), db: Session = Depends(get_db)):
    out = []
    for p in quality.periods(db, org):
        a = quality.analyze(db, org, p)
        out.append({"period": p, "state": a["state"], "blockers": len(a["blockers"]), "open": sum(e.status == "OPEN" for e in a["exceptions"]),
                    "vehicles": len(a["activities"]), "legs": len(a["legs"])})
    return out


@get("/periods/{period}/operations")
def operations(period: str, org: Organization = Depends(current_org), db: Session = Depends(get_db)):
    a = quality.analyze(db, org, period, sync=False)
    vehicles = a["vehicles"]
    trips = {}
    ships_by_trip: dict[str, list] = {}
    for s in a["shipments"]:
        ships_by_trip.setdefault(s.trip_ref, []).append(s)
    for l in a["legs"]:
        trips.setdefault(l.trip_ref, []).append(l)
    trip_rows = []
    for ref, legs in trips.items():
        legs_d = [{"leg_no": l.leg_no, "km": l.distance_km, "is_empty": l.is_empty or (ref, l.leg_no) in a["marked_empty"]} for l in legs]
        ships = ships_by_trip.get(ref, [])
        per_leg, per_ship = emissions.trip_legs_tkm(legs_d, [{"waybill": s.waybill_ref, "mass_t": s.cargo_mass_t, "drop_leg": s.drop_leg} for s in ships])
        trip_rows.append({
            "trip_ref": ref, "plate": vehicles[legs[0].vehicle_id].plate, "start": (legs[0].start_time + ingestion.VN_OFFSET).isoformat(),
            "legs": [{"leg_no": l.leg_no, "km": l.distance_km, "source": l.distance_source, "is_empty": d["is_empty"],
                      "mass_t": emissions.num(per_leg[l.leg_no][0]), "tkm": emissions.num(per_leg[l.leg_no][1])} for l, d in zip(legs, legs_d)],
            "shipments": [{"waybill": s.waybill_ref, "customer": s.customer, "mass_t": s.cargo_mass_t, "original": f"{s.mass_original} {s.unit_original}",
                           "drop_leg": s.drop_leg, "tkm": emissions.num(per_ship[s.waybill_ref]), "cargo_type": s.cargo_type} for s in ships],
            "tkm": emissions.num(sum((v[1] for v in per_leg.values()), Decimal(0))),
        })
    ledger = [{"plate": vehicles[e.vehicle_id].plate if e.vehicle_id else None, "depot": e.depot_ref, "energy": e.energy, "kind": e.kind,
               "date": e.tx_date.isoformat(), "quantity": e.quantity, "unit": e.unit, "reference": e.reference} for e in sorted(a["energy"], key=lambda x: (x.tx_date, x.id))]
    subs = [{"carrier_id": x.carrier_id, "carrier_name": x.carrier_name, "trip_ref": x.trip_ref, "km": x.km, "mass_t": x.cargo_mass_t,
             "tkm": emissions.num(Decimal(x.km) * Decimal(x.cargo_mass_t)), "intensity": x.intensity_g_tkm, "data_source": x.data_source} for x in a["subcontracts"]]
    gps = [{"plate": vehicles[vid].plate, "gps_km": emissions.num(g["km"]), "points": g["points"], "suspect": g["suspect"],
            "declared_km": emissions.num(sum((Decimal(l.distance_km) for l in a["legs"] if l.vehicle_id == vid), Decimal(0)))} for vid, g in a["gps"].items()]
    return {"period": period, "trips": trip_rows, "activities": a["activities"], "ledger": ledger, "subcontracts": subs, "gps": gps}


@get("/periods/{period}/quality")
def quality_view(period: str, org: Organization = Depends(current_org), db: Session = Depends(get_db)):
    a = quality.analyze(db, org, period)
    preview = None
    try:  # DQI xem trước trên dữ liệu hiện có (chính thức thì tính trong run)
        snap = reporting.build_snapshot(db, org, period, a)
        if snap["activities"]:
            res, dq = reporting.compute_run(snap)
            preview = {"dqi": dq, "total": res["total"]}
    except emissions.EngineError:
        pass
    order = {"HIGH": 0, "MEDIUM": 1, "INFO": 2}
    return {"period": period, "state": a["state"], "blockers": len(a["blockers"]), "activities": a["activities"], "preview": preview,
            "exceptions": [quality.exception_out(e) for e in sorted(a["exceptions"], key=lambda e: (e.status != "OPEN", order[e.severity], e.id))]}


class ResolveIn(BaseModel):
    action: str
    reason: str


@post("/quality/exceptions/{eid}/resolve")
def resolve_exception(eid: int, body: ResolveIn, org: Organization = Depends(current_org), db: Session = Depends(get_db)):
    e = owned(db, QualityException, eid, org)
    quality.resolve(db, e, body.action, body.reason)
    return quality.exception_out(e)


# ---------- Tính toán, báo cáo ----------

class RunIn(BaseModel):
    period: str = Field(pattern=r"^\d{4}-\d{2}$")


@post("/calculation-runs")
def create_run(body: RunIn, org: Organization = Depends(current_org), db: Session = Depends(get_db)):
    return reporting.run_out(reporting.create_run(db, org, body.period))


@get("/calculation-runs")
def list_runs(period: str | None = None, org: Organization = Depends(current_org), db: Session = Depends(get_db)):
    q = select(CalculationRun).where(CalculationRun.org_id == org.id)
    if period:
        q = q.where(CalculationRun.period == period)
    return [reporting.run_out(r) for r in db.scalars(q.order_by(CalculationRun.id.desc()))]


@get("/calculation-runs/{rid}")
def get_run(rid: int, org: Organization = Depends(current_org), db: Session = Depends(get_db)):
    r = owned(db, CalculationRun, rid, org)
    return {**reporting.run_out(r, full=True), "reproducible": reporting.rerun_matches(r) if r.results else None}


@post("/calculation-runs/{rid}/review")
def review_run(rid: int, org: Organization = Depends(current_org), db: Session = Depends(get_db)):
    r = owned(db, CalculationRun, rid, org)
    reporting.transition(r, "calculation_run", "REVIEWED")
    audit(db, org.id, "run_review", f"run:{r.id}")
    db.commit()
    return reporting.run_out(r)


class ReportIn(BaseModel):
    run_id: int
    note: str = Field("", max_length=500)


@post("/reports")
def create_report(body: ReportIn, org: Organization = Depends(current_org), db: Session = Depends(get_db)):
    run = owned(db, CalculationRun, body.run_id, org)
    return reporting.report_out(reporting.create_report(db, org, run, body.note), run)


@get("/reports")
def list_reports(period: str | None = None, org: Organization = Depends(current_org), db: Session = Depends(get_db)):
    q = select(Report).where(Report.org_id == org.id)
    if period:
        q = q.where(Report.period == period)
    return [reporting.report_out(r, db.get(CalculationRun, r.run_id)) for r in db.scalars(q.order_by(Report.period.desc(), Report.version.desc()))]


@post("/reports/{rid}/submit")
def submit_report(rid: int, org: Organization = Depends(current_org), db: Session = Depends(get_db)):
    rep = owned(db, Report, rid, org)
    reporting.transition(rep, "report", "REVIEW")
    audit(db, org.id, "report_submit", f"report:{rep.id}")
    db.commit()
    return reporting.report_out(rep)


@app.post(V1 + "/reports/{rid}/publish", dependencies=[Depends(require("OWNER"))])
def publish_report(rid: int, org: Organization = Depends(current_org), db: Session = Depends(get_db)):
    rep = owned(db, Report, rid, org)
    reporting.publish(db, rep, db.get(CalculationRun, rep.run_id))
    return reporting.report_out(rep)


@app.get(V1 + "/reports/{rid}/export")
def export_report(rid: int, format: str = "pdf", org: Organization = Depends(current_org), db: Session = Depends(get_db)):
    rep = owned(db, Report, rid, org)
    run = db.get(CalculationRun, rep.run_id)
    if format == "csv":
        data, media, ext = reporting.report_csv(org, rep, run), "text/csv", "csv"
    elif format == "html":
        data, media, ext = reporting.report_html(org, rep, run).encode(), "text/html; charset=utf-8", "html"
    else:
        data, media, ext = reporting.report_pdf(org, rep, run), "application/pdf", "pdf"
    audit(db, org.id, "report_export", f"report:{rep.id}", format=ext)
    db.commit()
    return Response(data, media_type=media, headers={"Content-Disposition": f'attachment; filename="logistrust-bao-cao-{rep.period}-v{rep.version}.{ext}"',
                                                     "X-Content-SHA256": reporting.sha256(data)})


@app.get(V1 + "/reports/{rid}/readiness-pack.zip")
def readiness(rid: int, org: Organization = Depends(current_org), db: Session = Depends(get_db)):
    rep = owned(db, Report, rid, org)
    data = reporting.readiness_pack(db, org, rep, db.get(CalculationRun, rep.run_id))
    return Response(data, media_type="application/zip", headers={"Content-Disposition": f'attachment; filename="logistrust-readiness-pack-{rep.period}-v{rep.version}.zip"',
                                                                 "X-Content-SHA256": reporting.sha256(data)})


@get("/dashboard")
def dashboard(org: Organization = Depends(current_org), db: Session = Depends(get_db)):
    runs = reporting.latest_runs(db, org)
    latest = runs[-1] if runs else None
    rep = db.scalar(select(Report).where(Report.org_id == org.id, Report.run_id == latest.id).order_by(Report.version.desc())) if latest else None
    return {
        "org": org_out(org),
        "counts": {"vehicles": len(list(db.scalars(select(Vehicle.id).where(Vehicle.org_id == org.id)))),
                   "imports": len(list(db.scalars(select(ImportJob.id).where(ImportJob.org_id == org.id)))),
                   "legs": len(list(db.scalars(select(TripLeg.id).where(TripLeg.org_id == org.id)))),
                   "shipments": len(list(db.scalars(select(Shipment.id).where(Shipment.org_id == org.id)))),
                   "energy": len(list(db.scalars(select(EnergyTx.id).where(EnergyTx.org_id == org.id))))},
        "trend": [{"period": r.period, "run_id": r.id, **(r.results or {}).get("total", {}), "dqi": (r.dqi or {}).get("dqi")} for r in runs],
        "latest": {**reporting.run_out(latest, full=True), "improvement_plan": reporting.improvement_plan(latest)} if latest else None,
        "report": reporting.report_out(rep) if rep else None,
    }


# ---------- Kịch bản ----------

@get("/scenario/defaults")
def scenario_defaults(org: Organization = Depends(current_org), db: Session = Depends(get_db)):
    """Gợi ý input lấy từ dữ liệu đã tính (để người dùng sửa); hệ số lấy từ registry đang dùng."""
    runs = reporting.latest_runs(db, org)
    out = {"vehicles": "", "km_per_year": "", "diesel_l_per_100km": "", "ev_kwh_per_100km": "", "diesel_ef": "", "grid_ef": "",
           "capex_per_vehicle_vnd": "", "uncertainty_pct": "10", "basis": []}
    if org.scenario_input:
        return {**out, **org.scenario_input, "basis": ["Input đã lưu lần trước"]}
    if runs:
        r = runs[-1]
        diesel = [a for a in r.snapshot["activities"] if a["energy"] == "DIESEL" and a["tier"] in ("A", "B") and a["rate"] and a["plausible"]]
        ev = [a for a in r.snapshot["activities"] if a["energy"] == "ELECTRICITY" and a["rate"]]
        if diesel:
            km = sum(Decimal(a["km"]) for a in diesel)
            out["diesel_l_per_100km"] = emissions.num(sum(Decimal(a["quantity"]) for a in diesel) * 100 / km, 1)
            out["km_per_year"] = emissions.num(km / len(diesel) * 12, 0)
            out["vehicles"] = str(len(diesel))
            out["basis"].append(f"Diesel: trung bình {len(diesel)} xe Tier A/B hợp lý của kỳ {r.period}; km/năm = km tháng × 12")
        if ev:
            out["ev_kwh_per_100km"] = emissions.num(sum(Decimal(a["quantity"]) for a in ev) * 100 / sum(Decimal(a["km"]) for a in ev), 1)
            out["basis"].append("Xe điện: suất tiêu hao đo được của xe điện trong đội")
        for en, key in (("DIESEL", "diesel_ef"), ("ELECTRICITY", "grid_ef")):
            f = r.snapshot["factors"].get(en)
            if f:
                out[key] = f["value"]
                out["basis"].append(f"{key}: {f['code']} v{f['version']}" + (" (TEST)" if f["is_test"] else ""))
    return out


class ScenarioIn(BaseModel):
    vehicles: str = ""
    km_per_year: str = ""
    diesel_l_per_100km: str = ""
    ev_kwh_per_100km: str = ""
    diesel_ef: str = ""
    grid_ef: str = ""
    capex_per_vehicle_vnd: str = ""
    uncertainty_pct: str = "10"


@post("/scenario")
def run_scenario(body: ScenarioIn, org: Organization = Depends(current_org), db: Session = Depends(get_db)):
    inp = body.model_dump()
    try:
        res = scenario.simulate(inp)
    except (emissions.EngineError, ArithmeticError, ValueError) as e:
        raise ApiError(422, getattr(e, "code", "bad_inputs"), str(e) if isinstance(e, emissions.EngineError) else "Input phải là số.")
    org.scenario_input = inp
    audit(db, org.id, "scenario_run")
    db.commit()
    return res


# ---------- Phương pháp, pháp lý, trợ lý, audit ----------

def factor_out(f: EmissionFactor) -> dict:
    return {"id": f.id, "code": f.code, "version": f.version, "energy": f.energy, "value": f.value, "unit": f.unit, "boundary": f.boundary,
            "gas_coverage": f.gas_coverage, "geography": f.geography, "valid_from": f.valid_from.isoformat(),
            "valid_to": f.valid_to.isoformat() if f.valid_to else None, "source": f.source, "license": f.license, "is_test": f.is_test,
            "status": f.status, "created_by": f.created_by, "approved_by": f.approved_by}


@get("/factors")
def factors(db: Session = Depends(get_db)):
    return [factor_out(f) for f in db.scalars(select(EmissionFactor).order_by(EmissionFactor.energy, EmissionFactor.code, EmissionFactor.version))]


FACTOR_UNITS = {"DIESEL": "kgCO2e/L", "GASOLINE": "kgCO2e/L", "ELECTRICITY": "kgCO2e/kWh"}


class FactorIn(BaseModel):
    code: str = Field(min_length=3, max_length=40, pattern=r"^[A-Z0-9][A-Z0-9_.-]+$")
    energy: str = Field(pattern="^(DIESEL|GASOLINE|ELECTRICITY)$")
    value: str = Field(max_length=20)
    unit: str = Field(max_length=20)
    boundary: str = Field(pattern="^(WTW|TTW|WTT)$")
    gas_coverage: str = Field("CO2e (GWP AR5)", max_length=60)
    geography: str = Field("VN", max_length=20)
    valid_from: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    valid_to: str | None = Field(None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    source: str = Field(min_length=10, max_length=2000)
    license: str = Field("", max_length=500)


def _factor_checks(f: EmissionFactor) -> list[str]:
    """Điều kiện để duyệt (mục 3.1): đúng đơn vị theo năng lượng, boundary WTW như phương pháp, giá trị dương, có nguồn."""
    issues = []
    if f.unit != FACTOR_UNITS.get(f.energy):
        issues.append(f"Đơn vị phải là {FACTOR_UNITS.get(f.energy)} cho {f.energy} (đang là {f.unit}).")
    if f.boundary != "WTW":
        issues.append(f"Phương pháp {emissions.METHOD_VERSION} tính WTW; hệ số {f.boundary} sẽ thiếu hoặc cộng trùng phần WTT.")
    try:
        if Decimal(f.value) <= 0:
            issues.append("Giá trị phải lớn hơn 0.")
    except Exception:
        issues.append("Giá trị không phải số.")
    if len(f.source.strip()) < 10:
        issues.append("Cần ghi nguồn đầy đủ.")
    return issues


@app.post(V1 + "/factors")
def create_factor(body: FactorIn, s: GuestSession = Depends(require("ADMIN")), db: Session = Depends(get_db)):
    """Maker: tạo hệ số mới ở trạng thái DRAFT. Cùng mã thì tăng version, bản cũ giữ nguyên."""
    from datetime import date as _d

    try:
        val = Decimal(body.value.replace(",", "."))
    except Exception:
        raise ApiError(422, "not_a_number", "Giá trị hệ số không phải số.")
    vf, vt = _d.fromisoformat(body.valid_from), _d.fromisoformat(body.valid_to) if body.valid_to else None
    if vt and vt < vf:
        raise ApiError(422, "bad_validity", "Ngày hết hiệu lực phải sau ngày bắt đầu.")
    last = db.scalar(select(EmissionFactor.version).where(EmissionFactor.code == body.code).order_by(EmissionFactor.version.desc()).limit(1))
    f = EmissionFactor(code=body.code, version=(last or 0) + 1, energy=body.energy, value=str(val), unit=body.unit.strip(), boundary=body.boundary,
                       gas_coverage=body.gas_coverage, geography=body.geography, valid_from=vf, valid_to=vt, source=body.source.strip(),
                       license=body.license.strip(), is_test=False, status="DRAFT", created_by=actor_of(s))
    db.add(f)
    db.flush()
    audit(db, s.org_id, "factor_create", f"factor:{f.code} v{f.version}", value=f.value, unit=f.unit, boundary=f.boundary)
    db.commit()
    return {**factor_out(f), "issues": _factor_checks(f)}


@app.post(V1 + "/factors/{fid}/approve")
def approve_factor(fid: int, s: GuestSession = Depends(require("ADMIN")), db: Session = Depends(get_db)):
    """Checker: người duyệt phải khác người tạo; hệ số phải qua kiểm đơn vị/boundary. Duyệt xong thì kỳ còn hiệu lực dùng hệ số này."""
    f = db.get(EmissionFactor, fid)
    if not f:
        raise ApiError(404, "not_found", "Không có hệ số này.")
    if f.status != "DRAFT":
        raise ApiError(409, "invalid_transition", f"Chỉ duyệt được hệ số DRAFT (đang là {f.status}).")
    me = actor_of(s)
    if f.created_by == me:
        raise ApiError(409, "maker_checker", "Người tạo không được tự duyệt. Đăng nhập Admin bằng một phiên khác để duyệt.")
    issues = _factor_checks(f)
    if issues:
        raise ApiError(409, "factor_invalid", "Hệ số chưa duyệt được: " + " ".join(issues), issues)
    f.status, f.approved_by = "APPROVED", me
    audit(db, s.org_id, "factor_approve", f"factor:{f.code} v{f.version}", created_by=f.created_by)
    db.commit()
    return factor_out(f)


@app.post(V1 + "/factors/{fid}/retire")
def retire_factor(fid: int, body: ReasonIn, s: GuestSession = Depends(require("ADMIN")), db: Session = Depends(get_db)):
    """Ngừng dùng cho các run mới. Run và báo cáo cũ vẫn giữ hệ số trong snapshot."""
    f = db.get(EmissionFactor, fid)
    if not f:
        raise ApiError(404, "not_found", "Không có hệ số này.")
    if f.status == "RETIRED":
        raise ApiError(409, "invalid_transition", "Hệ số đã ngừng dùng.")
    f.status = "RETIRED"
    audit(db, s.org_id, "factor_retire", f"factor:{f.code} v{f.version}", body.reason)
    db.commit()
    return factor_out(f)


@get("/golden")
def golden():
    """Chạy trực tiếp 6 ví dụ chuẩn mục 3.2 trên bộ máy tính đang chạy, so với kết quả mong đợi."""
    D, E = Decimal, emissions
    fd = {"code": "TEST-DIESEL", "version": 1, "energy": "DIESEL", "value": "3.00", "unit": "kgCO2e/L", "boundary": "WTW", "is_test": True}
    fe = {**fd, "code": "TEST-ELECTRICITY", "energy": "ELECTRICITY", "value": "0.65", "unit": "kgCO2e/kWh"}

    def snap(q, legs, ships, en="DIESEL"):
        return {"period": "2026-01", "method_version": E.METHOD_VERSION, "factors": {"DIESEL": fd, "ELECTRICITY": fe},
                "vehicles": [{"key": "v", "plate": "X", "vehicle_type": "TRUCK_HEAVY", "fuel_type": en, "payload_t": "25"}],
                "activities": [{"vehicle_key": "v", "energy": en, "quantity": str(q), "unit": "L", "tier": "A"}],
                "legs": [{"trip_ref": "T", "leg_no": i + 1, "vehicle_key": "v", "km": km, "is_empty": empty} for i, (km, empty) in enumerate(legs)],
                "shipments": [{"waybill": f"W{i}", "trip_ref": "T", "mass_t": m, "drop_leg": dl} for i, (m, dl) in enumerate(ships)]}

    def tot(s):
        t = E.calculate(s)["total"]
        return f"tkm = {t['tkm']}; E = {t['kgco2e']} kgCO2e; I = {t['intensity'] or 'N/A'} gCO2e/tkm"

    alloc = E.allocate(D(900), {"a": D(6000), "b": D(5000), "c": D(4000)})
    cases = [
        ("Một chuyến diesel", "80 L; 20 t; 250 km", "tkm = 5000; E = 240 kgCO2e; I = 48 gCO2e/tkm", tot(snap(80, [("250", False)], [("20", None)]))),
        ("Ba shipment cùng leg", "Leg 900 kgCO2e; 6000 / 5000 / 4000 tkm", "360 / 300 / 240", " / ".join(E.num(alloc[k]) for k in "abc")),
        ("Có leg rỗng", "90 L; rỗng 80 km; có hàng 10 t × 200 km", "tkm = 2000; E = 270 kgCO2e; I = 135 gCO2e/tkm",
         tot(snap(90, [("200", False), ("80", True)], [("10", 1)]))),
        ("Xe điện", "240 kWh; 6000 tkm", "tkm = 6000; E = 156 kgCO2e; I = 26 gCO2e/tkm", tot(snap(240, [("300", False)], [("20", None)], "ELECTRICITY"))),
        ("Đối soát tồn bồn", "Tồn đầu 80 L; mua 500 L; tồn cuối 130 L; 20000 tkm", "tkm = 20000; E = 1350 kgCO2e; I = 67.5 gCO2e/tkm",
         tot(snap(E.stock_consumption(D(80), [D(500)], D(130)), [("1000", False)], [("20", None)]))),
        ("tkm = 0", "Chỉ có leg rỗng (30 L, 100 km)", "tkm = 0; E = 90 kgCO2e; I = N/A gCO2e/tkm", tot(snap(30, [("100", True)], []))),
    ]
    return [{"n": i + 1, "case": c, "input": inp, "expected": exp, "actual": act, "ok": exp == act} for i, (c, inp, exp, act) in enumerate(cases)]


@get("/legal")
def legal():
    return [{"group": g, "code": c, "title": t, "summary": s, "gate": gate, "unverified": u, "url": url} for g, c, t, s, gate, u, url in knowledge.LEGAL]


class AskIn(BaseModel):
    question: str = Field(min_length=2, max_length=500)


@post("/assistant/ask")
def ask(body: AskIn):
    return {**knowledge.ask(body.question), "ai_notice": "Bạn đang hỏi trợ lý AI. Câu trả lời là trích đoạn từ tài liệu LogisTrust, không phải tư vấn pháp lý."}


@get("/audit")
def audit_log(org: Organization = Depends(current_org), db: Session = Depends(get_db)):
    rows = db.scalars(select(AuditEvent).where(AuditEvent.org_id == org.id).order_by(AuditEvent.id.desc()).limit(200))
    return {"chain_ok": verify_audit_chain(db), "events": [{"id": e.id, "action": e.action, "target": e.target, "reason": e.reason, "ts": e.ts.isoformat(),
                                                          "hash": e.hash[:12]} for e in rows]}


# ---------- Giao diện tĩnh ----------

class WebFiles(StaticFiles):
    def lookup_path(self, path: str):
        if path.strip("/") and "." not in path.rsplit("/", 1)[-1]:
            full, st = super().lookup_path(path.rstrip("/") + ".html")
            if st is not None:
                return full, st
        return super().lookup_path(path)


if settings.static_dir and Path(settings.static_dir, "index.html").exists():
    app.mount("/", WebFiles(directory=settings.static_dir, html=True), name="web")
