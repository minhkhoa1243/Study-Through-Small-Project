"""Chuẩn hóa, đối soát và Data Quality Center (mục 3.4, 3.6 bước 5–7; bước build 5–6).

Với mỗi kỳ (tháng), dựng "bản ghi hoạt động" cho từng xe: lấy lượng nhiên liệu/điện theo thứ tự ưu tiên D-03
  Tier A: tiêu thụ đo được (CONSUMPTION, kWh theo xe) hoặc đối soát tồn: tồn đầu + mua − tồn cuối
  Tier B: km thực × suất tiêu hao đã xác thực của xe
  EST   : ước tính thủ công, chỉ khi người dùng chấp nhận ngoại lệ kèm lý do (nhãn ESTIMATED)
rồi sinh ngoại lệ. Ngoại lệ HIGH chặn tính toán; không có ngoại lệ nghiêm trọng nào tự đóng."""
import calendar
import math
from datetime import date, datetime, timedelta
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from .dqi import DQI_METHODS
from .emissions import EngineError, ZERO, dec, num, stock_consumption
from .ingestion import ENERGY_OF_FUEL, SPECIAL_CARGO
from .models import EmissionFactor, EnergyTx, GpsPoint, Organization, QualityException, Shipment, Subcontract, TripLeg, Vehicle, now

# Dải tiêu hao theo loại xe (G4). ĐỀ XUẤT MINH HỌA, Data Lead cấu hình từ thông số nhà sản xuất và lịch sử (D-12).
BANDS_VERSION = "bands_v1 (minh họa, chờ Data Lead duyệt)"
BANDS = {
    ("VAN", "DIESEL"): (8, 14), ("TRUCK_LIGHT", "DIESEL"): (10, 20), ("TRUCK_MEDIUM", "DIESEL"): (15, 30),
    ("TRUCK_HEAVY", "DIESEL"): (25, 40), ("TRACTOR", "DIESEL"): (28, 45),
    ("VAN", "GASOLINE"): (9, 15), ("TRUCK_LIGHT", "GASOLINE"): (11, 20),
    ("VAN", "ELECTRICITY"): (15, 30), ("TRUCK_LIGHT", "ELECTRICITY"): (20, 45), ("TRUCK_MEDIUM", "ELECTRICITY"): (40, 90),
    ("TRUCK_HEAVY", "ELECTRICITY"): (90, 160), ("TRACTOR", "ELECTRICITY"): (110, 180),
}
UNIT_OF = {"DIESEL": "L", "GASOLINE": "L", "ELECTRICITY": "kWh"}

RULES = {
    "MASS_MISSING": ("HIGH", "Thiếu khối lượng hàng"),
    "NO_ACTIVITY": ("HIGH", "Thiếu số liệu nhiên liệu/điện"),
    "RATE_OUT_OF_BAND": ("HIGH", "Mức tiêu hao ngoài dải (SUSPECT)"),
    "NEGATIVE_STOCK": ("HIGH", "Tồn bồn không khớp"),
    "MISSING_FACTOR": ("HIGH", "Thiếu hệ số phát thải hợp lệ"),
    "SPECIAL_CARGO": ("MEDIUM", "Hàng đặc thù ngoài phạm vi"),
    "UNASSIGNED_FUEL": ("INFO", "Nhiên liệu chưa gắn xe"),
    "UNASSIGNED_ELECTRICITY": ("INFO", "Điện sạc chưa gắn xe"),
    "ROUTE_ESTIMATE": ("INFO", "Quãng đường ước tính"),
    "GPS_DISTANCE_GAP": ("MEDIUM", "Km khai báo lệch km GPS"),
    "GPS_SUSPECT": ("INFO", "Điểm GPS nhảy vô lý"),
    "SUBCON_NO_INTENSITY": ("INFO", "Thuê ngoài thiếu cường độ phát thải"),
}
GPS_GAP_PCT = Decimal(15)  # lệch quá 15% giữa km khai báo và km GPS thì cần người xem (đề xuất, Data Lead chốt)


