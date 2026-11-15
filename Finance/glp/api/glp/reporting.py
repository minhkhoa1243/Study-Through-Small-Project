"""Calculation Run, báo cáo có phiên bản, xuất PDF/CSV, Improvement Plan, Readiness Pack (bước 7, 8, 11).

Run: đóng băng snapshot input (+ snapshot_hash) → engine thuần → kết quả (+ result_hash) → DQI. Chạy lại cùng snapshot
cho cùng hash. Report trỏ tới một run; bản PUBLISHED bất biến; đính chính = run mới + version mới, bản cũ SUPERSEDED.
Hệ số TEST tính được nhưng chặn phát hành (mục 3.1)."""
import csv
import io
import json
import zipfile

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from . import dqi as dqi_mod
from .core import ACTOR, ApiError, audit, canonical, sha256, transition
from .emissions import METHOD_VERSION, EngineError, calculate, dec, num
from .ingestion import VEHICLE_TYPES
from .models import CalculationRun, ImportJob, Organization, Report, Vehicle, now
from .quality import BANDS_VERSION, analyze, valid_factor

BOUNDARY = "ROAD_FREIGHT_WTW"
DISCLAIMER = ("Báo cáo do doanh nghiệp tự lập bằng công cụ LogisTrust theo phương pháp tham chiếu GLEC Framework v3.3 và ISO 14083:2023. "
              "Không do bên thứ ba kiểm định, không xác nhận tuân thủ pháp luật, không phải kết luận tín dụng hay phê duyệt vay. "
              "DQI là chỉ số nội bộ về chất lượng dữ liệu, không phải điểm GLEC, điểm ESG hay xếp hạng tín dụng.")
TEST_LABEL = "HỆ SỐ TEST / ILLUSTRATIVE ONLY — không dùng cho báo cáo phát hành"


# ---------- Calculation Run ----------

def build_snapshot(db: Session, org: Organization, period: str, a: dict) -> dict:
    factors = {}
    for en in sorted({x["energy"] for x in a["activities"]}):
        f = valid_factor(db, en, period)
        if f:
            factors[en] = {"code": f.code, "version": f.version, "energy": f.energy, "value": f.value, "unit": f.unit, "boundary": f.boundary,
                           "is_test": f.is_test, "source": f.source}
    vehicles = a["vehicles"]
    extra = {}
    if a.get("subcontracts"):  # chỉ thêm khóa khi có, để snapshot của kỳ không có thuê ngoài giữ nguyên hash
        extra["subcontracted"] = [{"carrier_id": x.carrier_id, "carrier_name": x.carrier_name, "trip_ref": x.trip_ref, "km": x.km,
                                   "mass_t": x.cargo_mass_t, "intensity_g_tkm": x.intensity_g_tkm, "data_source": x.data_source,
                                   "raw_hash": x.raw_hash} for x in a["subcontracts"]]
    used_vids = {x["vehicle_id"] for x in a["activities"]} | {l.vehicle_id for l in a["legs"]}
    return {
        "period": period, "method_version": METHOD_VERSION, "boundary": BOUNDARY, "dqi_version": "dqi_v1", "bands_version": BANDS_VERSION,
        "factors": factors,
        "vehicles": [{"key": f"v{vid}", "plate": vehicles[vid].plate, "vehicle_type": vehicles[vid].vehicle_type, "fuel_type": vehicles[vid].fuel_type,
                      "payload_t": vehicles[vid].payload_t} for vid in sorted(used_vids)],
        "legs": [{"trip_ref": l.trip_ref, "leg_no": l.leg_no, "vehicle_key": f"v{l.vehicle_id}", "km": l.distance_km, "distance_source": l.distance_source,
                  "is_empty": l.is_empty or (l.trip_ref, l.leg_no) in a["marked_empty"], "raw_hash": l.raw_hash,
                  "origin": l.origin, "destination": l.destination} for l in a["legs"]],
        "shipments": [{"waybill": s.waybill_ref, "trip_ref": s.trip_ref, "mass_t": s.cargo_mass_t, "drop_leg": s.drop_leg, "customer": s.customer,
                       "mass_original": s.mass_original, "unit_original": s.unit_original, "raw_hash": s.raw_hash} for s in a["shipments"]],
        "activities": [{k: x[k] for k in ("vehicle_key", "plate", "energy", "quantity", "unit", "tier", "source", "km", "rate", "band", "plausible",
                                          "completeness", "traceable", "timely")} for x in a["activities"]],
        "exceptions": [{"rule": e.rule_code, "target": e.target, "status": e.status, "resolution": e.resolution, "reason": e.reason}
                       for e in a["exceptions"] if e.severity != "INFO"],
        **extra,
    }


