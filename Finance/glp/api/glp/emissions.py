"""Bộ máy tính phát thải (mục 3.1, 3.2 của đặc tả GLP v1.1).

Thư viện thuần: không đọc cơ sở dữ liệu, không I/O, chỉ nhận snapshot (dict) và trả kết quả, để test tất định
và có thể tách ra khi xin SFC Certification. Mọi số dùng Decimal; trong code viết 1000 không dấu phân cách (G11).

Công thức:  E_kgCO2e = ActivityData × EF;  tkm = Σ_leg m_t × d_km;  I_gCO2e/tkm = E × 1000 / tkm  (tkm = 0 → None)

Quy tắc phân bổ của method glp-method-v1 (có phiên bản, đổi quy tắc = version mới):
  1. Phát thải của xe trong kỳ (Tier A/B/ước tính) chia cho các leg của xe theo vehicle-km, kể cả leg rỗng.
  2. Phát thải của chuyến = tổng các leg (leg rỗng ở lại trong chuyến, không bị loại).
  3. Phát thải chuyến chia cho vận đơn theo share of tkm; tổng phần chia luôn bằng tổng chuyến.
"""
from dataclasses import dataclass
from decimal import Decimal, ROUND_HALF_EVEN

D = Decimal
ZERO = D(0)
METHOD_VERSION = "glp-method-v1"


class EngineError(Exception):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code


def dec(x) -> Decimal:
    if isinstance(x, Decimal):
        return x
    if isinstance(x, float):
        raise TypeError("Không dùng float trong bộ máy tính; truyền chuỗi hoặc Decimal")
    return D(str(x))


def num(x: Decimal | None, places: int = 6) -> str | None:
    """Decimal → chuỗi cố định (không ký hiệu mũ), làm tròn half-even tới `places` chữ số."""
    if x is None:
        return None
    q = x.quantize(D(1).scaleb(-places), rounding=ROUND_HALF_EVEN)
    s = format(q.normalize(), "f")
    return "0" if s in ("-0", "") else s


def emissions(quantity: Decimal, ef: Decimal) -> Decimal:
    return dec(quantity) * dec(ef)


def tkm(mass_t: Decimal, km: Decimal) -> Decimal:
    return dec(mass_t) * dec(km)


def intensity(kg: Decimal, t_km: Decimal) -> Decimal | None:
    """gCO2e/tkm. tkm = 0 → None (hiển thị N/A), không chia cho 0 và không trả 0."""
    if dec(t_km) == ZERO:
        return None
    return dec(kg) * 1000 / dec(t_km)


def allocate(total: Decimal, weights: dict) -> dict:
    """Chia `total` theo trọng số. Tổng các phần luôn bằng đúng `total` (phần dư làm tròn dồn vào trọng số lớn nhất)."""
    total = dec(total)
    keys = [k for k, w in weights.items() if dec(w) > 0]
    s = sum((dec(weights[k]) for k in keys), ZERO)
    if not keys or s == ZERO:
        return {k: ZERO for k in weights}
    out = {k: ZERO for k in weights}
    for k in keys:
        out[k] = (total * dec(weights[k]) / s).quantize(D("0.000001"), rounding=ROUND_HALF_EVEN)
    biggest = max(keys, key=lambda k: dec(weights[k]))
    out[biggest] += total - sum(out.values(), ZERO)
    return out


def check_boundary(factors: list[dict]) -> None:
    """Chặn cộng trùng: một nguồn năng lượng đã có hệ số WTW thì không được cộng thêm WTT hay TTW (GLP-011)."""
    by_energy: dict[str, set] = {}
    for f in factors:
        by_energy.setdefault(f["energy"], set()).add(f["boundary"])
    for energy, bounds in by_energy.items():
        if "WTW" in bounds and bounds & {"WTT", "TTW"}:
            raise EngineError("boundary_double_count", f"{energy}: hệ số WTW đã gồm WTT và TTW, không được cộng thêm {sorted(bounds - {'WTW'})}")


@dataclass
class _Ship:
    waybill: str
    mass: Decimal
    drop_leg: int | None
    customer: str


def trip_legs_tkm(legs: list[dict], shipments: list[dict]) -> tuple[dict, dict]:
    """Khối lượng trên từng leg = hàng còn lại trên xe (giao tại drop_leg thì rời xe sau leg đó).
    Trả ({leg_no: (mass_t, tkm)}, {waybill: tkm})."""
    ships = [_Ship(s["waybill"], dec(s["mass_t"]), s.get("drop_leg"), s.get("customer") or "") for s in shipments]
    last = max((int(l["leg_no"]) for l in legs), default=1)
    per_leg, per_ship = {}, {s.waybill: ZERO for s in ships}
    for l in sorted(legs, key=lambda x: int(x["leg_no"])):
        n, km = int(l["leg_no"]), dec(l["km"])
        on_board = [] if l.get("is_empty") else [s for s in ships if n <= (s.drop_leg or last)]
        mass = sum((s.mass for s in on_board), ZERO)
        per_leg[n] = (mass, tkm(mass, km))
        for s in on_board:
            per_ship[s.waybill] += tkm(s.mass, km)
    return per_leg, per_ship


