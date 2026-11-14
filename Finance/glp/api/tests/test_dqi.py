"""dqi_v1: luôn trong 0–100; thêm lỗi không bao giờ làm DQI tăng; cùng input cho cùng kết quả (bước 6)."""
from decimal import Decimal as D

from hypothesis import given, strategies as st

from glp.dqi import compute

rec = st.fixed_dictionaries({
    "kg": st.integers(min_value=1, max_value=10**6),
    "completeness": st.sampled_from(["0", "0.5", "1"]),
    "plausible": st.booleans(),
    "traceable": st.sampled_from(["0", "1"]),
    "timely": st.sampled_from(["0", "1"]),
    "tier": st.sampled_from(["A", "B", "C", "EST"]),
})


@given(st.lists(rec, min_size=1, max_size=20))
def test_dqi_in_range_and_deterministic(records):
    r = compute(records)
    assert D(0) <= D(r["dqi"]) <= D(100)
    assert compute(records) == r


@given(st.lists(rec, min_size=1, max_size=20), st.integers(min_value=0, max_value=19))
def test_adding_an_error_never_raises_dqi(records, i):
    i %= len(records)
    worse = [dict(r) for r in records]
    worse[i]["plausible"] = False
    worse[i]["completeness"] = "0"
    assert D(compute(worse)["dqi"]) <= D(compute(records)["dqi"])


def test_heavier_record_weighs_more():
    good = {"completeness": "1", "plausible": True, "traceable": "1", "timely": "1", "tier": "A"}
    bad = {"completeness": "0", "plausible": False, "traceable": "0", "timely": "0", "tier": "EST"}
    assert compute([{**good, "kg": 100}, {**bad, "kg": 900}])["dqi"] == "10"
    assert compute([{**good, "kg": 900}, {**bad, "kg": 100}])["dqi"] == "90"
    assert compute([])["dqi"] is None
