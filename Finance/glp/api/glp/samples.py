"""Bộ dữ liệu mẫu cho một nhà xe hư cấu: 6 tháng, kết thúc ở tháng trước.

Tháng gần nhất cố ý chứa lỗi để minh họa các ca nghiệm thu (xem chú thích từng dòng); 5 tháng trước là dữ liệu sạch,
khác nhau theo hệ số mùa vụ, để dashboard có xu hướng. Dòng của tháng gần nhất luôn đứng đầu mỗi tệp."""
import csv
import io
from datetime import date, timedelta

ORG = {"legal_name": "Công ty TNHH Vận tải Mẫu Xanh (dữ liệu mẫu)", "tax_id": "0319999999"}
ORDER = ["vehicles", "trips", "shipments", "fuel", "electricity", "gps_points", "subcontracted_transport"]
SEASON = [0.93, 1.06, 0.97, 1.09, 1.02]  # hệ số tiêu hao 5 tháng trước, cũ → mới

# (trip, xe, [(km, rỗng?, điểm đi, điểm đến, nguồn km)], [(vận đơn, tấn, khách hàng, giao tại leg)])
BASE_TRIPS = [
    ("T101", "51C-100.01", [("250", 0, "TP.HCM", "Phan Thiết", "ODO"), ("250", 1, "Phan Thiết", "TP.HCM", "ODO")], [("1011", "12", "Khách hàng A", "")]),
    ("T102", "51C-100.01", [("120", 0, "TP.HCM", "Vĩnh Long", "GPS"), ("90", 0, "Vĩnh Long", "Sóc Trăng", "GPS"), ("60", 0, "Sóc Trăng", "Bạc Liêu", "GPS")],
     [("1021", "4", "Khách hàng B", "1"), ("1022", "3", "Khách hàng A", "2"), ("1023", "2", "Khách hàng C", "")]),
    ("T103", "51C-100.01", [("300", 0, "TP.HCM", "Đà Lạt", "ODO")], [("1031", "14", "Khách hàng C", "")]),
    ("T201", "51C-100.02", [("700", 0, "TP.HCM", "Quy Nhơn", "ODO")], [("2011", "13", "Khách hàng A", "")]),
    ("T202", "51C-100.02", [("700", 0, "Quy Nhơn", "TP.HCM", "ODO")], [("2021", "11.5", "Khách hàng B", "")]),
    ("T301", "51C-100.03", [("250", 0, "Cảng Cát Lái", "Bảo Lộc", "ODO")], [("3011", "25", "Khách hàng B", "")]),
    ("T401", "51D-200.01", [("80", 0, "TP.HCM", "Long An", "GPS")], [("4011", "1.8", "Khách hàng D", "")]),
    ("T402", "51D-200.01", [("95", 0, "TP.HCM", "Tây Ninh", "GPS")], [("4021", "2", "Khách hàng D", "")]),
    ("T403", "51D-200.01", [("60", 0, "TP.HCM", "Bình Dương", "GPS")], [("4031", "1.5", "Khách hàng A", "")]),
    ("T501", "51D-200.02", [("70", 0, "TP.HCM", "Đồng Nai", "GPS")], [("5011", "1.5", "Khách hàng D", "")]),
    ("T502", "51D-200.02", [("85", 0, "TP.HCM", "Bà Rịa", "GPS")], [("5021", "1.2", "Khách hàng A", "")]),
    ("T601", "51D-200.03", [("180", 0, "TP.HCM", "Cần Thơ", "ODO")], [("6011", "6", "Khách hàng B", "")]),
    ("T602", "51D-200.03", [("150", 0, "TP.HCM", "Vũng Tàu", "ODO")], [("6021", "5.5", "Khách hàng C", "")]),
]
DAYS = {"T101": 2, "T102": 5, "T103": 9, "T201": 3, "T202": 12, "T301": 7, "T401": 4, "T402": 8, "T403": 15, "T501": 6, "T502": 13, "T601": 10, "T602": 18}
# Suất tiêu hao gốc (L hoặc kWh / 100 km) cho các tháng sạch
BASE_RATE = {"51C-100.01": 32, "51C-100.02": 32, "51C-100.03": 36, "51D-200.02": 40, "51D-200.03": 24}