def calculate(snapshot: dict) -> dict:
    """Tính toàn bộ kết quả từ snapshot đã đóng băng. Cùng snapshot → cùng kết quả tới từng chữ số."""
    factors = snapshot["factors"]
    check_boundary(list(factors.values()))
    vehicles = {v["key"]: v for v in snapshot["vehicles"]}

    act_kg: dict[str, Decimal] = {}
    by_energy: dict[str, Decimal] = {}
    by_tier: dict[str, Decimal] = {}
    for a in snapshot["activities"]:
        f = factors.get(a["energy"])
        if not f:
            raise EngineError("missing_factor", f"Không có hệ số hợp lệ cho {a['energy']} trong kỳ {snapshot['period']}")
        kg = emissions(dec(a["quantity"]), dec(f["value"]))
        act_kg[a["vehicle_key"]] = act_kg.get(a["vehicle_key"], ZERO) + kg
        by_energy[a["energy"]] = by_energy.get(a["energy"], ZERO) + kg
        by_tier[a["tier"]] = by_tier.get(a["tier"], ZERO) + kg

    legs_by_vehicle: dict[str, list] = {}
    for l in snapshot["legs"]:
        legs_by_vehicle.setdefault(l["vehicle_key"], []).append(l)

    # 1. Phát thải xe → leg theo vehicle-km
    leg_kg: dict[tuple, Decimal] = {}
    vehicle_km: dict[str, Decimal] = {}
    for vk, legs in legs_by_vehicle.items():
        weights = {(l["trip_ref"], int(l["leg_no"])): dec(l["km"]) for l in legs}
        vehicle_km[vk] = sum(weights.values(), ZERO)
        leg_kg.update(allocate(act_kg.get(vk, ZERO), weights))

    # 2–3. Chuyến và vận đơn
    trips: dict[str, list] = {}
    for l in snapshot["legs"]:
        trips.setdefault(l["trip_ref"], []).append(l)
    ships_by_trip: dict[str, list] = {}
    for s in snapshot["shipments"]:
        ships_by_trip.setdefault(s["trip_ref"], []).append(s)

    trip_rows, ship_rows = [], []
    customers: dict[str, dict] = {}
    total_tkm = ZERO
    for ref in sorted(trips):
        legs = trips[ref]
        per_leg, per_ship = trip_legs_tkm(legs, ships_by_trip.get(ref, []))
        t_kg = sum((leg_kg.get((ref, int(l["leg_no"])), ZERO) for l in legs), ZERO)
        t_tkm = sum((v[1] for v in per_leg.values()), ZERO)
        t_km = sum((dec(l["km"]) for l in legs), ZERO)
        empty_km = sum((dec(l["km"]) for l in legs if l.get("is_empty")), ZERO)
        total_tkm += t_tkm
        vk = legs[0]["vehicle_key"]
        ordered = sorted(legs, key=lambda x: int(x["leg_no"]))
        stops = [ordered[0].get("origin") or ""] + [x.get("destination") or "" for x in ordered]
        route = " → ".join(s for i, s in enumerate(stops) if s and (i == 0 or s != stops[i - 1])) if all(stops) else ""
        trip_rows.append({"trip_ref": ref, "plate": vehicles[vk]["plate"], "legs": len(legs), "km": num(t_km), "empty_km": num(empty_km),
                          "route": route, "distance_sources": sorted({x.get("distance_source") or "" for x in legs} - {""}),
                          "tkm": num(t_tkm), "kgco2e": num(t_kg), "intensity": num(intensity(t_kg, t_tkm), 3)})
        shares = allocate(t_kg, per_ship) if t_tkm > 0 else {w: ZERO for w in per_ship}
        for s in ships_by_trip.get(ref, []):
            w = s["waybill"]
            ship_rows.append({"waybill": w, "trip_ref": ref, "customer": s.get("customer") or "", "mass_t": num(dec(s["mass_t"])),
                              "tkm": num(per_ship[w]), "kgco2e": num(shares[w]), "intensity": num(intensity(shares[w], per_ship[w]), 3)})
            c = customers.setdefault(s.get("customer") or "(không ghi khách hàng)", {"kg": ZERO, "tkm": ZERO})
            c["kg"] += shares[w]
            c["tkm"] += per_ship[w]

    total_kg = sum(act_kg.values(), ZERO)
    vehicle_rows = []
    for vk in sorted(set(act_kg) | set(legs_by_vehicle), key=lambda k: vehicles[k]["plate"]):
        v = vehicles[vk]
        v_tkm = sum((dec(r["tkm"]) for r in trip_rows if r["plate"] == v["plate"]), ZERO)
        a = next((x for x in snapshot["activities"] if x["vehicle_key"] == vk), None)
        vehicle_rows.append({"plate": v["plate"], "vehicle_type": v["vehicle_type"], "fuel_type": v["fuel_type"],
                             "km": num(vehicle_km.get(vk, ZERO)), "tkm": num(v_tkm), "kgco2e": num(act_kg.get(vk, ZERO)),
                             "intensity": num(intensity(act_kg.get(vk, ZERO), v_tkm), 3),
                             "kg_per_vkm": num(act_kg[vk] / vehicle_km[vk], 4) if vehicle_km.get(vk) and vk in act_kg else None,
                             "tier": a["tier"] if a else None, "quantity": a["quantity"] if a else None, "unit": a["unit"] if a else None})

    est_kg = by_tier.get("EST", ZERO)
    extra = {}
    if snapshot.get("subcontracted"):
        extra["subcontracted"] = subcontracted(snapshot["subcontracted"])
    return {
        "method_version": snapshot["method_version"],
        "boundary": snapshot.get("boundary", "ROAD_FREIGHT_WTW"),
        "total": {"kgco2e": num(total_kg), "tkm": num(total_tkm), "intensity": num(intensity(total_kg, total_tkm), 3),
                  "vehicle_km": num(sum(vehicle_km.values(), ZERO)),
                  "estimated_share_pct": num(est_kg * 100 / total_kg, 2) if total_kg else "0"},
        "by_vehicle": vehicle_rows,
        "by_trip": trip_rows,
        "by_shipment": ship_rows,
        "by_customer": [{"customer": k, "kgco2e": num(v["kg"]), "tkm": num(v["tkm"]), "intensity": num(intensity(v["kg"], v["tkm"]), 3)}
                        for k, v in sorted(customers.items())],
        "by_energy": [{"energy": k, "kgco2e": num(v)} for k, v in sorted(by_energy.items())],
        "by_tier": [{"tier": k, "kgco2e": num(v)} for k, v in sorted(by_tier.items())],
        "factors_used": {k: {kk: f[kk] for kk in ("code", "version", "value", "unit", "boundary", "is_test")} for k, f in factors.items()},
        **extra,
    }


