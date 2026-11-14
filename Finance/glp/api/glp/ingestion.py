"""Data Import Center (mục 3.4, bước 4).

Tệp vào → kiểm định dạng/dung lượng/quét mã độc → lưu raw bất biến theo SHA-256 → kiểm từng dòng theo template →
ghi bản ghi hợp lệ, trả lỗi theo dòng. Import lại đúng tệp đó cho cùng template trả lại job cũ (không ghi trùng).
Đơn vị chỉ đổi khi có ánh xạ tường minh; luôn giữ giá trị và đơn vị gốc. Thời gian nguồn là giờ Việt Nam, lưu UTC."""
import csv
import io
import os
import shutil
import subprocess
from datetime import date, datetime, timedelta
from decimal import Decimal, InvalidOperation

from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import settings
from .core import ApiError, audit, sha256, transition
from .models import EnergyTx, GpsPoint, ImportJob, Organization, Shipment, Subcontract, TripLeg, Vehicle

VN_OFFSET = timedelta(hours=7)

VEHICLE_TYPES = {
    "VAN": "Xe van / tải rất nhẹ",
    "TRUCK_LIGHT": "Xe tải nhẹ (dưới 3,5 t)",
    "TRUCK_MEDIUM": "Xe tải trung (3,5–15 t)",
    "TRUCK_HEAVY": "Xe tải nặng (trên 15 t)",
    "TRACTOR": "Đầu kéo container / sơ mi rơ moóc",
}
FUEL_TYPES = {"DIESEL": "Dầu diesel (DO)", "ELECTRIC": "Điện", "GASOLINE": "Xăng"}
ENERGY_OF_FUEL = {"DIESEL": "DIESEL", "ELECTRIC": "ELECTRICITY", "GASOLINE": "GASOLINE"}
DISTANCE_SOURCES = {"GPS", "ODO", "MAP", "MANUAL"}
MASS_UNITS = {"t": Decimal(1), "tan": Decimal(1), "tấn": Decimal(1), "kg": Decimal("0.001")}  # ánh xạ đơn vị tường minh
FUEL_UNITS = {"l": "L", "lit": "L", "lít": "L", "litre": "L", "liter": "L"}
FUEL_ALIASES = {"diesel": "DIESEL", "do": "DIESEL", "dau do": "DIESEL", "dầu do": "DIESEL", "xang": "GASOLINE", "xăng": "GASOLINE", "gasoline": "GASOLINE"}
FUEL_KINDS = {"PURCHASE", "CONSUMPTION", "STOCK_OPEN", "STOCK_CLOSE"}
SPECIAL_CARGO = ("nguy hiem", "nguy hiểm", "hazard", "dangerous", "chat no", "chất nổ", "hoa chat", "hóa chất")

