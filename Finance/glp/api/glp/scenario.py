"""Fleet Scenario Simulator (mục 3.8, màn hình 14). Thư viện thuần.

ΔE = E_baseline − E_scenario;  Δ% = ΔE / E_baseline × 100
Chỉ tính từ input người dùng nhập (GLP-022); thiếu input bắt buộc thì không chạy. Kết quả là KỊCH BẢN, có khoảng
theo độ bất định của suất tiêu hao, chỉ gồm phát thải vận hành (không gồm vòng đời sản xuất xe)."""
from decimal import Decimal

from .emissions import EngineError, ZERO, dec, num

REQUIRED = ["vehicles", "km_per_year", "diesel_l_per_100km", "ev_kwh_per_100km", "diesel_ef", "grid_ef", "capex_per_vehicle_vnd"]


def simulate(inp: dict) -> dict:
    missing = [k for k in REQUIRED if inp.get(k) in (None, "")]
    if missing:
        raise EngineError("missing_inputs", "Thiếu input bắt buộc: " + ", ".join(missing))
    n, km = dec(inp["vehicles"]), dec(inp["km_per_year"])
    l100, k100 = dec(inp["diesel_l_per_100km"]), dec(inp["ev_kwh_per_100km"])
    ef_d, ef_g = dec(inp["diesel_ef"]), dec(inp["grid_ef"])
    unc = dec(inp.get("uncertainty_pct") or 10) / 100
    if min(n, km, l100, k100, ef_d, ef_g) < 0 or n == 0:
        raise EngineError("bad_inputs", "Số xe phải lớn hơn 0 và các giá trị không âm")

    def run(l_factor: Decimal, k_factor: Decimal):
        base = n * km * l100 * l_factor / 100 * ef_d
        scen = n * km * k100 * k_factor / 100 * ef_g
        return base, scen

    base, scen = run(Decimal(1), Decimal(1))
    lo_base, hi_scen = run(1 - unc, 1 + unc)   # trường hợp giảm ít nhất
    hi_base, lo_scen = run(1 + unc, 1 - unc)   # trường hợp giảm nhiều nhất
    delta = base - scen
    capex = n * dec(inp["capex_per_vehicle_vnd"])
    t_per_year = delta / 1000
    return {
        "label": "KỊCH BẢN — không phải dự báo hay cam kết",
        "baseline_kgco2e_per_year": num(base, 1),
        "scenario_kgco2e_per_year": num(scen, 1),
        "delta_kgco2e_per_year": num(delta, 1),
        "delta_pct": num(delta * 100 / base, 1) if base else None,
        "delta_range_kgco2e": [num(lo_base - hi_scen, 1), num(hi_base - lo_scen, 1)],
        "capex_total_vnd": num(capex, 0),
        "capex_vnd_per_tco2e_year": num(capex / t_per_year, 0) if t_per_year > 0 else None,
        "assumptions": [
            f"{n} xe diesel thay bằng xe điện, mỗi xe {km} km/năm",
            f"Diesel {l100} L/100 km × {ef_d} kgCO2e/L; xe điện {k100} kWh/100 km × {ef_g} kgCO2e/kWh",
            f"Khoảng ±{num(unc * 100, 0)}% trên suất tiêu hao hai loại xe",
            "Suất tiêu hao lấy từ nhà sản xuất là ước tính; chỉ gồm phát thải vận hành, không gồm vòng đời sản xuất xe và pin",
        ],
    }