def subcontracted(rows: list[dict]) -> dict:
    """Vận chuyển thuê ngoài (Scope 3 của doanh nghiệp): tkm = km × khối lượng; phát thải = tkm × cường độ nhà thầu / 1000.
    Báo cáo tách riêng, KHÔNG cộng vào tổng đội xe. Thiếu cường độ thì phát thải để trống, không ước tính."""
    out, tkm_all, kg_all, tkm_cov = [], ZERO, ZERO, ZERO
    for r in rows:
        t = dec(r["km"]) * dec(r["mass_t"])
        kg = t * dec(r["intensity_g_tkm"]) / 1000 if r.get("intensity_g_tkm") else None
        tkm_all += t
        if kg is not None:
            kg_all += kg
            tkm_cov += t
        out.append({"carrier_id": r["carrier_id"], "carrier_name": r.get("carrier_name") or "", "trip_ref": r["trip_ref"], "km": num(dec(r["km"])),
                    "mass_t": num(dec(r["mass_t"])), "tkm": num(t), "intensity": r.get("intensity_g_tkm"), "kgco2e": num(kg) if kg is not None else None,
                    "data_source": r.get("data_source") or "NONE"})
    return {"rows": out, "tkm": num(tkm_all), "kgco2e": num(kg_all), "covered_tkm_pct": num(tkm_cov * 100 / tkm_all, 1) if tkm_all else "0",
            "note": "Phần thuê ngoài, tách riêng, không cộng vào tổng đội xe tự vận hành."}


def stock_consumption(opening: Decimal, purchases: list[Decimal], closing: Decimal) -> Decimal:
    """Tiêu thụ = tồn đầu + mua − tồn cuối. Hóa đơn mua một mình không phải lượng tiêu thụ."""
    used = dec(opening) + sum((dec(p) for p in purchases), ZERO) - dec(closing)
    if used < 0:
        raise EngineError("negative_consumption", "Tồn cuối lớn hơn tồn đầu cộng lượng mua: kiểm tra lại số liệu tồn")
    return used