TEMPLATES = {
    "vehicles": {
        "title": "Danh mục xe",
        "required": ["plate", "vehicle_type", "payload_t", "fuel_type"],
        "optional": ["year", "ownership", "rate_per_100km"],
        "notes": "vehicle_type: " + ", ".join(VEHICLE_TYPES) + ". fuel_type: " + ", ".join(FUEL_TYPES)
                 + ". rate_per_100km: suất tiêu hao đã xác thực (L hoặc kWh / 100 km), để trống nếu chưa có. payload_t là tải trọng thiết kế, không dùng làm khối lượng hàng.",
        "example": [["51C-123.45", "TRUCK_HEAVY", "15", "DIESEL", "2021", "OWNED", ""]],
    },
    "trips": {
        "title": "Chuyến / leg",
        "required": ["trip_id", "plate", "start_time", "end_time", "distance_km", "distance_source"],
        "optional": ["leg_no", "is_empty", "origin", "destination"],
        "notes": "origin, destination: điểm đi và điểm đến của leg (tùy chọn). Mỗi dòng là một leg; chuyến nhiều điểm giao có nhiều dòng cùng trip_id, leg_no 1, 2, 3… distance_source: GPS, ODO, MAP (ước tính theo bản đồ), MANUAL. is_empty = 1 cho leg chạy rỗng. Giờ theo giờ Việt Nam.",
        "example": [["T-0001", "51C-123.45", "2026-10-01 07:00", "2026-10-01 12:30", "250", "ODO", "1", "0", "TP.HCM", "Phan Thiết"]],
    },
    "shipments": {
        "title": "Vận đơn",
        "required": ["waybill_id", "trip_id", "cargo_mass", "cargo_mass_unit"],
        "optional": ["customer", "drop_leg", "cargo_type"],
        "notes": "cargo_mass_unit: t hoặc kg (kg được đổi sang tấn, giữ giá trị gốc). drop_leg: số leg giao hàng xong (trống = leg cuối). cargo_type: ghi nếu là hàng đặc thù.",
        "example": [["VD-0001", "T-0001", "12000", "kg", "Công ty Khách A", "", ""]],
    },
    "fuel": {
        "title": "Nhiên liệu",
        "required": ["transaction_date", "fuel_type", "quantity", "unit", "invoice_reference"],
        "optional": ["plate", "depot_id", "kind"],
        "notes": "Cần plate hoặc depot_id. kind: PURCHASE (mua, mặc định), CONSUMPTION (cấp phát/tiêu thụ đo được cho xe), STOCK_OPEN / STOCK_CLOSE (tồn đầu/cuối kỳ). Hóa đơn mua không phải lượng tiêu thụ.",
        "example": [["2026-10-01", "DIESEL", "200", "L", "HD-000123", "51C-123.45", "", "CONSUMPTION"]],
    },
    "electricity": {
        "title": "Điện sạc",
        "required": ["meter_id", "transaction_date", "kwh", "charger_id"],
        "optional": ["plate"],
        "notes": "plate nếu đo được theo xe; không có thì giữ ở cấp depot, không chia cho xe.",
        "example": [["M-01", "2026-10-02", "120", "CH-01", "51D-678.90"]],
    },
    "gps_points": {
        "title": "Điểm GPS",
        "required": ["device_id", "timestamp", "latitude", "longitude"],
        "optional": ["plate", "speed_kmh", "odometer_km", "ignition_status"],
        "notes": "Xuất từ phần mềm giám sát hành trình. plate gán thiết bị cho xe (bắt buộc ở lần đầu thấy thiết bị). GPS chỉ dùng để đối soát km "
                 "khai báo trong trips; điểm trùng bị loại, đoạn nhảy vô lý (trên 150 km/h) bị đánh dấu nghi ngờ và không cộng km. Giờ theo giờ Việt Nam.",
        "example": [["GPS-01", "2026-10-01 07:00:00", "10.7769", "106.7009", "51C-123.45", "0", "", "ON"]],
    },
    "subcontracted_transport": {
        "title": "Vận chuyển thuê ngoài",
        "required": ["carrier_id", "trip_ref", "service_period", "km", "cargo_mass_t"],
        "optional": ["carrier_name", "intensity_gco2e_per_tkm", "data_source"],
        "notes": "service_period dạng YYYY-MM. intensity_gco2e_per_tkm: cường độ phát thải nhà thầu cung cấp (data_source = CARRIER). "
                 "Phần thuê ngoài báo cáo tách riêng, không cộng vào phát thải đội xe tự vận hành; thiếu cường độ thì chỉ báo cáo tkm.",
        "example": [["NT-01", "TN-0001", "2026-10", "320", "8", "Vận tải Đối tác A", "95", "CARRIER"]],
    },
}
GPS_MAX_KMH = Decimal(150)


class RowError(Exception):
    def __init__(self, field: str, code: str, message: str):
        super().__init__(message)
        self.field, self.code, self.message = field, code, message


def template_csv(name: str) -> str:
    t = TEMPLATES[name]
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(t["required"] + t["optional"])
    for row in t["example"]:
        w.writerow(row)
    return buf.getvalue()


# ---------- Đọc giá trị ----------