def months(today: date | None = None, n: int = 6) -> list[str]:
    t = (today or date.today()).replace(day=1)
    out = []
    for _ in range(n):
        t = (t - timedelta(days=1)).replace(day=1)
        out.append(t.strftime("%Y-%m"))
    return out[::-1]  # cũ → mới


def sample_period(today: date | None = None) -> str:
    return months(today)[-1]


def _csv(header, rows) -> bytes:
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(header)
    w.writerows(rows)
    return buf.getvalue().encode("utf-8")


def _when(p: str, day: int, hm: str) -> str:
    return f"{p}-{day:02d} {hm}"


def _leg_rows(p: str, prefix: str, overrides: dict | None = None):
    rows = []
    for trip, plate, legs, _ in BASE_TRIPS:
        d = DAYS[trip]
        for i, (km, empty, a, b, src) in enumerate(legs, start=1):
            if overrides and (trip, i) in overrides:
                src = overrides[(trip, i)]
            start, end = 6 + 3 * (i - 1), 6 + 3 * i
            rows.append([f"{prefix}{trip}", plate, _when(p, d, f"{start:02d}:00"), _when(p, d, f"{end:02d}:00"), km, src, str(i), str(empty), a, b])
    return rows


def _clean_month(p: str, k: int, f: float):
    """Một tháng dữ liệu sạch: mọi xe diesel có log cấp phát, xe điện có kWh theo xe, mọi leg có hàng đều có vận đơn."""
    pre = f"M{p.replace('-', '')}-"
    trips = _leg_rows(p, pre)
    ships, fuel, elec = [], [], []
    for trip, plate, legs, sh in BASE_TRIPS:
        for w, t, cust, drop in sh:
            ships.append([f"W{pre}{w}", f"{pre}{trip}", t, "t", cust, drop, ""])
    km_by = {}
    for trip, plate, legs, _ in BASE_TRIPS:
        km_by[plate] = km_by.get(plate, 0) + sum(int(x[0]) for x in legs)
    for j, (plate, rate) in enumerate(BASE_RATE.items()):
        qty = round(km_by[plate] * rate * f / 100, 1)
        if plate == "51D-200.02":
            elec.append([f"M-01", f"{p}-20", str(qty), "CH-01", plate])
        else:
            fuel.append([f"{p}-25", "DIESEL", str(qty), "L", f"CP{pre}{j}", plate, "", "CONSUMPTION"])
    return trips, ships, fuel, elec


# GPS mẫu tháng gần nhất: (thiết bị, xe, [(chuyến, km GPS)]). 51D-200.02 khớp km khai báo; 51D-200.01 có T403 GPS 110 km
# so với 60 km khai báo (lệch trên 15% → GPS_DISTANCE_GAP) và một điểm nhảy vô lý (GPS_SUSPECT).
GPS = [("GPS-201", "51D-200.01", [("T401", 80), ("T402", 95), ("T403", 110)]), ("GPS-202", "51D-200.02", [("T501", 70), ("T502", 85)])]
DEPOT = (10.8231, 106.6297)  # tọa độ hư cấu gần TP.HCM


