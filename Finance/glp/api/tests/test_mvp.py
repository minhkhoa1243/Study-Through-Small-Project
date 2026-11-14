"""Phần MVP: vai trò và đăng nhập nhanh cho tester, maker-checker hệ số, hoàn tác lần nhập, GPS và vận chuyển thuê ngoài."""
import hashlib

from glp import samples
from glp.config import settings
from glp.main import _FAILS

V = "/api/v1"
CODE = "kiem-thu-ma-admin-dai-24-ky-tu"


def upload(c, template, body: str, name="t.csv"):
    return c.post(f"{V}/imports", data={"template": template}, files={"file": (name, body.encode(), "text/csv")})


def admin(c, monkeypatch):
    monkeypatch.setattr(settings, "tester_admin_code_sha256", hashlib.sha256(CODE.encode()).hexdigest())
    r = c.post(f"{V}/auth/tester", json={"role": "ADMIN", "code": CODE})
    assert r.status_code == 200, r.text
    return r.json()["me"]


def test_default_guest_is_owner_and_viewer_cannot_write(client):
    me = client.get(f"{V}/auth/me").json()
    assert me["role"] == "OWNER" and not me["tester"]
    org = client.get(f"{V}/org").json()
    r = client.post(f"{V}/auth/tester", json={"role": "VIEWER"})
    assert r.json()["me"]["role"] == "VIEWER" and r.json()["id"] == org["id"]  # cùng tổ chức, vai trò mới
    assert client.get(f"{V}/periods").status_code == 200
    r = upload(client, "vehicles", "plate,vehicle_type,payload_t,fuel_type\n51C-1,VAN,1,DIESEL\n")
    assert r.status_code == 403 and r.json()["code"] == "forbidden_role"
    assert client.post(f"{V}/assistant/ask", json={"question": "DQI là gì"}).status_code == 200
    assert client.post(f"{V}/auth/logout").json()["me"]["role"] == "OWNER"


def test_analyst_cannot_publish(client):
    client.post(f"{V}/samples/load", json={"full": True})
    rep = client.get(f"{V}/reports").json()[0]
    client.post(f"{V}/auth/tester", json={"role": "ANALYST"})
    assert client.post(f"{V}/reports/{rep['id']}/submit").status_code == 200
    r = client.post(f"{V}/reports/{rep['id']}/publish")
    assert r.status_code == 403 and r.json()["code"] == "forbidden_role"


def test_admin_code_hash_and_rate_limit(client, monkeypatch):
    _FAILS.clear()
    monkeypatch.setattr(settings, "tester_admin_code_sha256", "")
    assert client.post(f"{V}/auth/tester", json={"role": "ADMIN", "code": CODE}).json()["code"] == "admin_disabled"
    monkeypatch.setattr(settings, "tester_admin_code_sha256", hashlib.sha256(CODE.encode()).hexdigest())
    for _ in range(5):
        assert client.post(f"{V}/auth/tester", json={"role": "ADMIN", "code": "sai"}).json()["code"] == "bad_code"
    r = client.post(f"{V}/auth/tester", json={"role": "ADMIN", "code": CODE})
    assert r.status_code == 429  # khóa 15 phút sau 5 lần sai, kể cả khi lần sau nhập đúng
    _FAILS.clear()
    me = client.post(f"{V}/auth/tester", json={"role": "ADMIN", "code": CODE}).json()["me"]
    assert me["role"] == "ADMIN"
    acts = [e["action"] for e in client.get(f"{V}/audit").json()["events"]]
    assert "tester_login" in acts and "tester_login_failed" in acts


def test_factor_maker_checker_unblocks_publish(client, monkeypatch):
    client.post(f"{V}/samples/load", json={"full": True})
    assert client.post(f"{V}/factors", json={}).status_code in (401, 403, 422)
    r = client.post(f"{V}/factors", json={"code": "X-DIESEL", "energy": "DIESEL", "value": "3", "unit": "kgCO2e/L", "boundary": "WTW",
                                          "valid_from": "2020-01-01", "source": "Nguồn kiểm thử đủ dài"})
    assert r.status_code == 403  # Owner không quản trị hệ số
    maker = admin(client, monkeypatch)
    body = {"energy": "DIESEL", "value": "3,15", "unit": "kgCO2e/L", "boundary": "WTW", "valid_from": "2020-01-01",
            "source": "Hệ số kiểm thử WTW cho diesel (giả định trong test)"}
    f = client.post(f"{V}/factors", json={**body, "code": "QA-DIESEL-WTW"}).json()
    assert f["status"] == "DRAFT" and f["value"] == "3.15" and f["created_by"] == maker["actor"] and f["issues"] == []
    r = client.post(f"{V}/factors/{f['id']}/approve")
    assert r.status_code == 409 and r.json()["code"] == "maker_checker"
    ttw = client.post(f"{V}/factors", json={**body, "code": "QA-DIESEL-TTW", "boundary": "TTW"}).json()
    f2 = client.post(f"{V}/factors", json={**body, "code": "QA-ELEC", "energy": "ELECTRICITY", "unit": "kgCO2e/kWh", "value": "0.7"}).json()
    checker = admin(client, monkeypatch)  # phiên Admin mới = người dùng khác
    assert checker["actor"] != maker["actor"]
    r = client.post(f"{V}/factors/{ttw['id']}/approve")
    assert r.status_code == 409 and r.json()["code"] == "factor_invalid"
    for x in (f, f2):
        ok = client.post(f"{V}/factors/{x['id']}/approve").json()
        assert ok["status"] == "APPROVED" and ok["approved_by"] == checker["actor"]
    client.post(f"{V}/auth/logout")  # về Owner
    period = samples.sample_period()
    run = client.post(f"{V}/calculation-runs", json={"period": period}).json()
    assert not run["uses_test_factors"] and "QA-DIESEL-WTW v1" in run["factor_set_version"]
    rep = client.post(f"{V}/reports", json={"run_id": run["id"], "note": "Hệ số thật"}).json()
    client.post(f"{V}/reports/{rep['id']}/submit")
    assert client.post(f"{V}/reports/{rep['id']}/publish").json()["status"] == "PUBLISHED"
    # dọn: ngừng dùng để các test khác vẫn chạy với hệ số TEST
    admin(client, monkeypatch)
    for x in (f, f2):
        assert client.post(f"{V}/factors/{x['id']}/retire", json={"reason": "Dọn sau kiểm thử"}).json()["status"] == "RETIRED"