def parse_dec(v: str, field: str, allow_zero: bool = True) -> Decimal:
    s = (v or "").strip().replace(" ", "")
    if "," in s and "." in s:
        raise RowError(field, "ambiguous_number", f"{field}: số có cả dấu chấm và dấu phẩy, không rõ phần thập phân ({v})")
    try:
        d = Decimal(s.replace(",", "."))
    except InvalidOperation:
        raise RowError(field, "not_a_number", f"{field}: không phải số ({v})")
    if d < 0 or (d == 0 and not allow_zero):
        raise RowError(field, "out_of_range", f"{field}: phải {'lớn hơn' if not allow_zero else 'không nhỏ hơn'} 0")
    return d


def parse_dt(v: str, field: str) -> datetime:
    s = (v or "").strip()
    for fmt in ("%Y-%m-%d %H:%M", "%Y-%m-%dT%H:%M", "%Y-%m-%d %H:%M:%S", "%d/%m/%Y %H:%M", "%Y-%m-%d", "%d/%m/%Y"):
        try:
            return datetime.strptime(s, fmt)
        except ValueError:
            pass
    raise RowError(field, "bad_datetime", f"{field}: thời gian không đúng định dạng YYYY-MM-DD HH:MM ({v})")


def parse_date(v: str, field: str) -> date:
    return parse_dt(v, field).date()


def req(row: dict, field: str) -> str:
    v = (row.get(field) or "").strip()
    if not v:
        raise RowError(field, "required", f"{field}: bắt buộc")
    return v


def norm_plate(p: str) -> str:
    return "".join(p.upper().split())


# ---------- Đọc tệp ----------

def read_rows(content: bytes, filename: str) -> tuple[list[str], list[dict]]:
    name = filename.lower()
    if name.endswith(".xlsx"):
        from openpyxl import load_workbook

        wb = load_workbook(io.BytesIO(content), read_only=True, data_only=True)
        rows = [["" if c is None else (c.strftime("%Y-%m-%d %H:%M") if isinstance(c, datetime) else str(c)) for c in r]
                for r in wb.active.iter_rows(values_only=True)]
    else:
        text = content.decode("utf-8-sig")
        dialect = csv.Sniffer().sniff(text[:2000], delimiters=",;\t") if text.strip() else csv.excel
        rows = list(csv.reader(io.StringIO(text), dialect))
    rows = [r for r in rows if any(str(c).strip() for c in r)]
    if not rows:
        return [], []
    header = [h.strip().lower() for h in rows[0]]
    return header, [dict(zip(header, [str(c).strip() for c in r])) for r in rows[1:]]


def scan(content: bytes, filename: str) -> None:
    """Kiểm loại tệp, dung lượng, macro; quét mã độc bằng ClamAV nếu máy có cài."""
    name = filename.lower()
    if not (name.endswith(".csv") or name.endswith(".xlsx")):
        raise ApiError(422, "bad_file_type", "Chỉ nhận .csv hoặc .xlsx (không nhận .xlsm có macro).")
    if len(content) > settings.max_upload_mb << 20:
        raise ApiError(413, "file_too_large", f"Tệp vượt {settings.max_upload_mb} MB.")
    if not content:
        raise ApiError(422, "empty_file", "Tệp rỗng.")
    if name.endswith(".xlsx"):
        if content[:2] != b"PK":
            raise ApiError(422, "bad_file_signature", "Nội dung tệp không phải XLSX.")
        if b"vbaProject.bin" in content:
            raise ApiError(422, "macro_found", "Tệp có macro, không được nhận.")
    else:
        try:
            content.decode("utf-8-sig")
        except UnicodeDecodeError:
            raise ApiError(422, "bad_encoding", "CSV phải lưu mã UTF-8.")
    if b"EICAR-STANDARD-ANTIVIRUS-TEST-FILE" in content:
        raise ApiError(422, "malware_found", "Tệp bị chặn: phát hiện mẫu mã độc.")
    # VIRUS_SCAN=clamd dùng daemon (nhanh, khuyên dùng khi chạy thật); =clamscan nạp lại CSDL mỗi lần (chậm); mặc định tắt.
    mode = os.getenv("VIRUS_SCAN", "0")
    exe = shutil.which("clamdscan" if mode == "clamd" else "clamscan") if mode in ("clamd", "clamscan") else None
    if exe:
        p = subprocess.run([exe, "--no-summary", "-"], input=content, capture_output=True, timeout=120)
        if p.returncode == 1:
            raise ApiError(422, "malware_found", "Tệp bị chặn: phát hiện mã độc.")


