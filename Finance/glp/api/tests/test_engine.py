"""Bộ ví dụ chuẩn mục 3.2 (hệ số minh họa diesel 3,00 kgCO2e/L; điện 0,65 kgCO2e/kWh) và các ca GLP-011, GLP-012."""
from decimal import Decimal as D

import pytest
from hypothesis import given, strategies as st

from glp import emissions as E

DIESEL = {"code": "TEST-DIESEL", "version": 1, "energy": "DIESEL", "value": "3.00", "unit": "kgCO2e/L", "boundary": "WTW", "is_test": True}
ELEC = {"code": "TEST-ELEC", "version": 1, "energy": "ELECTRICITY", "value": "0.65", "unit": "kgCO2e/kWh", "boundary": "WTW", "is_test": True}


def snap(activities, legs, shipments, factors=None, fuel="DIESEL"):
    return {"period": "2026-10", "method_version": E.METHOD_VERSION, "factors": factors or {"DIESEL": DIESEL, "ELECTRICITY": ELEC},
            "vehicles": [{"key": "v1", "plate": "51C-000.01", "vehicle_type": "TRUCK_HEAVY", "fuel_type": fuel, "payload_t": "25"}],
            "activities": activities, "legs": legs, "shipments": shipments}


def act(q, energy="DIESEL", unit="L"):
    return [{"vehicle_key": "v1", "energy": energy, "quantity": str(q), "unit": unit, "tier": "A"}]


def test_example_1_one_diesel_trip():
    r = E.calculate(snap(act(80), [{"trip_ref": "T1", "leg_no": 1, "vehicle_key": "v1", "km": "250"}],
                         [{"waybill": "W1", "trip_ref": "T1", "mass_t": "20"}]))["total"]
    assert (r["tkm"], r["kgco2e"], r["intensity"]) == ("5000", "240", "48")


def test_example_2_three_shipments_share_of_tkm():
    out = E.allocate(D(900), {"a": D(6000), "b": D(5000), "c": D(4000)})
    assert out == {"a": D(360), "b": D(300), "c": D(240)} and sum(out.values()) == D(900)


def test_example_3_empty_leg_keeps_emissions():
    legs = [{"trip_ref": "T1", "leg_no": 1, "vehicle_key": "v1", "km": "200"},
            {"trip_ref": "T1", "leg_no": 2, "vehicle_key": "v1", "km": "80", "is_empty": True}]
    r = E.calculate(snap(act(90), legs, [{"waybill": "W1", "trip_ref": "T1", "mass_t": "10", "drop_leg": 1}]))
    assert (r["total"]["tkm"], r["total"]["kgco2e"], r["total"]["intensity"]) == ("2000", "270", "135")
    assert r["by_shipment"][0]["kgco2e"] == "270"  # phát thải leg rỗng ở lại với hàng của chuyến


def test_example_4_electric_vehicle_is_not_zero():
    r = E.calculate(snap(act(240, "ELECTRICITY", "kWh"), [{"trip_ref": "T1", "leg_no": 1, "vehicle_key": "v1", "km": "300"}],
                         [{"waybill": "W1", "trip_ref": "T1", "mass_t": "20"}], fuel="ELECTRIC"))["total"]
    assert (r["kgco2e"], r["tkm"], r["intensity"]) == ("156", "6000", "26")


def test_example_5_stock_reconciliation():
    used = E.stock_consumption(D(80), [D(500)], D(130))
    assert used == D(450)
    r = E.calculate(snap(act(used), [{"trip_ref": "T1", "leg_no": 1, "vehicle_key": "v1", "km": "1000"}],
                         [{"waybill": "W1", "trip_ref": "T1", "mass_t": "20"}]))["total"]
    assert (r["kgco2e"], r["tkm"], r["intensity"]) == ("1350", "20000", "67.5")


def test_example_6_zero_tkm_gives_na_intensity():  # GLP-012
    r = E.calculate(snap(act(30), [{"trip_ref": "T1", "leg_no": 1, "vehicle_key": "v1", "km": "100", "is_empty": True}], []))
    assert r["total"]["kgco2e"] == "90" and r["total"]["intensity"] is None and r["by_trip"][0]["intensity"] is None


def test_multi_drop_uses_remaining_mass():  # GLP-008
    legs = [{"trip_ref": "T1", "leg_no": n, "vehicle_key": "v1", "km": "100"} for n in (1, 2, 3)]
    ships = [{"waybill": "A", "trip_ref": "T1", "mass_t": "6", "drop_leg": 1}, {"waybill": "B", "trip_ref": "T1", "mass_t": "4", "drop_leg": 2},
             {"waybill": "C", "trip_ref": "T1", "mass_t": "2"}]
    per_leg, per_ship = E.trip_legs_tkm(legs, ships)
    assert [per_leg[n][0] for n in (1, 2, 3)] == [D(12), D(6), D(2)]
    assert per_ship == {"A": D(600), "B": D(800), "C": D(600)}


def test_wtw_plus_wtt_is_blocked():  # GLP-011
    with pytest.raises(E.EngineError) as e:
        E.check_boundary([DIESEL, {**DIESEL, "code": "X", "boundary": "WTT"}])
    assert e.value.code == "boundary_double_count"


def test_missing_factor_blocks():  # GLP-010
    with pytest.raises(E.EngineError) as e:
        E.calculate(snap(act(10), [], [], factors={"ELECTRICITY": ELEC}))
    assert e.value.code == "missing_factor"


def test_float_is_refused():
    with pytest.raises(TypeError):
        E.dec(0.1)


@given(st.decimals(min_value=0, max_value=10**7, places=3), st.lists(st.integers(min_value=0, max_value=10**6), min_size=1, max_size=12))
def test_allocation_always_sums_to_total(total, ws):
    out = E.allocate(total, {i: D(w) for i, w in enumerate(ws)})
    if any(ws):
        assert sum(out.values()) == total


def test_same_snapshot_same_result():
    s = snap(act(80), [{"trip_ref": "T1", "leg_no": 1, "vehicle_key": "v1", "km": "250"}], [{"waybill": "W1", "trip_ref": "T1", "mass_t": "20"}])
    assert E.calculate(s) == E.calculate(s)
