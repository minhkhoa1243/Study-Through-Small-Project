"""Quy tắc nghiệp vụ thuần (mục 3 và 5.13 của Đặc tả). Không đụng cơ sở dữ liệu, không gọi mô hình:
mọi phép tính và kết luận đủ hay chưa đủ điều kiện do mã quyết định."""
from dataclasses import dataclass

THRESHOLDS = {"household": 3, "micro": 6, "small": 6, "medium": 12, "large": 18}
LEVEL_ORDER = {"self": 0, "auto": 1, "verified": 2}

# Ngành thuộc nhóm thương mại, dịch vụ khi phân loại quy mô; còn lại là nông, lâm, thuỷ sản, công nghiệp, xây dựng.
SERVICE_INDUSTRIES = {"trade", "services", "logistics", "hospitality", "it"}


def suggest_size(legal_type: str, industry: str, employees: int, revenue: float, capital: float) -> str:
    """Đề xuất nhóm quy mô. Ngưỡng theo cách phân loại doanh nghiệp nhỏ và vừa của Nghị định 80/2021/NĐ-CP
    (doanh thu và nguồn vốn tính bằng tỷ đồng). Đây là đề xuất; người dùng sửa được."""
    if legal_type == "household":
        return "household"
    service = industry in SERVICE_INDUSTRIES
    tiers = (
        [("micro", 10, 10, 3), ("small", 50, 100, 50), ("medium", 100, 300, 100)]
        if service
        else [("micro", 10, 3, 3), ("small", 100, 50, 20), ("medium", 200, 200, 100)]
    )
    for name, max_emp, max_rev, max_cap in tiers:
        if employees <= max_emp and (revenue <= max_rev or capital <= max_cap):
            return name
    return "large"


def threshold_for(size_group: str) -> int:
    return THRESHOLDS.get(size_group, 18)


@dataclass(frozen=True)
class Item:
    id: int
    grp: str  # E | S | G
    kind: str  # mandatory | voluntary
    status: str | None  # pass | fail | missing | na | review | None (chưa chấm)
    level: str = "self"


def _score(mand_pass: int, mand_total: int, vol_pass: int, threshold: int, exempt: bool, wm: float, wv: float) -> float:
    mand = mand_pass / mand_total if mand_total else 1.0
    vol = 1.0 if exempt or threshold <= 0 else min(1.0, vol_pass / threshold)
    return wm * mand + wv * vol


def evaluate(items: list[Item], threshold: int, exempt: bool = False, wm: float = 60, wv: float = 40) -> dict:
    """items = tiêu chí bắt buộc áp dụng + tiêu chí tự nguyện đã chọn."""
    applicable = [i for i in items if i.status != "na"]
    mand = [i for i in applicable if i.kind == "mandatory"]
    vol = [i for i in applicable if i.kind == "voluntary"]
    mand_pass = sum(i.status == "pass" for i in mand)
    vol_pass = sum(i.status == "pass" for i in vol)
    total = _score(mand_pass, len(mand), vol_pass, threshold, exempt, wm, wv)

    groups = {}
    for g in "ESG":
        in_g = [i for i in applicable if i.grp == g]
        passed = sum(i.status == "pass" for i in in_g)
        groups[g] = {"pass": passed, "total": len(in_g), "score": round(100 * passed / len(in_g)) if in_g else 0}

    vol_groups = {i.grp for i in vol}
    missing_groups = [g for g in "ESG" if g not in vol_groups]
    c1 = mand_pass == len(mand)
    c2 = exempt or vol_pass >= threshold
    c3 = not missing_groups

    gains = {}
    for i in applicable:
        if i.status == "pass":
            continue
        after = _score(
            mand_pass + (i.kind == "mandatory"), len(mand), vol_pass + (i.kind == "voluntary"), threshold, exempt, wm, wv
        )
        gains[i.id] = round(after - total, 1)

    mand_levels = [LEVEL_ORDER.get(i.level, 0) for i in mand]
    level_rank = min(mand_levels) if mand_levels else 0
    level = next(k for k, v in LEVEL_ORDER.items() if v == level_rank)

    return {
        "score": round(total),
        "score_exact": round(total, 2),
        "groups": groups,
        "mandatory": {"pass": mand_pass, "total": len(mand)},
        "voluntary": {"pass": vol_pass, "selected": len(vol), "threshold": threshold, "exempt": exempt},
        "conditions": {"mandatory_all_pass": c1, "voluntary_threshold": c2, "groups_covered": c3},
        "missing_groups": missing_groups,
        "eligible": c1 and c2 and c3,
        "gains": gains,
        "level": level,
    }


def refund_rate(days_before: float, early_rate: float = 0.8) -> float:
    """Tỷ lệ hoàn phí khi doanh nghiệp huỷ lịch. days_before = số ngày từ lúc huỷ đến ngày hẹn.
    Trong 2 ngày: không hoàn. Trên 2 đến 7 ngày: 50%. Sớm hơn 7 ngày: early_rate (cấu hình, chưa chốt)."""
    if days_before <= 2:
        return 0.0
    if days_before <= 7:
        return 0.5
    return early_rate