def compute_run(snapshot: dict) -> tuple[dict, dict]:
    results = calculate(snapshot)
    kg = {v["plate"]: v["kgco2e"] for v in results["by_vehicle"]}
    records = [{"kg": kg.get(x["plate"], "0"), "completeness": x["completeness"], "plausible": x["plausible"], "traceable": x["traceable"],
                "timely": x["timely"], "tier": x["tier"]} for x in snapshot["activities"]]
    return results, dqi_mod.compute(records, snapshot["dqi_version"])


def create_run(db: Session, org: Organization, period: str) -> CalculationRun:
    a = analyze(db, org, period)
    if not a["activities"]:
        raise ApiError(409, "no_data", "Kỳ này chưa có dữ liệu chuyến và nhiên liệu/điện.")
    if a["blockers"]:
        raise ApiError(409, "blockers_open", f"Còn {len(a['blockers'])} ngoại lệ nghiêm trọng chưa xử lý ở Data Quality Center.",
                       [e.target for e in a["blockers"]])
    snap = build_snapshot(db, org, period, a)
    run = CalculationRun(org_id=org.id, period=period, method_version=METHOD_VERSION, dqi_version="dqi_v1", snapshot=snap,
                         snapshot_hash=sha256(canonical(snap)), uses_test_factors=any(f["is_test"] for f in snap["factors"].values()),
                         factor_set_version=", ".join(f"{f['code']} v{f['version']}" for f in snap["factors"].values()))
    db.add(run)
    db.flush()
    transition(run, "calculation_run", "QUEUED")
    transition(run, "calculation_run", "RUNNING")
    try:
        results, dq = compute_run(snap)
    except EngineError as e:
        run.error = str(e)
        transition(run, "calculation_run", "FAILED", e.code)
        db.commit()
        raise ApiError(409, e.code, str(e))
    run.results, run.dqi, run.result_hash = results, dq, sha256(canonical([results, dq]))
    transition(run, "calculation_run", "COMPLETED")
    audit(db, org.id, "calculation_run", f"run:{run.id}", period=period, snapshot_hash=run.snapshot_hash, result_hash=run.result_hash)
    db.commit()
    return run


def rerun_matches(run: CalculationRun) -> bool:
    """Tái lập: chạy lại từ snapshot đã lưu phải ra đúng result_hash."""
    results, dq = compute_run(run.snapshot)
    return sha256(canonical(run.snapshot)) == run.snapshot_hash and sha256(canonical([results, dq])) == run.result_hash


def run_out(r: CalculationRun, full: bool = False) -> dict:
    out = {"id": r.id, "period": r.period, "status": r.status, "method_version": r.method_version, "factor_set_version": r.factor_set_version,
           "dqi_version": r.dqi_version, "boundary": (r.results or {}).get("boundary", BOUNDARY), "snapshot_hash": r.snapshot_hash,
           "result_hash": r.result_hash, "uses_test_factors": r.uses_test_factors, "dqi": r.dqi, "total": (r.results or {}).get("total"),
           "created_at": r.created_at.isoformat(), "events": r.events, "error": r.error}
    if full:
        out["results"] = r.results
        out["snapshot"] = r.snapshot
    return out


# ---------- Report ----------

