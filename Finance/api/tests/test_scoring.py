from app import scoring
from app.scoring import Item


def items(mand_pass, mand_total, vol_pass, vol_total, groups="ESG"):
    out = [Item(i, "ESG"[i % 3], "mandatory", "pass" if i < mand_pass else "fail") for i in range(mand_total)]
    out += [Item(100 + i, groups[i % len(groups)], "voluntary", "pass" if i < vol_pass else "missing") for i in range(vol_total)]
    return out


def test_spec_example_72_points():
    r = scoring.evaluate(items(9, 11, 7, 9), threshold=12)
    assert r["score"] == 72
    assert not r["eligible"]


def test_high_score_never_offsets_a_failed_mandatory():
    r = scoring.evaluate(items(10, 11, 12, 12), threshold=12)
    assert r["score"] == 95 and not r["eligible"]
    assert r["conditions"] == {"mandatory_all_pass": False, "voluntary_threshold": True, "groups_covered": True}


def test_eligible_needs_all_three_conditions():
    assert scoring.evaluate(items(11, 11, 12, 12), 12)["eligible"]
    assert not scoring.evaluate(items(11, 11, 11, 12), 12)["eligible"]
    r = scoring.evaluate(items(11, 11, 12, 12, groups="ES"), 12)  # thiếu nhóm G
    assert not r["eligible"] and r["missing_groups"] == ["G"] and r["score"] == 100


def test_international_standard_exempts_threshold():
    r = scoring.evaluate(items(11, 11, 3, 3), threshold=18, exempt=True)
    assert r["eligible"] and r["score"] == 100


def test_na_criteria_are_excluded_and_gain_is_reported():
    its = [Item(1, "E", "mandatory", "na"), Item(2, "S", "mandatory", "pass"), Item(3, "G", "mandatory", "fail"),
           Item(4, "E", "voluntary", "pass"), Item(5, "S", "voluntary", "review"), Item(6, "G", "voluntary", "pass")]
    r = scoring.evaluate(its, threshold=3)
    assert r["mandatory"] == {"pass": 1, "total": 2}
    assert r["score"] == round(60 * 0.5 + 40 * 2 / 3)
    assert r["gains"][3] == 30.0 and round(r["gains"][5], 1) == 13.3 and 4 not in r["gains"]


def test_dossier_level_is_lowest_mandatory_level():
    its = [Item(1, "E", "mandatory", "pass", "verified"), Item(2, "S", "mandatory", "pass", "auto"), Item(3, "G", "voluntary", "pass", "self")]
    assert scoring.evaluate(its, 1)["level"] == "auto"


def test_thresholds_by_size():
    assert [scoring.threshold_for(s) for s in ("household", "micro", "small", "medium", "large")] == [3, 6, 6, 12, 18]


def test_size_suggestion():
    assert scoring.suggest_size("household", "trade", 3, 1, 1) == "household"
    assert scoring.suggest_size("company", "manufacturing", 8, 2, 2) == "micro"
    assert scoring.suggest_size("company", "manufacturing", 80, 40, 15) == "small"
    assert scoring.suggest_size("company", "manufacturing", 150, 120, 60) == "medium"
    assert scoring.suggest_size("company", "manufacturing", 500, 900, 400) == "large"
    assert scoring.suggest_size("company", "trade", 80, 200, 80) == "medium"


def test_refund_boundaries():
    assert scoring.refund_rate(0) == 0 and scoring.refund_rate(2) == 0
    assert scoring.refund_rate(3) == 0.5 and scoring.refund_rate(7) == 0.5
    assert scoring.refund_rate(8) == 0.8 and scoring.refund_rate(8, 0.9) == 0.9