# ---------- Ghi từng template ----------

def _vehicle_map(db: Session, org: Organization) -> dict[str, Vehicle]:
    return {v.plate: v for v in db.scalars(select(Vehicle).where(Vehicle.org_id == org.id))}


def _row_vehicles(db, org, row, ctx):
    plate = norm_plate(req(row, "plate"))
    if plate in ctx["vehicles"] or plate in ctx["seen"]:
        raise RowError("plate", "duplicate_plate", f"Biển số {plate} đã có trong đội xe; không ghi đè. Sửa ở trang Đội xe nếu cần.")
    vt, ft = req(row, "vehicle_type").upper(), req(row, "fuel_type").upper()
    if vt not in VEHICLE_TYPES:
        raise RowError("vehicle_type", "unknown_vehicle_type", f"vehicle_type không thuộc danh mục: {vt}")
    if ft not in FUEL_TYPES:
        raise RowError("fuel_type", "unknown_fuel_type", f"fuel_type không thuộc danh mục: {ft}")
    payload = parse_dec(req(row, "payload_t"), "payload_t", allow_zero=False)
    rate = parse_dec(row["rate_per_100km"], "rate_per_100km", allow_zero=False) if row.get("rate_per_100km") else None
    year = int(row["year"]) if (row.get("year") or "").isdigit() else None
    ctx["seen"].add(plate)
    return Vehicle(org_id=org.id, plate=plate, vehicle_type=vt, payload_t=str(payload), fuel_type=ft, year=year,
                   ownership=(row.get("ownership") or "OWNED").upper(), rate_per_100km=str(rate) if rate else None)


def _row_trips(db, org, row, ctx):
    ref = req(row, "trip_id")
    plate = norm_plate(req(row, "plate"))
    v = ctx["vehicles"].get(plate)
    if not v:
        raise RowError("plate", "unknown_vehicle", f"Biển số {plate} chưa có trong đội xe; nhập vehicles trước.")
    leg_no = int(row["leg_no"]) if (row.get("leg_no") or "").isdigit() else 1
    if (ref, leg_no) in ctx["existing"] or (ref, leg_no) in ctx["seen"]:
        raise RowError("trip_id", "duplicate_leg", f"Chuyến {ref} leg {leg_no} đã có; không ghi trùng.")
    start, end = parse_dt(req(row, "start_time"), "start_time"), parse_dt(req(row, "end_time"), "end_time")
    if end <= start:
        raise RowError("end_time", "end_before_start", "end_time phải sau start_time")
    src = req(row, "distance_source").upper()
    if src not in DISTANCE_SOURCES:
        raise RowError("distance_source", "bad_distance_source", "distance_source phải là GPS, ODO, MAP hoặc MANUAL")
    km = parse_dec(req(row, "distance_km"), "distance_km", allow_zero=False)
    ctx["seen"].add((ref, leg_no))
    return TripLeg(org_id=org.id, trip_ref=ref, leg_no=leg_no, vehicle_id=v.id, start_time=start - VN_OFFSET, end_time=end - VN_OFFSET,
                   period=start.strftime("%Y-%m"), distance_km=str(km), distance_source=src,
                   is_empty=(row.get("is_empty") or "0").strip().lower() in ("1", "true", "x", "yes", "có"),
                   origin=(row.get("origin") or "")[:120], destination=(row.get("destination") or "")[:120])