def gps_km(points: list) -> dict[int, dict]:
    """Km theo GPS cho từng xe: cộng khoảng cách giữa các điểm liên tiếp của cùng thiết bị. Đoạn có tốc độ suy ra trên
    150 km/h là nhảy vô lý (SUSPECT), không cộng. Chỉ dùng để đối soát km khai báo, không vào phép tính phát thải (dùng float là đủ)."""
    from .ingestion import GPS_MAX_KMH

    out: dict[int, dict] = {}
    by_dev: dict[str, list] = {}
    for p in points:
        by_dev.setdefault(p.device_id, []).append(p)
    for pts in by_dev.values():
        pts.sort(key=lambda p: p.ts)
        anchor = pts[0]
        for b in pts[1:]:  # điểm nhảy vô lý bị bỏ, đoạn sau tính tiếp từ điểm hợp lệ cuối cùng
            r = out.setdefault(b.vehicle_id, {"km": 0.0, "points": 0, "suspect": 0})
            la1, lo1, la2, lo2 = map(math.radians, (float(anchor.lat), float(anchor.lon), float(b.lat), float(b.lon)))
            d = 2 * 6371.0088 * math.asin(math.sqrt(math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2))
            hours = (b.ts - anchor.ts).total_seconds() / 3600
            if hours <= 0 or d / hours > float(GPS_MAX_KMH):
                r["suspect"] += 1
                continue
            r["km"] += d
            anchor = b
        out.setdefault(pts[0].vehicle_id, {"km": 0.0, "points": 0, "suspect": 0})["points"] += len(pts)
    return {vid: {**r, "km": Decimal(str(round(r["km"], 1)))} for vid, r in out.items()}


def period_bounds(period: str) -> tuple[date, date]:
    y, m = map(int, period.split("-"))
    return date(y, m, 1), date(y, m, calendar.monthrange(y, m)[1])


def valid_factor(db: Session, energy: str, period: str) -> EmissionFactor | None:
    start, end = period_bounds(period)
    rows = [f for f in db.scalars(select(EmissionFactor).where(EmissionFactor.energy == energy, EmissionFactor.status == "APPROVED"))
            if f.valid_from <= start and (f.valid_to is None or f.valid_to >= end)]
    rows.sort(key=lambda f: (not f.is_test, f.version))  # ưu tiên hệ số thật, rồi phiên bản mới nhất
    return rows[-1] if rows else None


def periods(db: Session, org: Organization) -> list[str]:
    ps = set(db.scalars(select(TripLeg.period).where(TripLeg.org_id == org.id))) | set(db.scalars(select(EnergyTx.period).where(EnergyTx.org_id == org.id)))
    return sorted(ps, reverse=True)