def _gps_rows(p: str):
    """Đi thẳng về phía đông nửa quãng rồi quay về, mỗi điểm cách 5 km, 5 phút (60 km/h)."""
    import math

    km_per_deg = 111.32 * math.cos(math.radians(DEPOT[0]))
    rows = []
    for dev, plate, trips in GPS:
        first = True
        for trip, km in trips:
            n = km // 10  # số bước 5 km mỗi chiều
            path = list(range(n + 1)) + list(range(n - 1, -1, -1))
            for i, k in enumerate(path):
                mins = 6 * 60 + 5 * i
                lon = DEPOT[1] + (5 * k + (km % 10) / 2 * (k == n)) / km_per_deg
                rows.append([dev, f"{p}-{DAYS[trip]:02d} {mins // 60:02d}:{mins % 60:02d}:00", f"{DEPOT[0]:.5f}", f"{lon:.5f}", plate if first else "", "60", "", "ON"])
                first = False
            if trip == "T402":  # một điểm nhảy sang Hà Nội trong 1 phút: bị đánh dấu nghi ngờ, không cộng km
                rows.append([dev, f"{p}-{DAYS[trip]:02d} 09:01:00", "21.02850", "105.85420", "", "", "", "ON"])
    return rows


def files(today: date | None = None) -> dict[str, bytes]:
    ms = months(today)
    p = ms[-1]
    vehicles = _csv(["plate", "vehicle_type", "payload_t", "fuel_type", "year", "ownership", "rate_per_100km"], [
        ["51C-100.01", "TRUCK_HEAVY", "15", "DIESEL", "2020", "OWNED", ""],       # Tier A: log cấp phát
        ["51C-100.02", "TRUCK_HEAVY", "15", "DIESEL", "2019", "OWNED", ""],       # Tier A: đối soát tồn (ví dụ 5)
        ["51C-100.03", "TRACTOR", "30", "DIESEL", "2018", "LEASED", ""],          # GLP-027: 400 L / 250 km
        ["51D-200.01", "TRUCK_LIGHT", "2.4", "DIESEL", "2022", "OWNED", "14"],    # Tier B: suất tiêu hao đã xác thực
        ["51D-200.02", "TRUCK_LIGHT", "2.4", "ELECTRIC", "2024", "OWNED", ""],    # xe điện, kWh đo theo xe
        ["51D-200.03", "TRUCK_MEDIUM", "8", "DIESEL", "2017", "OWNED", ""],       # chỉ có hóa đơn mua → thiếu số liệu
        ["51C-100.01", "TRUCK_HEAVY", "15", "DIESEL", "2020", "OWNED", ""],       # GLP-001: biển số trùng
    ])
    # Tháng gần nhất: T202 đo bằng bản đồ (ROUTE_ESTIMATE); T403 thiếu vận đơn; các lỗi khác ở shipments/fuel
    trips_rows = _leg_rows(p, "", {("T202", 1): "MAP"})
    ship_rows = [
        ["W-1011", "T101", "12", "t", "Khách hàng A", "", ""],
        ["W-1021", "T102", "4000", "kg", "Khách hàng B", "1", ""],   # GLP-007: kg đổi sang tấn, giữ giá trị gốc
        ["W-1022", "T102", "3", "t", "Khách hàng A", "2", ""],
        ["W-1023", "T102", "2", "t", "Khách hàng C", "", ""],
        ["W-1031", "T103", "14", "t", "Khách hàng C", "", ""],
        ["W-2011", "T201", "13", "t", "Khách hàng A", "", ""],
        ["W-2021", "T202", "11500", "kg", "Khách hàng B", "", "hóa chất công nghiệp"],  # GLP-023
        ["W-3011", "T301", "25", "t", "Khách hàng B", "", ""],
        ["W-4011", "T401", "1.8", "t", "Khách hàng D", "", ""],
        ["W-4021", "T402", "2", "t", "Khách hàng D", "", ""],
        ["W-5011", "T501", "1.5", "t", "Khách hàng D", "", ""],
        ["W-5021", "T502", "1.2", "t", "Khách hàng A", "", ""],
        ["W-6011", "T601", "6", "t", "Khách hàng B", "", ""],
        ["W-6021", "T602", "5.5", "t", "Khách hàng C", "", ""],
        ["W-9999", "T999", "3", "t", "Khách hàng A", "", ""],         # chuyến không tồn tại → lỗi theo dòng
    ]
    fuel_rows = [
        [f"{p}-02", "DIESEL", "120", "L", "CP-0101", "51C-100.01", "", "CONSUMPTION"],
        [f"{p}-05", "DIESEL", "110", "L", "CP-0102", "51C-100.01", "", "CONSUMPTION"],
        [f"{p}-09", "DIESEL", "112", "L", "CP-0103", "51C-100.01", "", "CONSUMPTION"],
        [f"{p}-01", "DIESEL", "80", "L", "TON-DAU", "51C-100.02", "", "STOCK_OPEN"],    # ví dụ 5: 80 + 500 − 130 = 450 L
        [f"{p}-03", "DIESEL", "300", "L", "HD-1001", "51C-100.02", "", "PURCHASE"],
        [f"{p}-12", "DIESEL", "200", "L", "HD-1002", "51C-100.02", "", "PURCHASE"],
        [f"{p}-12", "DIESEL", "200", "L", "HD-1002", "51C-100.02", "", "PURCHASE"],    # GLP-005: hóa đơn nhập hai lần
        [f"{p}-28", "DIESEL", "130", "L", "TON-CUOI", "51C-100.02", "", "STOCK_CLOSE"],
        [f"{p}-07", "DIESEL", "400", "L", "CP-0301", "51C-100.03", "", "CONSUMPTION"],  # GLP-027
        [f"{p}-10", "DIESEL", "120", "L", "HD-1003", "51D-200.03", "", "PURCHASE"],    # chỉ có hóa đơn mua
        [f"{p}-01", "DIESEL", "1000", "L", "HD-9001", "", "KHO-THU-DUC", "PURCHASE"],  # GLP-006: mua về bồn depot
    ]
    elec_rows = [
        ["M-01", f"{p}-06", "30", "CH-01", "51D-200.02"],
        ["M-01", f"{p}-13", "38", "CH-01", "51D-200.02"],
        ["M-02", f"{p}-20", "200", "CH-02", ""],   # điện sạc không đo theo xe → giữ ở depot
    ]
    for k, (m, f) in enumerate(zip(ms[:-1], SEASON)):
        t, s, fu, el = _clean_month(m, k, f)
        trips_rows += t
        ship_rows += s
        fuel_rows += fu
        elec_rows += el
    return {
        "vehicles": vehicles,
        "trips": _csv(["trip_id", "plate", "start_time", "end_time", "distance_km", "distance_source", "leg_no", "is_empty", "origin", "destination"], trips_rows),
        "shipments": _csv(["waybill_id", "trip_id", "cargo_mass", "cargo_mass_unit", "customer", "drop_leg", "cargo_type"], ship_rows),
        "fuel": _csv(["transaction_date", "fuel_type", "quantity", "unit", "invoice_reference", "plate", "depot_id", "kind"], fuel_rows),
        "electricity": _csv(["meter_id", "transaction_date", "kwh", "charger_id", "plate"], elec_rows),
        "gps_points": _csv(["device_id", "timestamp", "latitude", "longitude", "plate", "speed_kmh", "odometer_km", "ignition_status"], _gps_rows(p)),
        "subcontracted_transport": _csv(["carrier_id", "trip_ref", "service_period", "km", "cargo_mass_t", "carrier_name", "intensity_gco2e_per_tkm", "data_source"], [
            ["NT-01", "TN-001", p, "320", "8", "Vận tải Đối tác Bắc Nam (mẫu)", "95", "CARRIER"],
            ["NT-01", "TN-002", p, "410", "10", "Vận tải Đối tác Bắc Nam (mẫu)", "88", "CARRIER"],
            ["NT-02", "TN-003", p, "150", "4", "Xe ghép Miền Tây (mẫu)", "", ""],  # không có cường độ → chỉ báo cáo tkm
        ]),
    }