def create_report(db: Session, org: Organization, run: CalculationRun, note: str = "") -> Report:
    if run.status not in ("COMPLETED", "REVIEWED"):
        raise ApiError(409, "run_not_completed", "Chỉ tạo báo cáo từ run đã hoàn tất.")
    last = db.scalar(select(Report).where(Report.org_id == org.id, Report.period == run.period).order_by(Report.version.desc()).limit(1))
    rep = Report(org_id=org.id, run_id=run.id, period=run.period, version=(last.version + 1) if last else 1, note=note,
                 supersedes_id=last.id if last else None,
                 events=[{"from": None, "to": "DRAFT", "at": now().isoformat(), "actor": ACTOR.get(), "reason": note}])
    db.add(rep)
    if last and last.status in ("DRAFT", "REVIEW", "PUBLISHED"):
        transition(last, "report", "SUPERSEDED", f"Thay bằng phiên bản {rep.version}")
    db.flush()
    audit(db, org.id, "report_create", f"report:{rep.id}", note, period=run.period, version=rep.version, run_id=run.id)
    db.commit()
    return rep


def publish(db: Session, rep: Report, run: CalculationRun) -> None:
    if run.uses_test_factors:
        raise ApiError(409, "test_factors", "Không phát hành được: run dùng hệ số TEST / ILLUSTRATIVE ONLY. Cần hệ số thật đã qua maker-checker (gate L2).")
    if run.dqi and run.dqi.get("band") == "low" and not rep.note:
        raise ApiError(409, "dqi_low_reason", "DQI dưới 60: Owner phải ghi lý do trước khi phát hành; báo cáo sẽ mang nhãn “DQI thấp”.")
    transition(rep, "report", "PUBLISHED")
    rep.published_at = now()
    audit(db, rep.org_id, "report_publish", f"report:{rep.id}")
    db.commit()


def report_out(rep: Report, run: CalculationRun | None = None) -> dict:
    out = {"id": rep.id, "period": rep.period, "version": rep.version, "status": rep.status, "run_id": rep.run_id, "supersedes_id": rep.supersedes_id,
           "note": rep.note, "events": rep.events, "created_at": rep.created_at.isoformat(), "published_at": rep.published_at.isoformat() if rep.published_at else None}
    if run:
        out["run"] = run_out(run)
    return out


def _vn(x, places: int = 1) -> str:
    """Số kiểu Việt cho phần diễn giải: 12.345,6 (G11)."""
    if x is None:
        return "N/A"
    d = dec(x)
    s = f"{d:,.{places}f}"
    return s.replace(",", "§").replace(".", ",").replace("§", ".")


def report_csv(org: Organization, rep: Report, run: CalculationRun) -> bytes:
    r = run.results
    buf = io.StringIO()
    w = csv.writer(buf)
    meta = [("to_chuc", org.legal_name or "(chưa khai tên)"), ("ky", run.period), ("phien_ban_bao_cao", rep.version), ("trang_thai", rep.status),
            ("run_id", run.id), ("method", run.method_version), ("boundary", r["boundary"]), ("factor_set", run.factor_set_version),
            ("dqi", (run.dqi or {}).get("dqi")), ("dqi_version", run.dqi_version), ("ty_le_uoc_tinh_pct", r["total"]["estimated_share_pct"]),
            ("snapshot_hash", run.snapshot_hash), ("canh_bao", TEST_LABEL if run.uses_test_factors else "")]
    for k, v in meta:
        w.writerow(["#", k, v])
    w.writerow([])
    w.writerow(["cap", "khoa", "kgco2e", "tkm", "gco2e_per_tkm", "km"])
    w.writerow(["tong", "", r["total"]["kgco2e"], r["total"]["tkm"], r["total"]["intensity"] or "N/A", r["total"]["vehicle_km"]])
    for v in r["by_vehicle"]:
        w.writerow(["xe", v["plate"], v["kgco2e"], v["tkm"], v["intensity"] or "N/A", v["km"]])
    for t in r["by_trip"]:
        w.writerow(["chuyen", t["trip_ref"], t["kgco2e"], t["tkm"], t["intensity"] or "N/A", t["km"]])
    for c in r["by_customer"]:
        w.writerow(["khach_hang", c["customer"], c["kgco2e"], c["tkm"], c["intensity"] or "N/A", ""])
    for s in r["by_shipment"]:
        w.writerow(["van_don", s["waybill"], s["kgco2e"], s["tkm"], s["intensity"] or "N/A", ""])
    for s in (r.get("subcontracted") or {}).get("rows", []):  # tách riêng, không nằm trong dòng "tong"
        w.writerow(["thue_ngoai", f"{s['carrier_id']}/{s['trip_ref']}", s["kgco2e"] or "N/A", s["tkm"], s["intensity"] or "N/A", s["km"]])
    return buf.getvalue().encode("utf-8-sig")