def _row_shipments(db, org, row, ctx):
    w = req(row, "waybill_id")
    if w in ctx["existing"] or w in ctx["seen"]:
        raise RowError("waybill_id", "duplicate_waybill", f"Vận đơn {w} đã có; không ghi trùng.")
    trip = req(row, "trip_id")
    if trip not in ctx["trips"]:
        raise RowError("trip_id", "unknown_trip", f"Chuyến {trip} chưa có; nhập trips trước.")
    unit_raw = req(row, "cargo_mass_unit")
    factor = MASS_UNITS.get(unit_raw.lower())
    if factor is None:
        raise RowError("cargo_mass_unit", "unmapped_unit", f"Đơn vị khối lượng '{unit_raw}' chưa có ánh xạ; dùng t hoặc kg.")
    mass = parse_dec(req(row, "cargo_mass"), "cargo_mass")
    drop = int(row["drop_leg"]) if (row.get("drop_leg") or "").isdigit() else None
    ctx["seen"].add(w)
    return Shipment(org_id=org.id, waybill_ref=w, trip_ref=trip, drop_leg=drop, cargo_mass_t=str(mass * factor), mass_original=str(mass),
                    unit_original=unit_raw, customer=row.get("customer") or "", cargo_type=row.get("cargo_type") or "")


def _row_fuel(db, org, row, ctx):
    d = parse_date(req(row, "transaction_date"), "transaction_date")
    ft_raw = req(row, "fuel_type")
    ft = FUEL_ALIASES.get(ft_raw.lower(), ft_raw.upper())
    if ft not in ("DIESEL", "GASOLINE"):
        raise RowError("fuel_type", "unknown_fuel_type", f"fuel_type không thuộc danh mục: {ft_raw}")
    unit = FUEL_UNITS.get(req(row, "unit").lower())
    if not unit:
        raise RowError("unit", "unmapped_unit", f"Đơn vị '{row.get('unit')}' chưa có ánh xạ; dùng L.")
    qty = parse_dec(req(row, "quantity"), "quantity")
    ref = req(row, "invoice_reference")
    kind = (row.get("kind") or "PURCHASE").upper()
    if kind not in FUEL_KINDS:
        raise RowError("kind", "bad_kind", "kind phải là PURCHASE, CONSUMPTION, STOCK_OPEN hoặc STOCK_CLOSE")
    plate = norm_plate(row.get("plate") or "")
    depot = (row.get("depot_id") or "").strip()
    v = ctx["vehicles"].get(plate) if plate else None
    if plate and not v:
        raise RowError("plate", "unknown_vehicle", f"Biển số {plate} chưa có trong đội xe.")
    if not v and not depot:
        raise RowError("plate", "required", "Cần plate hoặc depot_id")
    key = (kind, ref, plate or depot)
    if kind == "PURCHASE" and (ref in ctx["existing"] or ref in ctx["seen"]):
        raise RowError("invoice_reference", "duplicate_invoice", f"Hóa đơn {ref} đã nhập; bỏ qua bản trùng.")
    if key in ctx["seen_keys"]:
        raise RowError("invoice_reference", "duplicate_row", "Dòng trùng trong tệp")
    ctx["seen"].add(ref)
    ctx["seen_keys"].add(key)
    return EnergyTx(org_id=org.id, vehicle_id=v.id if v else None, depot_ref=depot, energy=ft, kind=kind, tx_date=d, period=d.strftime("%Y-%m"),
                    quantity=str(qty), unit=unit, reference=ref)


def _row_electricity(db, org, row, ctx):
    d = parse_date(req(row, "transaction_date"), "transaction_date")
    kwh = parse_dec(req(row, "kwh"), "kwh")
    meter, charger = req(row, "meter_id"), req(row, "charger_id")
    plate = norm_plate(row.get("plate") or "")
    v = ctx["vehicles"].get(plate) if plate else None
    if plate and not v:
        raise RowError("plate", "unknown_vehicle", f"Biển số {plate} chưa có trong đội xe.")
    key = (meter, d.isoformat(), str(kwh), charger, plate)
    if key in ctx["existing"] or key in ctx["seen"]:
        raise RowError("meter_id", "duplicate_row", "Dòng điện sạc trùng (cùng đồng hồ, ngày, kWh, bộ sạc)")
    ctx["seen"].add(key)
    return EnergyTx(org_id=org.id, vehicle_id=v.id if v else None, depot_ref=meter, energy="ELECTRICITY", kind="CONSUMPTION" if v else "PURCHASE",
                    tx_date=d, period=d.strftime("%Y-%m"), quantity=str(kwh), unit="kWh", reference=charger, meter_id=meter)