def analyze(db: Session, org: Organization, period: str, sync: bool = True) -> dict:
    vehicles = {v.id: v for v in db.scalars(select(Vehicle).where(Vehicle.org_id == org.id))}
    legs = list(db.scalars(select(TripLeg).where(TripLeg.org_id == org.id, TripLeg.period == period).order_by(TripLeg.trip_ref, TripLeg.leg_no)))
    trip_refs = {l.trip_ref for l in legs}
    shipments = [s for s in db.scalars(select(Shipment).where(Shipment.org_id == org.id)) if s.trip_ref in trip_refs]
    energy = list(db.scalars(select(EnergyTx).where(EnergyTx.org_id == org.id, EnergyTx.period == period)))
    gps = gps_km(list(db.scalars(select(GpsPoint).where(GpsPoint.org_id == org.id, GpsPoint.period == period))))
    subs = list(db.scalars(select(Subcontract).where(Subcontract.org_id == org.id, Subcontract.period == period).order_by(Subcontract.carrier_id, Subcontract.trip_ref)))
    old = {e.fingerprint: e for e in db.scalars(select(QualityException).where(QualityException.org_id == org.id, QualityException.period == period))}
    resolved = {fp: e.resolution for fp, e in old.items() if e.status == "RESOLVED"}
    _, p_end = period_bounds(period)
    deadline = datetime.combine(p_end + timedelta(days=DQI_METHODS["dqi_v1"]["timeliness_days"]), datetime.max.time())

    want: list[dict] = []

    def exc(rule, key, target, message, actions=()):
        sev, _ = RULES[rule]
        want.append({"rule_code": rule, "severity": sev, "target": target, "message": message, "actions": list(actions),
                     "fingerprint": f"{period}:{rule}:{key}"})

    # Khối lượng hàng trên từng leg
    ships_by_trip: dict[str, list] = {}
    for s in shipments:
        ships_by_trip.setdefault(s.trip_ref, []).append(s)
    marked_empty = set()
    for l in legs:
        if l.distance_source in ("MAP", "MANUAL"):
            exc("ROUTE_ESTIMATE", f"{l.trip_ref}:{l.leg_no}", f"Chuyến {l.trip_ref} leg {l.leg_no}",
                f"Quãng đường lấy từ {'bản đồ (ROUTE_ESTIMATE)' if l.distance_source == 'MAP' else 'nhập tay'}, không phải đo thực bằng odometer/GPS.")
        if l.is_empty:
            continue
        last = max(x.leg_no for x in legs if x.trip_ref == l.trip_ref)
        on_board = [s for s in ships_by_trip.get(l.trip_ref, []) if l.leg_no <= (s.drop_leg or last)]
        if sum((dec(s.cargo_mass_t) for s in on_board), ZERO) == ZERO:
            fp_key = f"{l.trip_ref}:{l.leg_no}"
            if resolved.get(f"{period}:MASS_MISSING:{fp_key}") == "MARK_EMPTY":
                marked_empty.add((l.trip_ref, l.leg_no))
            exc("MASS_MISSING", fp_key, f"Chuyến {l.trip_ref} leg {l.leg_no} ({vehicles[l.vehicle_id].plate})",
                "Leg có hàng nhưng chưa có vận đơn/khối lượng (NEEDS_DATA). Bổ sung shipments, hoặc xác nhận leg này chạy rỗng. "
                "Không được lấy tải trọng thiết kế thay khối lượng hàng.", ["MARK_EMPTY"])
    for s in shipments:
        if s.cargo_type and any(k in s.cargo_type.lower() for k in SPECIAL_CARGO):
            exc("SPECIAL_CARGO", s.waybill_ref, f"Vận đơn {s.waybill_ref}",
                f"Khai báo hàng đặc thù ({s.cargo_type}): ngoài phạm vi MVP, cần rà soát pháp lý. Phát thải vẫn được tính, LogisTrust không đưa hướng dẫn vận hành.", ["ACCEPT"])

    # Đối soát km khai báo với GPS (chỉ xe có dữ liệu GPS trong kỳ)
    for vid, g in gps.items():
        v = vehicles[vid]
        declared = sum((dec(l.distance_km) for l in legs if l.vehicle_id == vid), ZERO)
        if g["suspect"]:
            exc("GPS_SUSPECT", v.plate, f"Xe {v.plate}", f"{g['suspect']} đoạn GPS nhảy vô lý (trên 150 km/h hoặc thời gian đảo) đã bị loại khỏi km GPS.")
        if declared > 0 and g["km"] > 0 and abs(declared - g["km"]) * 100 / declared > GPS_GAP_PCT:
            exc("GPS_DISTANCE_GAP", v.plate, f"Xe {v.plate}",
                f"Km khai báo trong chuyến {num(declared)} km, GPS ghi {num(g['km'])} km (lệch {num(abs(declared - g['km']) * 100 / declared, 1)}%, ngưỡng {GPS_GAP_PCT}%). "
                "Kiểm tra odometer hoặc dữ liệu GPS; chấp nhận nếu đã có giải thích (ví dụ mất sóng).", ["ACCEPT"])

    for sc in subs:
        if not sc.intensity_g_tkm:
            exc("SUBCON_NO_INTENSITY", f"{sc.carrier_id}:{sc.trip_ref}", f"Thuê ngoài {sc.carrier_id} · {sc.trip_ref}",
                "Nhà thầu chưa cung cấp cường độ phát thải: chỉ báo cáo tkm, không ước tính phát thải cho chuyến này.")

    # Nhiên liệu / điện không gắn xe: giữ ở cấp depot, không chia đều
    for e in energy:
        if e.vehicle_id is None:
            rule = "UNASSIGNED_ELECTRICITY" if e.energy == "ELECTRICITY" else "UNASSIGNED_FUEL"
            exc(rule, e.id, f"{'Đồng hồ' if e.energy == 'ELECTRICITY' else 'Depot'} {e.depot_ref} · {e.reference}",
                f"{num(dec(e.quantity))} {e.unit} chưa gắn với xe nào: giữ ở cấp depot/tổ chức, không chia đều cho các xe và không vào phát thải theo xe.")

    # Bản ghi hoạt động theo xe
    activities = []
    vids = {l.vehicle_id for l in legs} | {e.vehicle_id for e in energy if e.vehicle_id}
    for vid in sorted(vids, key=lambda i: vehicles[i].plate):
        v = vehicles[vid]
        en = ENERGY_OF_FUEL[v.fuel_type]
        unit = UNIT_OF[en]
        v_legs = [l for l in legs if l.vehicle_id == vid]
        km = sum((dec(l.distance_km) for l in v_legs), ZERO)
        tx = [e for e in energy if e.vehicle_id == vid and e.energy == en]
        cons = [e for e in tx if e.kind == "CONSUMPTION"]
        purch = [e for e in tx if e.kind == "PURCHASE"]
        opening = [e for e in tx if e.kind == "STOCK_OPEN"]
        closing = [e for e in tx if e.kind == "STOCK_CLOSE"]
        band = BANDS.get((v.vehicle_type, en))
        qty, tier, source, sources = None, None, "", tx
        if cons:
            qty, tier, source = sum((dec(e.quantity) for e in cons), ZERO), "A", "Tiêu thụ đo được" if en != "ELECTRICITY" else "kWh sạc đo theo xe"
        elif opening and closing:
            try:
                qty = stock_consumption(dec(opening[0].quantity), [dec(e.quantity) for e in purch], dec(closing[-1].quantity))
                tier, source = "A", f"Đối soát tồn: {num(dec(opening[0].quantity))} + {num(sum((dec(e.quantity) for e in purch), ZERO))} − {num(dec(closing[-1].quantity))}"
            except EngineError:
                exc("NEGATIVE_STOCK", v.plate, f"Xe {v.plate}", "Tồn cuối lớn hơn tồn đầu cộng lượng mua. Kiểm tra lại số liệu tồn; hoặc chấp nhận ước tính có lý do.", ["ESTIMATE"])
        if tier is None and v.rate_per_100km and km > 0:
            qty, tier, source = km * dec(v.rate_per_100km) / 100, "B", f"{num(km)} km × {v.rate_per_100km} {unit}/100 km (suất tiêu hao đã xác thực)"
            sources = []
        if tier is None and km > 0:
            fp = f"{period}:NO_ACTIVITY:{v.plate}"
            if resolved.get(fp) == "ESTIMATE" or resolved.get(f"{period}:NEGATIVE_STOCK:{v.plate}") == "ESTIMATE":
                mid = (Decimal(band[0]) + Decimal(band[1])) / 2 if band else None
                if mid:
                    qty, tier, source = km * mid / 100, "EST", f"ƯỚC TÍNH: {num(km)} km × {num(mid)} {unit}/100 km (giữa dải {v.vehicle_type})"
                    sources = []
            if not any(w["fingerprint"] == f"{period}:NEGATIVE_STOCK:{v.plate}" for w in want):
                hint = " Có hóa đơn mua nhưng hóa đơn mua không phải lượng tiêu thụ; cần tồn đầu/cuối hoặc log cấp phát." if purch else ""
                exc("NO_ACTIVITY", v.plate, f"Xe {v.plate}",
                    f"Xe chạy {num(km)} km trong kỳ nhưng chưa có lượng {'điện' if en == 'ELECTRICITY' else 'nhiên liệu'} tiêu thụ và chưa có suất tiêu hao đã xác thực.{hint}",
                    ["ESTIMATE"])
        if qty is None:
            continue
        rate = qty * 100 / km if km > 0 else None
        plausible = True
        if tier == "A" and rate is not None and band and not (band[0] <= rate <= band[1]):
            plausible = False
            exc("RATE_OUT_OF_BAND", v.plate, f"Xe {v.plate}",
                f"{num(qty)} {unit} / {num(km)} km = {num(rate, 1)} {unit}/100 km, ngoài dải {band[0]}–{band[1]} của loại {v.vehicle_type}. "
                "Bản ghi đánh dấu SUSPECT, chờ người duyệt.", ["ACCEPT"])
        if tier == "EST":
            plausible = False
        loaded = [l for l in v_legs if not l.is_empty and (l.trip_ref, l.leg_no) not in marked_empty]
        mass_ok = [l for l in loaded if any(l.leg_no <= (s.drop_leg or max(x.leg_no for x in legs if x.trip_ref == l.trip_ref))
                                            for s in ships_by_trip.get(l.trip_ref, []))]
        rows = list(v_legs) + list(sources) + [s for s in shipments if s.trip_ref in {l.trip_ref for l in v_legs}]
        activities.append({
            "vehicle_id": vid, "vehicle_key": f"v{vid}", "plate": v.plate, "energy": en, "unit": unit, "quantity": num(qty), "tier": tier,
            "source": source, "km": num(km), "rate": num(rate, 2) if rate is not None else None, "band": list(band) if band else None,
            "plausible": plausible,
            "completeness": num((Decimal(len(mass_ok) + 1) / Decimal(len(loaded) + 1)) * (1 if tier in ("A", "B") else Decimal("0.5")), 4),
            "traceable": "0" if tier == "EST" else "1",
            "timely": num(Decimal(sum(1 for r in rows if r.imported_at <= deadline)) / Decimal(len(rows)), 4) if rows else "1",
            "gps_km": num(gps[vid]["km"]) if vid in gps else None,
        })

    for en in sorted({a["energy"] for a in activities}):
        if not valid_factor(db, en, period):
            exc("MISSING_FACTOR", en, f"Năng lượng {en}", f"Không có hệ số phát thải đã duyệt cho {en} còn hiệu lực trong kỳ {period}: chặn tính toán. "
                "Không lấy hệ số tùy ý hoặc khác boundary.")

    if sync:
        keep = set()
        for w in want:
            keep.add(w["fingerprint"])
            e = old.get(w["fingerprint"])
            if e:
                e.message, e.target, e.actions, e.severity = w["message"], w["target"], w["actions"], w["severity"]
            else:
                db.add(QualityException(org_id=org.id, period=period, **w))
        for fp, e in old.items():
            if fp not in keep:
                db.delete(e)  # tình huống không còn (đã bổ sung dữ liệu)
        db.commit()

    excs = list(db.scalars(select(QualityException).where(QualityException.org_id == org.id, QualityException.period == period)))
    blockers = [e for e in excs if e.severity == "HIGH" and e.status == "OPEN"]
    return {
        "period": period, "vehicles": vehicles, "legs": legs, "shipments": shipments, "energy": energy, "activities": activities,
        "marked_empty": marked_empty, "exceptions": excs, "blockers": blockers, "gps": gps, "subcontracts": subs,
        "state": "DATA_READY" if not blockers and activities else "NEEDS_DATA",
    }


def exception_out(e: QualityException) -> dict:
    return {"id": e.id, "period": e.period, "rule_code": e.rule_code, "rule": RULES[e.rule_code][1], "severity": e.severity, "target": e.target,
            "message": e.message, "actions": e.actions, "status": e.status, "resolution": e.resolution, "reason": e.reason,
            "resolved_at": e.resolved_at.isoformat() if e.resolved_at else None}


def resolve(db: Session, e: QualityException, action: str, reason: str) -> None:
    from .core import ApiError, audit

    if e.status != "OPEN":
        raise ApiError(409, "already_resolved", "Ngoại lệ đã được xử lý.")
    if action not in e.actions:
        raise ApiError(422, "bad_action", "Hành động không áp dụng cho ngoại lệ này.")
    if len(reason.strip()) < 5:
        raise ApiError(422, "reason_required", "Ghi lý do (ít nhất 5 ký tự); mọi chỉnh sửa đều có audit.")
    e.status, e.resolution, e.reason, e.resolved_at = "RESOLVED", action, reason.strip(), now()
    audit(db, e.org_id, "exception_resolve", f"exception:{e.id}", reason.strip(), rule=e.rule_code, resolution=action)
    db.commit()