def report_html(org: Organization, rep: Report, run: CalculationRun) -> str:
    from html import escape as e

    r, t, dq = run.results, run.results["total"], run.dqi or {}

    def table(head, rows):
        return ("<table><tr>" + "".join(f"<th>{h}</th>" for h in head) + "</tr>"
                + "".join("<tr>" + "".join(f"<td>{e(str(c))}</td>" for c in row) + "</tr>" for row in rows) + "</table>")

    low = dq.get("band") == "low"
    est = dec(t["estimated_share_pct"] or "0")
    warn = []
    if run.uses_test_factors:
        warn.append(TEST_LABEL)
    if low:
        warn.append("DQI thấp (dưới 60)")
    elif dq.get("band") == "warning":
        warn.append("DQI 60–79: phát hành kèm cảnh báo về chất lượng dữ liệu")
    if est > 0:
        warn.append(f"{_vn(est)}% phát thải dựa trên dữ liệu ước tính (ESTIMATED)")
    comp = dq.get("components") or {}
    return f"""<html><head><meta charset="utf-8"><style>
body{{font-family:'DejaVu Sans',sans-serif;font-size:10pt;color:#14211b}} h1{{font-size:17pt;margin:0}} h2{{font-size:12pt;margin:16px 0 6px}}
table{{border-collapse:collapse;width:100%;margin:4px 0}} th,td{{border:1px solid #c9d3cc;padding:3px 5px;text-align:left}} th{{background:#eef3ef}}
.warn{{background:#fbf1da;border:1px solid #ecd9a8;padding:6px 8px;margin:8px 0}} .muted{{color:#56645b;font-size:8.5pt}}
.wm{{position:fixed;top:40%;left:5%;font-size:40pt;color:rgba(160,40,30,.12);transform:rotate(-25deg)}}
</style></head><body>
{'<div class="wm">TEST / ILLUSTRATIVE ONLY</div>' if run.uses_test_factors else ''}
<h1>Logistics Carbon Report — kỳ {e(run.period)}</h1>
<p>{e(org.legal_name or '(chưa khai tên tổ chức)')}{' · MST ' + e(org.tax_id) if org.tax_id else ''} · Phiên bản {rep.version} · Trạng thái {rep.status}</p>
{''.join(f'<div class="warn">{e(w)}</div>' for w in warn)}
<h2>Phạm vi và phương pháp</h2>
{table(["Mục", "Giá trị"], [["Boundary", r["boundary"] + " (vận tải hàng hóa đường bộ nội địa; ghi WTW)"], ["Phương pháp", "GLEC Framework v3.3 / ISO 14083:2023 (tham chiếu)"],
    ["Method version", run.method_version], ["Factor set", run.factor_set_version], ["Run", f"#{run.id} · {run.created_at:%d/%m/%Y %H:%M} UTC"],
    ["DQI", f"{_vn(dq.get('dqi'))} ({run.dqi_version})" if dq.get("dqi") else "N/A"], ["Snapshot SHA-256", run.snapshot_hash]])}
<h2>Kết quả</h2>
{table(["Chỉ số", "Giá trị"], [["Tổng phát thải", f"{_vn(t['kgco2e'])} kgCO2e"], ["Hoạt động vận tải", f"{_vn(t['tkm'])} tkm"],
    ["Cường độ", f"{_vn(t['intensity'], 2)} gCO2e/tkm" if t["intensity"] else "N/A (tkm = 0)"], ["Quãng đường xe", f"{_vn(t['vehicle_km'])} km"],
    ["Tỷ lệ dữ liệu ước tính", f"{_vn(t['estimated_share_pct'])}%"]])}
<h2>Theo xe</h2>
{table(["Biển số", "Loại", "Năng lượng", "Tier", "km", "tkm", "kgCO2e", "gCO2e/tkm"],
    [[v["plate"], VEHICLE_TYPES.get(v["vehicle_type"], v["vehicle_type"]), v["fuel_type"], v["tier"] or "", _vn(v["km"]), _vn(v["tkm"]), _vn(v["kgco2e"]), _vn(v["intensity"], 2)] for v in r["by_vehicle"]])}
<h2>Theo khách hàng</h2>
{table(["Khách hàng", "tkm", "kgCO2e", "gCO2e/tkm"], [[c["customer"], _vn(c["tkm"]), _vn(c["kgco2e"]), _vn(c["intensity"], 2)] for c in r["by_customer"]])}
{_subcon_html(r, table)}
<h2>Data Quality Index</h2>
{table(["Thành phần", "Trọng số", "Điểm"], [[dqi_mod.LABELS[k], dqi_mod.DQI_METHODS[run.dqi_version]["weights"][k], _vn(comp.get(k))] for k in dqi_mod.LABELS])}
<h2>Hệ số đã dùng</h2>
{table(["Mã", "Giá trị", "Đơn vị", "Boundary", "Nguồn"], [[f["code"] + f" v{f['version']}", f["value"], f["unit"], f["boundary"], run.snapshot["factors"][k].get("source", "")] for k, f in r["factors_used"].items()])}
<p class="muted">{e(DISCLAIMER)} So sánh chỉ trong nội bộ doanh nghiệp; không có trung bình ngành vì chưa có bộ dữ liệu đại diện.</p>
</body></html>"""