def parse_coord(v: str, field: str, limit: int) -> Decimal:
    s = (v or "").strip().replace(",", ".")
    try:
        d = Decimal(s)
    except InvalidOperation:
        raise RowError(field, "not_a_number", f"{field}: không phải số ({v})")
    if not s or abs(d) > limit:
        raise RowError(field, "out_of_range", f"{field}: phải trong khoảng ±{limit}")
    return d


def _row_gps(db, org, row, ctx):
    dev = req(row, "device_id")
    ts = parse_dt(req(row, "timestamp"), "timestamp") - VN_OFFSET
    lat, lon = parse_coord(req(row, "latitude"), "latitude", 90), parse_coord(req(row, "longitude"), "longitude", 180)
    if lat == 0 and lon == 0:
        raise RowError("latitude", "null_island", "Tọa độ 0,0: thiết bị chưa bắt được vệ tinh, bỏ điểm này.")
    plate = norm_plate(row.get("plate") or "")
    if plate:
        v = ctx["vehicles"].get(plate)
        if not v:
            raise RowError("plate", "unknown_vehicle", f"Biển số {plate} chưa có trong đội xe.")
        known = ctx["devices"].get(dev)
        if known and known != v.id:
            raise RowError("plate", "device_remapped", f"Thiết bị {dev} đang gán cho xe khác; đổi gán thiết bị cần làm ở trang Đội xe.")
        ctx["devices"][dev] = v.id
    vid = ctx["devices"].get(dev)
    if not vid:
        raise RowError("plate", "unknown_device", f"Thiết bị {dev} chưa gán xe: thêm cột plate ở dòng đầu của thiết bị.")
    key = (dev, ts)
    if key in ctx["existing"] or key in ctx["seen"]:
        raise RowError("timestamp", "duplicate_point", f"Điểm trùng thời gian của thiết bị {dev}; đã bỏ.")
    ctx["seen"].add(key)
    sp = parse_dec(row["speed_kmh"], "speed_kmh") if row.get("speed_kmh") else None
    odo = parse_dec(row["odometer_km"], "odometer_km") if row.get("odometer_km") else None
    return GpsPoint(org_id=org.id, device_id=dev, vehicle_id=vid, ts=ts, period=(ts + VN_OFFSET).strftime("%Y-%m"), lat=str(lat), lon=str(lon),
                    speed_kmh=str(sp) if sp is not None else None, odometer_km=str(odo) if odo is not None else None)


def _row_subcontract(db, org, row, ctx):
    carrier, ref = req(row, "carrier_id"), req(row, "trip_ref")
    period = req(row, "service_period")
    try:
        datetime.strptime(period, "%Y-%m")
    except ValueError:
        raise RowError("service_period", "bad_period", "service_period phải dạng YYYY-MM")
    if (carrier, ref) in ctx["existing"] or (carrier, ref) in ctx["seen"]:
        raise RowError("trip_ref", "duplicate_trip", f"Chuyến thuê ngoài {ref} của {carrier} đã có; không ghi trùng.")
    km = parse_dec(req(row, "km"), "km", allow_zero=False)
    mass = parse_dec(req(row, "cargo_mass_t"), "cargo_mass_t", allow_zero=False)
    inten = parse_dec(row["intensity_gco2e_per_tkm"], "intensity_gco2e_per_tkm", allow_zero=False) if row.get("intensity_gco2e_per_tkm") else None
    src = (row.get("data_source") or ("CARRIER" if inten is not None else "NONE")).upper()
    if src not in ("CARRIER", "DEFAULT", "NONE"):
        raise RowError("data_source", "bad_data_source", "data_source phải là CARRIER, DEFAULT hoặc NONE")
    if src == "DEFAULT":
        raise RowError("data_source", "no_default_factor", "Chưa có cường độ mặc định đã duyệt cho Tier C; để trống hoặc dùng số nhà thầu cung cấp.")
    ctx["seen"].add((carrier, ref))
    return Subcontract(org_id=org.id, carrier_id=carrier, carrier_name=(row.get("carrier_name") or "")[:160], trip_ref=ref, period=period,
                       km=str(km), cargo_mass_t=str(mass), intensity_g_tkm=str(inten) if inten is not None else None, data_source=src)


