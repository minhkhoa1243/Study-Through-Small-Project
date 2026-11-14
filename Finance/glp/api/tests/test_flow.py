"""Luồng nhập → đối soát → DQI → tính → báo cáo trên bộ dữ liệu mẫu, và các ca nghiệm thu GLP-xxx thuộc phạm vi demo."""
import io
import zipfile

from fastapi.testclient import TestClient

from glp import samples
from glp.main import app

V = "/api/v1"


def upload(c, template, content: bytes, name=None):
    r = c.post(f"{V}/imports", data={"template": template}, files={"file": (name or f"{template}.csv", content, "text/csv")})
    assert r.status_code == 200, r.text
    return r.json()


def load(c):
    r = c.post(f"{V}/samples/load", json={"full": False})
    assert r.status_code == 200, r.text
    return r.json()


def by_code(jobs, template):
    return next(j for j in jobs["imports"] if j["template"] == template)


def test_import_row_errors_and_duplicates(client):
    out = load(client)
    v, f, s = by_code(out, "vehicles"), by_code(out, "fuel"), by_code(out, "shipments")
    assert v["status"] == "COMPLETED_WITH_WARNINGS" and v["counts"] == {"rows": 7, "created": 6, "rejected": 1}
    assert v["errors"][0]["code"] == "duplicate_plate"                       # GLP-001
    assert [e["code"] for e in f["errors"]] == ["duplicate_invoice"]         # GLP-005
    assert s["errors"][0]["code"] == "unknown_trip" and s["errors"][0]["row"] == 16
    # Import lại đúng tệp: không ghi trùng
    again = upload(client, "trips", samples.files()["trips"], "trips.csv")
    assert again["reused"] is True
    assert "dong,cot,ma_loi" in client.get(f"{V}/imports/{s['id']}/errors.csv").text


def test_units_multidrop_and_empty_legs(client):
    out = load(client)
    ops = client.get(f"{V}/periods/{out['period']}/operations").json()
    t102 = next(t for t in ops["trips"] if t["trip_ref"] == "T102")
    assert [l["mass_t"] for l in t102["legs"]] == ["9", "5", "2"]            # GLP-008: khối lượng còn lại
    w = next(s for s in t102["shipments"] if s["waybill"] == "W-1021")
    assert w["mass_t"] == "4.000" and w["original"] == "4000 kg"             # GLP-007
    t101 = next(t for t in ops["trips"] if t["trip_ref"] == "T101")
    assert t101["legs"][1]["is_empty"] and t101["legs"][1]["tkm"] == "0"     # GLP-009
    a2 = next(a for a in ops["activities"] if a["plate"] == "51C-100.02")
    assert a2["quantity"] == "450" and a2["tier"] == "A"                     # ví dụ 5: 80 + 500 − 130


def test_quality_blocks_until_resolved_then_run_and_report(client):
    out = load(client)
    p = out["period"]
    q = client.get(f"{V}/periods/{p}/quality").json()
    rules = {e["rule_code"] for e in q["exceptions"]}
    assert {"RATE_OUT_OF_BAND", "NO_ACTIVITY", "MASS_MISSING", "UNASSIGNED_FUEL", "SPECIAL_CARGO"} <= rules  # GLP-027, 006, 023
    assert q["state"] == "NEEDS_DATA" and q["blockers"] == 3
    r = client.post(f"{V}/calculation-runs", json={"period": p})
    assert r.status_code == 409 and r.json()["code"] == "blockers_open"
    unassigned = next(e for e in q["exceptions"] if e["rule_code"] == "UNASSIGNED_FUEL")
    assert unassigned["severity"] == "INFO" and "không chia đều" in unassigned["message"]

    for e in q["exceptions"]:
        if e["severity"] == "HIGH":
            assert client.post(f"{V}/quality/exceptions/{e['id']}/resolve", json={"action": e["actions"][0], "reason": "ngắn"}).status_code == 422
            assert client.post(f"{V}/quality/exceptions/{e['id']}/resolve", json={"action": e["actions"][0], "reason": "Đã kiểm tra với đội xe"}).status_code == 200
    q = client.get(f"{V}/periods/{p}/quality").json()
    assert q["state"] == "DATA_READY"

    run = client.post(f"{V}/calculation-runs", json={"period": p}).json()
    assert run["status"] == "COMPLETED" and run["uses_test_factors"]
    detail = client.get(f"{V}/calculation-runs/{run['id']}").json()
    assert detail["reproducible"] is True
    est = next(v for v in detail["results"]["by_vehicle"] if v["plate"] == "51D-200.03")
    assert est["tier"] == "EST" and float(detail["results"]["total"]["estimated_share_pct"]) > 0
    dq = detail["dqi"]
    assert 0 < float(dq["dqi"]) < 100 and float(dq["components"]["plausibility"]) < 100  # GLP-027 kéo Hợp lý xuống

    rep = client.post(f"{V}/reports", json={"run_id": run["id"]}).json()
    assert rep["version"] == 1 and rep["status"] == "DRAFT"
    assert client.post(f"{V}/reports/{rep['id']}/submit").json()["status"] == "REVIEW"
    pub = client.post(f"{V}/reports/{rep['id']}/publish")
    assert pub.status_code == 409 and pub.json()["code"] == "test_factors"     # hệ số TEST chặn phát hành

    csv_r = client.get(f"{V}/reports/{rep['id']}/export?format=csv")
    assert csv_r.headers["x-content-sha256"] and "TEST / ILLUSTRATIVE ONLY" in csv_r.content.decode("utf-8-sig")
    html = client.get(f"{V}/reports/{rep['id']}/export?format=html").text
    assert "chứng nhận" not in html.lower() and "đạt chuẩn glec" not in html.lower()  # bước 8: quét chuỗi
    assert "trung bình ngành" in html  # GLP-024: nói rõ không có benchmark

    # Đính chính: run mới + version mới, bản cũ SUPERSEDED (GLP-021)
    run2 = client.post(f"{V}/calculation-runs", json={"period": p}).json()
    rep2 = client.post(f"{V}/reports", json={"run_id": run2["id"], "note": "Đính chính"}).json()
    reps = {r["version"]: r["status"] for r in client.get(f"{V}/reports?period={p}").json()}
    assert rep2["version"] == 2 and reps == {1: "SUPERSEDED", 2: "DRAFT"}
    assert run2["snapshot_hash"] == run["snapshot_hash"] and run2["result_hash"] == run["result_hash"]  # tất định

    pack = client.get(f"{V}/reports/{rep2['id']}/readiness-pack.zip")
    names = zipfile.ZipFile(io.BytesIO(pack.content)).namelist()
    assert "08-manifest.json" in names and "07-doi-chieu-du-an-xanh.md" in names and len({n[:2] for n in names}) == 8  # 8 phần; phần 3 có cả CSV và PDF
    text = b"".join(zipfile.ZipFile(io.BytesIO(pack.content)).read(n) for n in names if n.endswith((".md", ".json"))).decode()
    assert "đủ điều kiện vay" not in text