def test_revert_import(client):
    v = upload(client, "vehicles", "plate,vehicle_type,payload_t,fuel_type,rate_per_100km\n51C-777.01,VAN,1,DIESEL,10\n").json()
    t = upload(client, "trips", "trip_id,plate,start_time,end_time,distance_km,distance_source\nR1,51C-777.01,2026-03-01 08:00,2026-03-01 10:00,100,ODO\n").json()
    assert client.get(f"{V}/periods").json()[0]["legs"] == 1
    r = client.post(f"{V}/imports/{v['id']}/revert", json={"reason": "Nhập nhầm tệp"})
    assert r.status_code == 409 and r.json()["code"] == "vehicle_in_use"
    assert client.post(f"{V}/imports/{t['id']}/revert", json={"reason": "x"}).status_code == 422
    r = client.post(f"{V}/imports/{t['id']}/revert", json={"reason": "Nhập nhầm tệp"}).json()
    assert r["status"] == "REVERTED" and r["counts"]["reverted"] == 1
    assert client.get(f"{V}/periods").json() == []
    assert client.post(f"{V}/imports/{t['id']}/revert", json={"reason": "Nhập nhầm tệp"}).status_code == 409
    assert client.post(f"{V}/imports/{v['id']}/revert", json={"reason": "Nhập nhầm tệp"}).json()["status"] == "REVERTED"
    # nhập lại đúng tệp sau khi hoàn tác thì ghi mới, không trả job cũ
    again = upload(client, "vehicles", "plate,vehicle_type,payload_t,fuel_type,rate_per_100km\n51C-777.01,VAN,1,DIESEL,10\n").json()
    assert not again["reused"] and again["counts"]["created"] == 1


def test_gps_reconciliation_and_subcontract(client):
    r = client.post(f"{V}/samples/load", json={"full": True}).json()
    period = r["period"]
    q = client.get(f"{V}/periods/{period}/quality").json()
    rules = {e["rule_code"]: e for e in q["exceptions"]}
    assert "GPS_DISTANCE_GAP" in rules and "51D-200.01" in rules["GPS_DISTANCE_GAP"]["target"]
    assert "GPS_SUSPECT" in rules and "SUBCON_NO_INTENSITY" in rules
    gps = {a["plate"]: a["gps_km"] for a in q["activities"]}
    assert abs(float(gps["51D-200.02"]) - 155) < 2 and abs(float(gps["51D-200.01"]) - 285) < 2
    bad = upload(client, "gps_points", "device_id,timestamp,latitude,longitude\nNEW-DEV,2026-03-01 08:00,10.1,106.1\nD2,2026-03-01 08:00,0,0\n").json()
    assert {e["code"] for e in bad["errors"]} == {"unknown_device", "null_island"}

    run = client.get(f"{V}/calculation-runs/{r['run_id']}").json()
    sub = run["results"]["subcontracted"]
    # 320×8 + 410×10 + 150×4 = 7260 tkm; phát thải chỉ với 2 chuyến có cường độ: 2560×95 + 4100×88 = 604 kg
    assert sub["tkm"] == "7260" and sub["kgco2e"] == "604" and sub["covered_tkm_pct"] == "91.7"
    assert run["results"]["total"]["kgco2e"] == "3941.65"  # không cộng vào tổng đội xe
    assert run["reproducible"]
    html = client.get(f"{V}/reports/{r['report_id']}/export?format=html").text
    assert "thuê ngoài" in html.lower()


def test_actor_recorded_in_audit_and_transitions(client):
    client.post(f"{V}/auth/tester", json={"role": "ANALYST"})
    me = client.get(f"{V}/auth/me").json()
    job = upload(client, "vehicles", "plate,vehicle_type,payload_t,fuel_type\n51C-888.01,VAN,1,DIESEL\n").json()
    assert job["events"][-1]["actor"] == me["actor"]