ROW_HANDLERS = {"vehicles": _row_vehicles, "trips": _row_trips, "shipments": _row_shipments, "fuel": _row_fuel, "electricity": _row_electricity,
                "gps_points": _row_gps, "subcontracted_transport": _row_subcontract}
REVERT_MODELS = {"vehicles": Vehicle, "trips": TripLeg, "shipments": Shipment, "fuel": EnergyTx, "electricity": EnergyTx,
                 "gps_points": GpsPoint, "subcontracted_transport": Subcontract}


def _context(db: Session, org: Organization, template: str) -> dict:
    vehicles = _vehicle_map(db, org)
    ctx = {"vehicles": vehicles, "seen": set(), "seen_keys": set(), "existing": set()}
    if template == "trips":
        ctx["existing"] = {(t.trip_ref, t.leg_no) for t in db.scalars(select(TripLeg).where(TripLeg.org_id == org.id))}
    elif template == "shipments":
        ctx["existing"] = set(db.scalars(select(Shipment.waybill_ref).where(Shipment.org_id == org.id)))
        ctx["trips"] = set(db.scalars(select(TripLeg.trip_ref).where(TripLeg.org_id == org.id)))
    elif template == "fuel":
        ctx["existing"] = set(db.scalars(select(EnergyTx.reference).where(EnergyTx.org_id == org.id, EnergyTx.kind == "PURCHASE", EnergyTx.energy != "ELECTRICITY")))
    elif template == "electricity":
        plates = {v.id: v.plate for v in vehicles.values()}
        ctx["existing"] = {(e.meter_id, e.tx_date.isoformat(), e.quantity, e.reference, plates.get(e.vehicle_id, ""))
                           for e in db.scalars(select(EnergyTx).where(EnergyTx.org_id == org.id, EnergyTx.energy == "ELECTRICITY"))}
    elif template == "gps_points":
        pts = list(db.execute(select(GpsPoint.device_id, GpsPoint.ts, GpsPoint.vehicle_id).where(GpsPoint.org_id == org.id)))
        ctx["existing"] = {(d, t) for d, t, _ in pts}
        ctx["devices"] = {d: v for d, _, v in pts}
    elif template == "subcontracted_transport":
        ctx["existing"] = {tuple(r) for r in db.execute(select(Subcontract.carrier_id, Subcontract.trip_ref).where(Subcontract.org_id == org.id))}
    return ctx