def test_one_click_full_sample(client):
    out = client.post(f"{V}/samples/load", json={"full": True}).json()
    assert out["run_id"] and out["report_id"]
    d = client.get(f"{V}/dashboard").json()
    assert d["latest"]["total"]["kgco2e"] and d["latest"]["improvement_plan"] and d["report"]["version"] == 1
    assert [t["period"] for t in d["trend"]] == samples.months() and d["latest"]["period"] == out["period"]
    t101 = next(t for t in d["latest"]["results"]["by_trip"] if t["trip_ref"] == "T101")
    assert t101["route"] == "TP.HCM → Phan Thiết → TP.HCM" and t101["distance_sources"] == ["ODO"]
    again = client.post(f"{V}/samples/load", json={"full": True}).json()  # bấm lại: không sinh thêm phiên bản
    assert "report_id" not in again and len(client.get(f"{V}/reports").json()) == 6


def test_tenant_isolation(client):  # GLP-014
    out = client.post(f"{V}/samples/load", json={"full": True}).json()
    other = TestClient(app)
    other.post(f"{V}/session")
    assert other.get(f"{V}/calculation-runs/{out['run_id']}").status_code == 404
    assert other.get(f"{V}/reports/{out['report_id']}/export?format=csv").status_code == 404
    assert other.get(f"{V}/vehicles").json() == []
    assert TestClient(app).get(f"{V}/vehicles").status_code == 401
    events = client.get(f"{V}/audit").json()
    assert events["chain_ok"] is True


def test_upload_guards(client):
    r = upload(client, "vehicles", b"X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*", "v.csv")
    assert r["status"] == "FAILED" and r["errors"][0]["code"] == "malware_found"
    r = upload(client, "vehicles", b"plate,vehicle_type\n51C-1,VAN\n")
    assert r["status"] == "FAILED" and r["errors"][0]["code"] == "missing_columns"
    bad = client.post(f"{V}/imports", data={"template": "vehicles"}, files={"file": ("x.xlsm", b"PK..", "application/octet-stream")}).json()
    assert bad["status"] == "FAILED" and bad["errors"][0]["code"] == "bad_file_type"


def test_scenario_uses_only_inputs(client):  # GLP-022
    r = client.post(f"{V}/scenario", json={"vehicles": "3", "km_per_year": "60000", "diesel_l_per_100km": "30", "ev_kwh_per_100km": "120",
                                          "diesel_ef": "3.00", "grid_ef": "0.65", "capex_per_vehicle_vnd": "2500000000"}).json()
    assert r["baseline_kgco2e_per_year"] == "162000" and r["scenario_kgco2e_per_year"] == "140400" and r["delta_pct"] == "13.3"
    assert "KỊCH BẢN" in r["label"]
    missing = client.post(f"{V}/scenario", json={"vehicles": "3"})
    assert missing.status_code == 422 and missing.json()["code"] == "missing_inputs"


def test_golden_endpoint_and_assistant(client):
    g = client.get(f"{V}/golden").json()
    assert len(g) == 6 and all(x["ok"] for x in g), g
    a = client.post(f"{V}/assistant/ask", json={"question": "DQI được tính thế nào?"}).json()
    assert a["grounded"] and "0,25" in a["answer"] and "AI" in a["ai_notice"]
    n = client.post(f"{V}/assistant/ask", json={"question": "Giá vàng hôm nay bao nhiêu?"}).json()
    assert not n["grounded"] and "chưa có nguồn xác minh" in n["answer"].lower()