def _subcon_html(r: dict, table) -> str:
    sc = r.get("subcontracted")
    if not sc:
        return ""
    rows = [[x["carrier_name"] or x["carrier_id"], x["trip_ref"], _vn(x["km"]), _vn(x["mass_t"]), _vn(x["tkm"]),
             _vn(x["intensity"]) if x["intensity"] else "chưa có", _vn(x["kgco2e"]) if x["kgco2e"] else "—"] for x in sc["rows"]]
    return (f"<h2>Vận chuyển thuê ngoài (tách riêng)</h2>"
            + table(["Nhà thầu", "Chuyến", "km", "t", "tkm", "gCO2e/tkm", "kgCO2e"], rows)
            + f"<p class='muted'>Tổng {_vn(sc['tkm'])} tkm; {_vn(sc['kgco2e'])} kgCO2e cho {_vn(sc['covered_tkm_pct'])}% tkm có cường độ do nhà thầu cung cấp. "
              "Không cộng vào tổng phát thải đội xe tự vận hành ở trên.</p>")


def report_pdf(org: Organization, rep: Report, run: CalculationRun) -> bytes:
    from weasyprint import HTML

    return HTML(string=report_html(org, rep, run)).write_pdf()


# ---------- Improvement Plan & Readiness Pack ----------