def run_import(db: Session, org: Organization, template: str, filename: str, content: bytes) -> tuple[ImportJob, bool]:
    """Trả (job, đã_có_từ_trước)."""
    if template not in TEMPLATES:
        raise ApiError(422, "unknown_template", "Template không hợp lệ.")
    file_hash = sha256(content)
    old = db.scalar(select(ImportJob).where(ImportJob.org_id == org.id, ImportJob.template == template, ImportJob.file_hash == file_hash,
                                            ImportJob.status.in_(["COMPLETED", "COMPLETED_WITH_WARNINGS"])))
    if old:
        return old, True
    job = ImportJob(org_id=org.id, template=template, filename=filename[:255], file_hash=file_hash)
    db.add(job)
    db.flush()
    transition(job, "import_job", "SCANNING")
    try:
        scan(content, filename)
    except ApiError as e:
        transition(job, "import_job", "FAILED", e.detail["message"])
        job.errors = [{"row": 0, "field": "", "code": e.detail["code"], "message": e.detail["message"]}]
        audit(db, org.id, "import_failed", f"import:{job.id}", e.detail["message"], template=template)
        db.commit()
        return job, False
    raw_dir = settings.data_dir / "raw"
    raw_dir.mkdir(parents=True, exist_ok=True)
    ext = ".xlsx" if filename.lower().endswith(".xlsx") else ".csv"
    raw_path = raw_dir / f"{file_hash}{ext}"
    if not raw_path.exists():
        raw_path.write_bytes(content)  # raw bất biến: cùng hash thì không ghi lại

    transition(job, "import_job", "VALIDATING")
    header, rows = read_rows(content, filename)
    t = TEMPLATES[template]
    missing = [c for c in t["required"] if c not in header]
    if missing:
        transition(job, "import_job", "FAILED", "thiếu cột")
        job.errors = [{"row": 1, "field": ",".join(missing), "code": "missing_columns", "message": "Thiếu cột bắt buộc: " + ", ".join(missing)}]
        db.commit()
        return job, False

    transition(job, "import_job", "PROCESSING")
    ctx = _context(db, org, template)
    errors, created = [], 0
    for i, row in enumerate(rows, start=2):  # dòng 1 là tiêu đề
        try:
            obj = ROW_HANDLERS[template](db, org, row, ctx)
        except RowError as e:
            errors.append({"row": i, "field": e.field, "code": e.code, "message": e.message})
            continue
        obj.raw_hash = sha256(f"{file_hash}:{i}:".encode() + "|".join(row.get(c, "") for c in header).encode())
        obj.import_job_id = job.id
        db.add(obj)
        db.flush()
        if template == "vehicles":
            ctx["vehicles"][obj.plate] = obj
        created += 1
    job.counts = {"rows": len(rows), "created": created, "rejected": len(errors)}
    job.errors = errors
    transition(job, "import_job", "COMPLETED_WITH_WARNINGS" if errors else "COMPLETED")
    audit(db, org.id, "import", f"import:{job.id}", template=template, file_hash=file_hash, **job.counts)
    db.commit()
    return job, False


def revert_import(db: Session, org: Organization, job: ImportJob, reason: str) -> ImportJob:
    """Xóa bản ghi do job tạo. Xe đã có chuyến/nhiên liệu/GPS tham chiếu thì không xóa được (phải hoàn tác các lần nhập đó trước)."""
    if job.status not in ("COMPLETED", "COMPLETED_WITH_WARNINGS"):
        raise ApiError(409, "invalid_transition", f"Chỉ hoàn tác được lần nhập đã xong (đang là {job.status}).")
    model = REVERT_MODELS[job.template]
    rows = list(db.scalars(select(model).where(model.org_id == org.id, model.import_job_id == job.id)))
    if model is Vehicle and rows:
        ids = {v.id for v in rows}
        used = set()
        for m in (TripLeg, EnergyTx, GpsPoint):
            used |= set(db.scalars(select(m.vehicle_id).where(m.org_id == org.id, m.vehicle_id.in_(ids))))
        if used:
            plates = sorted(v.plate for v in rows if v.id in used)
            raise ApiError(409, "vehicle_in_use", "Xe đã có dữ liệu chuyến, nhiên liệu hoặc GPS; hoàn tác các lần nhập đó trước: " + ", ".join(plates), plates)
    for r in rows:
        db.delete(r)
    transition(job, "import_job", "REVERTED", reason)
    job.counts = {**job.counts, "reverted": len(rows)}
    audit(db, org.id, "import_revert", f"import:{job.id}", reason, template=job.template, deleted=len(rows))
    db.commit()
    return job


def errors_csv(job: ImportJob) -> str:
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["dong", "cot", "ma_loi", "noi_dung"])
    for e in job.errors:
        w.writerow([e["row"], e["field"], e["code"], e["message"]])
    return buf.getvalue()
