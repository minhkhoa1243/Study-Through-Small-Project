"""Data Quality Index dqi_v1 (mục 3.3). Thư viện thuần, không I/O.

DQI = 0.25·S_đầy_đủ + 0.20·S_hợp_lý + 0.20·S_truy_xuất + 0.10·S_kịp_thời + 0.25·S_đối_soát
Mỗi thành phần là trung bình có trọng số theo kgCO2e mà bản ghi đóng góp (lỗi ở xe phát thải lớn kéo DQI xuống mạnh hơn).
Trọng số, điểm tier và ngưỡng là dữ liệu có phiên bản (DQI_METHODS); đổi công thức = version mới, không sửa báo cáo cũ."""
from decimal import Decimal

from .emissions import ZERO, dec, num

DQI_METHODS = {
    "dqi_v1": {
        "weights": {"completeness": 25, "plausibility": 20, "traceability": 20, "timeliness": 10, "reconciliation": 25},
        "tier_scores": {"A": 100, "B": 60, "C": 30, "EST": 0},
        "thresholds": {"normal": 80, "warning": 60},
        "timeliness_days": 30,  # N ngày sau khi hết kỳ (D-12: Product Owner chốt)
        "status": "Đề xuất trong đặc tả v1.1, chờ Product Owner duyệt (D-12)",
    }
}
LABELS = {"completeness": "Đầy đủ", "plausibility": "Hợp lý", "traceability": "Truy xuất", "timeliness": "Kịp thời", "reconciliation": "Đối soát"}


def compute(records: list[dict], version: str = "dqi_v1") -> dict:
    """records: [{kg, completeness 0..1, plausible bool, traceable 0..1, timely 0..1, tier}]"""
    m = DQI_METHODS[version]
    total = sum((dec(r["kg"]) for r in records), ZERO)
    if total == ZERO:
        return {"version": version, "dqi": None, "components": {k: None for k in m["weights"]}, "band": None}

    def avg(score) -> Decimal:
        return sum((dec(r["kg"]) * score(r) for r in records), ZERO) / total

    comp = {
        "completeness": avg(lambda r: dec(r["completeness"]) * 100),
        "plausibility": avg(lambda r: D100 if r["plausible"] else ZERO),
        "traceability": avg(lambda r: dec(r["traceable"]) * 100),
        "timeliness": avg(lambda r: dec(r["timely"]) * 100),
        "reconciliation": avg(lambda r: dec(m["tier_scores"][r["tier"]])),
    }
    dqi = sum((dec(m["weights"][k]) * v for k, v in comp.items()), ZERO) / 100
    t = m["thresholds"]
    band = "normal" if dqi >= t["normal"] else "warning" if dqi >= t["warning"] else "low"
    return {"version": version, "dqi": num(dqi, 1), "components": {k: num(v, 1) for k, v in comp.items()}, "band": band}


D100 = Decimal(100)