def improvement_plan(run: CalculationRun) -> list[dict]:
    """Mỗi gợi ý gắn với một tín hiệu dữ liệu đo được; không hứa mức tiết kiệm."""
    r, snap = run.results, run.snapshot
    out = []
    km = dec(r["total"]["vehicle_km"] or "0")
    empty = sum((dec(l["km"]) for l in snap["legs"] if l["is_empty"]), dec(0))
    if km > 0 and empty / km > dec("0.15"):
        out.append({"topic": "Giảm chạy rỗng", "signal": f"{_vn(empty * 100 / km)}% km trong kỳ là leg rỗng ({_vn(empty)} / {_vn(km)} km)",
                    "suggestion": "Xem các tuyến có chiều về rỗng để ghép hàng chiều về hoặc phối hợp với chủ hàng/3PL."})
    payload = {v["key"]: dec(v["payload_t"]) for v in snap["vehicles"]}
    loads = []
    for l in snap["legs"]:
        if l["is_empty"]:
            continue
        m = sum((dec(s["mass_t"]) for s in snap["shipments"] if s["trip_ref"] == l["trip_ref"] and l["leg_no"] <= (s["drop_leg"] or l["leg_no"])), dec(0))
        if payload.get(l["vehicle_key"]):
            loads.append(m / payload[l["vehicle_key"]])
    if loads:
        avg = sum(loads, dec(0)) / len(loads)
        if avg < dec("0.6"):
            out.append({"topic": "Tận dụng tải", "signal": f"Hệ số chất tải trung bình trên leg có hàng: {_vn(avg * 100)}% tải trọng thiết kế",
                        "suggestion": "Gom đơn cùng tuyến hoặc dùng xe tải trọng nhỏ hơn cho các chuyến hàng nhẹ."})
    for a in snap["activities"]:
        if a["band"] and a["rate"] and dec(a["rate"]) > (dec(a["band"][0]) + dec(a["band"][1])) / 2:
            out.append({"topic": "Theo dõi nhiên liệu", "signal": f"Xe {a['plate']}: {_vn(a['rate'])} {a['unit']}/100 km, cao hơn giữa dải của loại xe ({a['band'][0]}–{a['band'][1]})",
                        "suggestion": "Kiểm tra lốp, bảo dưỡng, thói quen lái; theo dõi cấp phát nhiên liệu theo chuyến."})
    for v in r["by_vehicle"]:
        if v["fuel_type"] == "DIESEL" and v["vehicle_type"] in ("VAN", "TRUCK_LIGHT", "TRUCK_MEDIUM") and dec(v["km"] or "0") > 0:
            out.append({"topic": "Điện hóa", "signal": f"Xe {v['plate']} ({VEHICLE_TYPES[v['vehicle_type']]}) chạy {_vn(v['km'])} km/tháng",
                        "suggestion": "Ứng viên thử kịch bản thay xe điện ở trang Kịch bản; cần báo giá xe, trạm sạc và hệ số lưới đã duyệt."})
    est = dec(r["total"]["estimated_share_pct"] or "0")
    if est > 0:
        out.append({"topic": "Chất lượng dữ liệu", "signal": f"{_vn(est)}% phát thải dựa trên ước tính",
                    "suggestion": "Thu thập log cấp phát nhiên liệu hoặc tồn đầu/cuối kỳ cho các xe đang ước tính để lên Tier A."})
    return out


GREEN_MAPPING = """# Đối chiếu loại hình dự án xanh (chỉ chuẩn bị dữ liệu)

LogisTrust không xác nhận dự án xanh và không kết luận về khả năng vay. Ngân hàng và cơ quan, tổ chức có thẩm quyền tự xác nhận.

| Văn bản | Nội dung tham chiếu | Dữ liệu trong gói này |
| --- | --- | --- |
| QĐ 46/2026/QĐ-TTg, Phụ lục I, Mục B | Phương tiện phát thải thấp/không phát thải; hạ tầng năng lượng; dịch vụ sạc | Danh mục xe, baseline phát thải, kết quả kịch bản thay xe, kế hoạch đầu tư |
| QĐ 21/2025/QĐ-TTg | Xác nhận dự án thuộc danh mục phân loại xanh do tổ chức độc lập thực hiện | Không có: LogisTrust không xác nhận |
| TT 17/2022/TT-NHNN (sửa bởi TT 35/2026) | Thông tin rủi ro môi trường ngân hàng thu thập khi cấp tín dụng | Baseline phát thải, phương pháp, DQI, chứng từ nguồn |

Nguồn: đặc tả GLP v1.1 (G2). Các văn bản QĐ 46/2026, QĐ 21/2025, TT 35/2026 cần đối chiếu bản Công báo.
"""


def readiness_pack(db: Session, org: Organization, rep: Report, run: CalculationRun) -> bytes:
    """Gói 8 phần (mục 3.8) dạng ZIP + manifest SHA-256 từng tệp. Không chứa kết luận tín dụng."""
    from . import scenario as sc

    files: dict[str, bytes] = {}
    files["01-ho-so-doanh-nghiep.json"] = json.dumps({"legal_name": org.legal_name, "tax_id": org.tax_id, "transport_type": org.transport_type,
                                                       "status": org.status}, ensure_ascii=False, indent=2).encode()
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["plate", "vehicle_type", "payload_t", "fuel_type", "year", "ownership", "rate_per_100km"])
    for v in db.scalars(select(Vehicle).where(Vehicle.org_id == org.id).order_by(Vehicle.plate)):
        w.writerow([v.plate, v.vehicle_type, v.payload_t, v.fuel_type, v.year or "", v.ownership, v.rate_per_100km or ""])
    files["02-baseline-doi-xe.csv"] = buf.getvalue().encode("utf-8-sig")
    files["03-baseline-phat-thai.csv"] = report_csv(org, rep, run)
    try:
        files["03-bao-cao-phat-thai.pdf"] = report_pdf(org, rep, run)
    except Exception:  # thiếu thư viện PDF trên máy chạy thử: vẫn có bản HTML
        files["03-bao-cao-phat-thai.html"] = report_html(org, rep, run).encode()
    inp = org.scenario_input or {}
    files["04-ke-hoach-dau-tu.json"] = json.dumps({"ghi_chu": "Do doanh nghiệp nhập ở trang Kịch bản; báo giá xe, trạm sạc cần đính kèm riêng.",
                                                   "input": inp}, ensure_ascii=False, indent=2).encode()
    try:
        scen = sc.simulate(inp) if inp else {"ghi_chu": "Chưa chạy kịch bản"}
    except EngineError as e:
        scen = {"ghi_chu": str(e)}
    files["05-ket-qua-kich-ban.json"] = json.dumps(scen, ensure_ascii=False, indent=2).encode()
    jobs = list(db.scalars(select(ImportJob).where(ImportJob.org_id == org.id, ImportJob.status.like("COMPLETED%")).order_by(ImportJob.id)))
    files["06-chung-tu-nguon.csv"] = ("template,filename,sha256,imported_at\n" + "".join(
        f"{j.template},{j.filename},{j.file_hash},{j.created_at.isoformat()}\n" for j in jobs)).encode("utf-8-sig")
    files["07-doi-chieu-du-an-xanh.md"] = GREEN_MAPPING.encode()
    manifest = {"pack": "Green Fleet Financing Readiness Pack", "organization": org.legal_name, "period": run.period, "report_version": rep.version,
                "report_status": rep.status, "run_id": run.id, "snapshot_sha256": run.snapshot_hash, "generated_at": now().isoformat() + "Z",
                "notice": DISCLAIMER + (" " + TEST_LABEL if run.uses_test_factors else ""),
                "files": [{"name": n, "sha256": sha256(b), "bytes": len(b)} for n, b in sorted(files.items())]}
    files["08-manifest.json"] = json.dumps(manifest, ensure_ascii=False, indent=2).encode()
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for n, b in sorted(files.items()):
            z.writestr(n, b)
    audit(db, org.id, "readiness_pack", f"report:{rep.id}", files=len(files))
    db.commit()
    return out.getvalue()


def latest_runs(db: Session, org: Organization) -> list[CalculationRun]:
    sub = select(CalculationRun.period, func.max(CalculationRun.id).label("mid")).where(
        CalculationRun.org_id == org.id, CalculationRun.status.in_(["COMPLETED", "REVIEWED"])).group_by(CalculationRun.period).subquery()
    return list(db.scalars(select(CalculationRun).join(sub, CalculationRun.id == sub.c.mid).order_by(CalculationRun.period)))

