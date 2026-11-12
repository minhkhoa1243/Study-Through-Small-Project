"""Đi trọn luồng A–H phía máy chủ trên bộ hồ sơ mẫu, kèm các ca kiểm về thanh toán, phân quyền và mã hồ sơ."""
import io
import json
import zipfile
from datetime import date, timedelta

import pytest

from app import jobs, payments, samples
from app.config import settings
from app.db import SessionLocal
from app.models import Booking, DossierCode, Slot, User
from conftest import client_for

S = {}


def upload(c, aid, paths, **data):
    files = [("files", (p.name, p.read_bytes(), "application/pdf")) for p in paths]
    r = c.post(f"/api/assessments/{aid}/documents", files=files, data={k: str(v) for k, v in data.items()})
    assert r.status_code == 200, r.text
    return r.json()


def webhook(c, payload, sig=None):
    raw = json.dumps(payload).encode()
    return c.post("/api/payments/webhook", content=raw, headers={"x-signature": payments.sign(raw) if sig is None else sig})


def test_requires_login_and_terms():
    from fastapi.testclient import TestClient
    from app.main import app

    assert TestClient(app).get("/api/me").status_code == 401
    c = client_for("khongdongy@example.com")
    assert c.post("/api/me/onboarding", json={"accept_terms": False, "role": "business"}).status_code == 422
    assert c.get("/api/assessments").status_code == 403  # chưa có vai trò


def test_company_and_threshold():
    c = S["biz"] = client_for("chu@vidu.example", "business")
    r = c.put("/api/company", json=samples.COMPANY)
    assert r.status_code == 200, r.text
    assert r.json()["size_group"] == "medium" and r.json()["threshold"] == 12
    sug = {f["id"]: f["suggested"] for f in c.post("/api/assessments", json={"period": "Năm 2026"}).json() and c.get("/api/assessments/1").json()["framework_options"]}
    assert sug == {"cbam": True, "glec": True, "ghg": True, "reporting": True}


def test_selection_counter_and_groups():
    c = S["biz"]
    a = c.get("/api/assessments/1").json()
    by_code = {x["code"]: x["id"] for x in a["criteria"]}
    S["ids"] = by_code
    r = c.put("/api/assessments/1/selection", json={"selected": [by_code[k] for k in samples.SELECTED], "frameworks": ["ghg", "bogus"]})
    assert len(r.json()["selected"]) == 9 and r.json()["frameworks"] == ["ghg"]
    assert len(r.json()["in_scope"]) == 20


def test_upload_rules(sample_files):
    c = S["biz"]
    out = upload(c, 1, sample_files["main"] + sample_files["scan"])
    assert len(out["saved"]) == 18 and not out["rejected"]
    again = upload(c, 1, sample_files["main"][:1])
    assert again["rejected"] == [{"filename": sample_files["main"][0].name, "reason": "duplicate"}]
    bad = c.post("/api/assessments/1/documents", files=[("files", ("virus.exe", b"MZ", "application/octet-stream")), ("files", ("rong.pdf", b"", "application/pdf"))])
    assert {x["reason"] for x in bad.json()["rejected"]} == {"bad_type", "empty"}


def test_basic_check_is_free_and_only_says_enough_or_missing():
    c = S["biz"]
    assert c.post("/api/assessments/1/basic-check").status_code == 200
    assert jobs.run_pending() == 1
    a = c.get("/api/assessments/1").json()
    assert a["status"] == "basic" and a["summary"] is None and a["results"] == {}
    assert (a["basic_result"]["enough"], a["basic_result"]["missing"]) == (18, 2)
    missing = {k for k, v in a["basic_result"]["items"].items() if v == "missing"}
    assert missing == {str(S["ids"]["M-S4"]), str(S["ids"]["V-G1"])}
    assert c.get("/api/assessments/1/report.pdf").status_code == 409


def test_payment_only_valid_transfer_opens_service():
    c = S["biz"]
    order = c.post("/api/assessments/1/deep-check").json()
    assert order["status"] == "pending" and c.get("/api/assessments/1").json()["status"] == "awaiting_payment"
    memo = f"{order['code']} thanh toan"
    assert webhook(c, {"txn_id": "T1", "amount": order["amount"], "memo": memo}, sig="sai").status_code == 401
    assert webhook(c, {"txn_id": "T2", "amount": order["amount"] - 1, "memo": memo}).json()["outcome"] == "amount_mismatch"
    assert webhook(c, {"txn_id": "T3", "amount": order["amount"], "memo": "ESGKHONGCO1"}).json()["outcome"] == "order_not_found"
    assert c.get(f"/api/orders/{order['code']}").json()["status"] == "pending"
    assert jobs.run_pending() == 0
    ok = webhook(c, {"txn_id": "T4", "amount": order["amount"], "memo": memo})
    assert ok.json() == {"ok": True, "outcome": "accepted"}
    assert webhook(c, {"txn_id": "T4", "amount": order["amount"], "memo": memo}).json()["outcome"] == "duplicate"
    assert webhook(c, {"txn_id": "T5", "amount": order["amount"], "memo": memo}).json()["outcome"] == "order_not_pending"
    assert jobs.run_pending() == 1  # chỉ một lần chạy được mở
    assert c.get(f"/api/orders/{order['code']}/receipt.pdf").content[:4] == b"%PDF"


def test_deep_result_matches_expected_answer_key():
    c = S["biz"]
    a = c.get("/api/assessments/1").json()
    ids, res, s = S["ids"], a["results"], a["summary"]
    status = lambda code: res[str(ids[code])]["status"]  # noqa: E731
    assert a["status"] == "deep_done"
    assert status("M-E2") == "fail" and "hết thời hạn" in res[str(ids["M-E2"])]["reason"]["vi"]
    assert status("M-S4") == "missing" and status("V-G1") == "missing" and status("V-E1") == "review"
    passed = [k for k in ids if str(ids[k]) in res and status(k) == "pass"]
    assert len(passed) == 16 and all(res[str(ids[k])]["level"] == "auto" for k in passed)
    assert s["mandatory"] == {"pass": 9, "total": 11} and s["voluntary"]["pass"] == 7 and s["voluntary"]["threshold"] == 12
    assert s["score"] == 72 and not s["eligible"] and s["level"] == "self"
    ev = res[str(ids["M-E1"])]["evidence"][0]
    assert ev["page"] == 1 and "tác động môi trường" in ev["excerpt"]
    assert res[str(ids["M-E1"])]["fields"]["doc_number"] == "1234/QD-UBND"
    first = a["suggestions"]["first"]
    assert {first[0]["criterion_id"], first[1]["criterion_id"]} == {ids["M-E2"], ids["M-S4"]} and first[0]["gain"] == 5.5
    assert c.get("/api/assessments/1/report.pdf").content[:4] == b"%PDF"


def test_supplement_then_paid_rerun(sample_files):
    c = S["biz"]
    upload(c, 1, sample_files["extra"])
    assert c.post("/api/assessments/1/basic-check").status_code == 200 and jobs.run_pending() == 1
    assert c.get("/api/assessments/1").json()["basic_result"]["missing"] == 0
    assert c.get("/api/assessments/1").json()["summary"]["score"] == 72  # chưa trả phí thì AI chưa chấm lại
    order = c.post("/api/assessments/1/deep-check").json()
    assert c.post(f"/api/dev/pay/{order['code']}").json()["ok"] and jobs.run_pending() == 1
    s = c.get("/api/assessments/1").json()["summary"]
    assert s["mandatory"]["pass"] == 11 and s["voluntary"]["pass"] == 8 and s["score"] == 87 and not s["eligible"]
    assert len([o for o in c.get("/api/orders").json() if o["status"] == "paid"]) == 2


def test_other_accounts_cannot_read():
    other = client_for("nguoi-khac@example.com", "business")
    other.put("/api/company", json={**samples.COMPANY, "name": "Công ty Khác", "tax_code": "0399999999"})
    code = S["biz"].get("/api/orders").json()[0]["code"]
    for url in ("/api/assessments/1", "/api/documents/1/file", f"/api/orders/{code}", "/api/assessments/1/report.pdf"):
        assert other.get(url).status_code == 404, url
    assert other.post("/api/assessments/1/basic-check").status_code == 404
    assert other.post("/api/assessments/1/codes", json={"recipient_email": "x@nganhang.example", "confirm_personal_data": True}).status_code == 404
    assert other.delete("/api/documents/1").status_code == 404
    assert other.get("/api/admin/stats").status_code == 403
    assert other.get("/api/verifier/bookings").status_code == 403
    assert other.get("/api/assistant/history?assessment_id=1").json() == []
    assert other.post("/api/assistant/ask", json={"question": "Tôi cần bổ sung gì?", "assessment_id": 1}).status_code == 404


def test_verifier_must_be_approved_and_assigned():
    v = S["newv"] = client_for("cv-moi@example.com", "verifier")
    assert v.get("/api/me").json()["user"]["verifier_status"] == "pending"
    assert v.get("/api/verifier/bookings").json() == [] and v.get("/api/verifier/bookings/1").status_code == 403
    admin = S["admin"] = client_for("admin@example.com", admin=True)
    assert client_for("khong-phai-admin@example.com").post("/api/auth/dev-login", json={"email": "x@example.com", "admin": True}).status_code == 403
    uid = next(u["id"] for u in admin.get("/api/admin/verifiers").json() if u["email"] == "cv-moi@example.com")
    assert admin.post(f"/api/admin/verifiers/{uid}/status", json={"status": "approved"}).status_code == 200


def test_booking_refund_rules():
    c = S["biz"]
    q = c.post("/api/assessments/1/booking/quote", json={"scope": "all", "mode": "desk"}).json()
    assert len(q["items"]) == 20 and q["verifier"]["name"].startswith("Trần Thị Bình")
    assert date.fromisoformat(q["result_date"]) - date.fromisoformat(q["appointment"]) == timedelta(days=5)
    expected = {1: 0.0, 2: 0.0, 3: 0.5, 7: 0.5, 8: 0.8}
    for days, rate in expected.items():
        made = c.post("/api/assessments/1/booking", json={"scope": "all", "mode": "desk", "from_date": (date.today() + timedelta(days=days)).isoformat()}).json()
        bid, code, fee = made["booking"]["id"], made["order"]["code"], made["order"]["amount"]
        assert c.get("/api/assessments/1").json()["booking"]["status"] == "pending_payment"
        assert c.post(f"/api/dev/pay/{code}").json()["ok"]
        assert c.get("/api/assessments/1").json()["status"] == "booked"
        with SessionLocal() as db:  # ép ngày hẹn đúng số ngày cần thử
            b = db.get(Booking, bid)
            b.appointment = date.today() + timedelta(days=days)
            db.commit()
        out = c.post(f"/api/bookings/{bid}/cancel").json()
        assert (out["refund_rate"], out["refund_amount"]) == (rate, round(fee * rate)), days
        assert c.get("/api/assessments/1").json()["status"] == "deep_done"
        with SessionLocal() as db:
            assert not db.query(Slot).filter(Slot.booking_id == bid).count()


def test_verification_flow_lock_commitment_and_report(sample_files):
    c = S["biz"]
    made = c.post("/api/assessments/1/booking", json={"scope": "all", "mode": "onsite"}).json()
    bid = S["bid"] = made["booking"]["id"]
    assert c.post(f"/api/dev/pay/{made['order']['code']}").json()["ok"]
    # hồ sơ đã gửi thẩm tra bị khoá sửa
    assert c.delete("/api/documents/1").status_code == 409
    assert c.put("/api/assessments/1/selection", json={"selected": []}).status_code == 409
    assert c.post("/api/assessments/1/deep-check").status_code == 409

    assert S["newv"].get(f"/api/verifier/bookings/{bid}").status_code == 404  # chuyên viên khác không thấy
    v = client_for("chuyenvien@example.com")
    assert [b["id"] for b in v.get("/api/verifier/bookings").json()] == [bid]
    d = v.get(f"/api/verifier/bookings/{bid}").json()
    assert d["needs_conflict_declaration"] and "documents" not in d
    assert v.put(f"/api/verifier/bookings/{bid}/reviews/{S['ids']['M-E1']}", json={"verdict": "confirm"}).status_code == 409
    assert v.post(f"/api/verifier/bookings/{bid}/conflict", json={"no_conflict": True}).json() == {"cancelled": False}
    d = v.get(f"/api/verifier/bookings/{bid}").json()
    assert len(d["criteria"]) == 20 and len(d["documents"]) >= 20
    assert v.get(f"/api/documents/{d['documents'][0]['id']}/file").status_code == 200

    ids = S["ids"]
    assert v.put(f"/api/verifier/bookings/{bid}/reviews/{ids['V-E1']}", json={"verdict": "supplement", "reason": ""}).status_code == 422
    for cid in d["in_scope"] if "in_scope" in d else [x["id"] for x in d["criteria"]]:
        verdict = "supplement" if cid == ids["V-E1"] else "reject" if cid == ids["V-G4"] else "confirm"
        r = v.put(f"/api/verifier/bookings/{bid}/reviews/{cid}", json={"verdict": verdict, "reason": "Bản quét mờ, cần bản rõ hơn" if verdict != "confirm" else ""})
        assert r.status_code == 200
    assert v.post(f"/api/verifier/bookings/{bid}/sign", json={"commitment": True}).status_code == 409  # còn mục chờ bổ sung
    assert v.post(f"/api/verifier/bookings/{bid}/return").status_code == 200

    a = c.get("/api/assessments/1").json()
    assert a["status"] == "needs_supplement" and ids["V-E1"] not in a["locked"] and ids["M-E1"] in a["locked"]
    clear = sample_files["scan"][0].with_name("bao-cao-kiem-ke-khi-nha-kinh-ban-ro.pdf")
    clear.write_bytes(sample_files["main"][0].read_bytes()[:-1] + b"\n")
    assert upload(c, 1, [clear], criterion_id=ids["V-E1"])["saved"]
    assert c.post("/api/assessments/1/documents", files=[("files", ("x.pdf", b"%PDF-1.4 x", "application/pdf"))], data={"criterion_id": str(ids["M-E1"])}).status_code == 409
    assert c.post(f"/api/bookings/{bid}/resubmit").status_code == 200

    assert v.put(f"/api/verifier/bookings/{bid}/reviews/{ids['V-E1']}", json={"verdict": "confirm"}).status_code == 200
    assert v.post(f"/api/verifier/bookings/{bid}/sign", json={"commitment": False}).status_code == 422
    assert v.post(f"/api/verifier/bookings/{bid}/sign", json={"commitment": True}).status_code == 200
    a = c.get("/api/assessments/1").json()
    s = a["summary"]
    assert a["status"] == "verified" and s["level"] == "verified"
    assert s["mandatory"]["pass"] == 11 and s["voluntary"]["pass"] == 8  # +V-E1 xác nhận, −V-G4 không xác nhận
    assert a["results"][str(ids["V-G4"])]["status"] == "fail" and a["results"][str(ids["V-G4"])]["source"] == "human"
    assert c.get(f"/api/bookings/{bid}/report.pdf").content[:4] == b"%PDF"
    assert v.get(f"/api/bookings/{bid}/report.pdf").status_code == 200
    assert S["newv"].get(f"/api/bookings/{bid}/report.pdf").status_code == 404


def _open(bank, code, email):
    """Luồng của người nhận: mã + email -> mã xác thực qua email -> phiên xem."""
    st = bank.post("/api/public/lookup/start", json={"code": code, "email": email})
    assert st.status_code == 200, st.text
    v = bank.post("/api/public/lookup/verify", json={"code": code, "challenge_id": st.json()["challenge_id"], "otp": st.json()["dev_otp"]})
    assert v.status_code == 200, v.text
    return v.json()["token"]


def test_dossier_code_requires_identified_recipient_and_summary_by_default(sample_files):
    from fastapi.testclient import TestClient
    from app.main import app

    c, bank = S["biz"], TestClient(app)
    assert c.post("/api/assessments/1/codes", json={"recipient_email": "tindung@nganhang.example", "confirm_personal_data": False}).status_code == 422
    assert c.post("/api/assessments/1/codes", json={"confirm_personal_data": True}).status_code == 422  # bắt buộc chỉ định người nhận
    assert c.post("/api/assessments/1/codes", json={"recipient_email": "a@b.example", "confirm_personal_data": True, "expires_days": 365}).status_code == 422
    issued = c.post("/api/assessments/1/codes", json={"recipient_email": "TinDung@NganHang.example", "recipient_org": "Ngân hàng Mẫu A",
                                                      "purpose": "Hồ sơ vay vốn lưu động xanh", "confirm_personal_data": True}).json()
    code = issued["code"]
    assert code.startswith("ESG-") and len(code) == 33 and issued["level"] == "verified"
    assert issued["recipient_email"] == "tindung@nganhang.example" and not issued["include_documents"]
    with SessionLocal() as db:
        row = db.get(DossierCode, issued["id"])
        assert code not in json.dumps(row.snapshot) and row.code_hash != code  # chỉ lưu dạng băm của mã
        assert (row.expires_at - row.created_at).days in (29, 30)  # mặc định 30 ngày

    # Chỉ có mã thì không xem được gì.
    assert bank.post("/api/public/lookup", json={"code": code, "token": "x" * 20}).status_code == 401
    assert bank.post("/api/public/lookup/zip", json={"code": code, "token": "x" * 20}).status_code == 401
    # Email khác người nhận: cùng lỗi với mã sai, không lộ việc mã tồn tại.
    wrong = bank.post("/api/public/lookup/start", json={"code": code, "email": "nguoi-khac@example.com"})
    assert wrong.status_code == 404 and wrong.json()["detail"] == "invalid_code"
    # Mã xác thực sai bị từ chối; đúng thì có phiên xem.
    st = bank.post("/api/public/lookup/start", json={"code": code.lower(), "email": "tindung@nganhang.example"}).json()
    assert bank.post("/api/public/lookup/verify", json={"code": code, "challenge_id": st["challenge_id"], "otp": "000000" if st["dev_otp"] != "000000" else "111111"}).status_code == 400
    token = bank.post("/api/public/lookup/verify", json={"code": code, "challenge_id": st["challenge_id"], "otp": st["dev_otp"]}).json()["token"]
    assert bank.post("/api/public/lookup/verify", json={"code": code, "challenge_id": st["challenge_id"], "otp": st["dev_otp"]}).status_code == 400  # dùng một lần
    outbox = sorted((settings.data_dir / "outbox").glob("*.txt"))
    assert any(st["dev_otp"] in f.read_text(encoding="utf-8") and "tindung@nganhang.example" in f.read_text(encoding="utf-8") for f in outbox[-5:])

    data = bank.post("/api/public/lookup", json={"code": code, "token": token}).json()
    assert data["level"] == "verified" and data["integrity"]["ok"] and not data["include_documents"]
    assert data["recipient"]["email"] == "tindung@nganhang.example" and data["snapshot"]["share"]["purpose"] == "Hồ sơ vay vốn lưu động xanh"
    names = [m["name"] for m in data["manifest"]]
    assert names == ["bien-ban-tham-tra.pdf"]  # mặc định không kèm tài liệu gốc có dữ liệu người lao động
    assert bank.post("/api/public/lookup/file?name=01-qd-phe-duyet-dtm.pdf", json={"code": code, "token": token}).status_code == 404
    z = zipfile.ZipFile(io.BytesIO(bank.post("/api/public/lookup/zip", json={"code": code, "token": token}).content))
    assert sorted(z.namelist()) == ["00-tom-tat-ho-so.pdf", "ban-chup.json", "bang-ke-ma-bam.sha256", "tai-lieu/bien-ban-tham-tra.pdf"]
    # Phiên của mã này không dùng được cho mã khác.
    other = c.post("/api/assessments/1/codes", json={"recipient_email": "khac@nganhang.example", "confirm_personal_data": True}).json()
    assert bank.post("/api/public/lookup", json={"code": other["code"], "token": token}).status_code == 401

    logs = c.get(f"/api/codes/{issued['id']}/logs").json()["logs"]
    actions = [l["action"] for l in logs]
    assert {"otp_sent", "verified", "view", "download", "fail"} <= set(actions)
    assert all(l["email"] == "tindung@nganhang.example" for l in logs if l["action"] in ("view", "download", "verified"))
    assert any(n["kind"] == "code_viewed" for n in c.get("/api/notifications").json())

    assert c.post(f"/api/codes/{issued['id']}/revoke").status_code == 200
    assert bank.post("/api/public/lookup", json={"code": code, "token": token}).status_code == 410  # thu hồi thì phiên đang mở cũng hết
    assert bank.post("/api/public/lookup/start", json={"code": code, "email": "tindung@nganhang.example"}).status_code == 410


def test_documents_shared_only_when_chosen_and_tampering_detected():
    from fastapi.testclient import TestClient
    from app.main import app

    c, bank = S["biz"], TestClient(app)
    issued = c.post("/api/assessments/1/codes", json={"recipient_email": "tindung@nganhang.example", "include_documents": True,
                                                      "expires_days": 7, "confirm_personal_data": True}).json()
    code = issued["code"]
    token = _open(bank, code, "tindung@nganhang.example")
    data = bank.post("/api/public/lookup", json={"code": code, "token": token}).json()
    names = [m["name"] for m in data["manifest"]]
    assert data["include_documents"] and len(names) > 20 and "bien-ban-tham-tra.pdf" in names
    assert bank.post(f"/api/public/lookup/file?name={names[0]}", json={"code": code, "token": token}).content[:4] == b"%PDF"
    assert bank.post("/api/public/lookup/file?name=../esg.db", json={"code": code, "token": token}).status_code == 404

    # sửa hồ sơ sau khi phát hành: mã cũ vẫn trỏ bản cũ và ghi chú có phiên bản mới hơn
    c.put("/api/assessments/1/metrics", json=[{"key": "electricity", "value": 1200, "unit": "MWh"}])
    again = bank.post("/api/public/lookup", json={"code": code, "token": token}).json()
    assert again["newer_version"] and again["snapshot"] == data["snapshot"]

    # sửa một tệp trong bản chụp thì bảng kê mã băm phát hiện
    with SessionLocal() as db:
        folder = db.get(DossierCode, issued["id"]).folder
    target = settings.data_dir / folder / names[0]
    target.chmod(0o644)
    target.write_bytes(target.read_bytes() + b" ")
    bad = bank.post("/api/public/lookup", json={"code": code, "token": token}).json()["integrity"]
    assert not bad["ok"] and bad["tampered_files"] == [names[0]]

    with SessionLocal() as db:
        row = db.get(DossierCode, issued["id"])
        row.expires_at = row.created_at - timedelta(days=1)
        db.commit()
    assert bank.post("/api/public/lookup", json={"code": code, "token": token}).json()["detail"] == "expired"


def test_legacy_code_without_recipient_must_be_reissued():
    from fastapi.testclient import TestClient
    from app.main import app

    issued = S["biz"].post("/api/assessments/1/codes", json={"recipient_email": "cu@nganhang.example", "confirm_personal_data": True}).json()
    with SessionLocal() as db:
        db.get(DossierCode, issued["id"]).recipient_email = None
        db.commit()
    r = TestClient(app).post("/api/public/lookup/start", json={"code": issued["code"], "email": "cu@nganhang.example"})
    assert r.status_code == 410 and r.json()["detail"] == "reissue_required"


def test_lookup_locks_after_repeated_wrong_codes():
    from fastapi.testclient import TestClient
    from app.main import app

    bank = TestClient(app, headers={"x-forwarded-for": "203.0.113.9"})
    body = {"code": "ESG-AAAAA-BBBBB-CCCCC-DDDDD-EEEEE", "email": "a@b.example"}
    for _ in range(5):
        assert bank.post("/api/public/lookup/start", json=body).status_code == 404
    assert bank.post("/api/public/lookup/start", json=body).status_code == 429


def test_verifier_must_sign_contractor_agreement_and_platform_is_seller():
    v = client_for("cv-khong-hop-dong@example.com")
    body = {"accept_terms": True, "role": "verifier", "expertise": ["Môi trường"], "certificate": "Chứng chỉ mẫu"}
    assert v.post("/api/me/onboarding", json=body).json()["detail"] == "contractor_agreement_required"
    me = v.post("/api/me/onboarding", json={**body, "accept_contractor": True}).json()
    assert me["contractor_agreed_at"]
    with SessionLocal() as db:
        u = db.query(User).filter(User.email == "cv-khong-hop-dong@example.com").one()
        u.contractor_agreed_at = None
        db.commit()
        uid = u.id
    assert S["admin"].post(f"/api/admin/verifiers/{uid}/status", json={"status": "approved"}).json()["detail"] == "contractor_agreement_missing"
    order = S["biz"].get("/api/orders").json()[0]
    assert order["seller"]["name"]
    receipt = S["biz"].get(f"/api/orders/{order['code']}/receipt.pdf").content
    import pymupdf
    text = "".join(p.get_text() for p in pymupdf.open(stream=receipt, filetype="pdf"))
    assert "Bên cung cấp dịch vụ" in text and "cộng tác viên của nền tảng" in text


def test_assistant_cites_sources_and_refuses_without_basis():
    c = S["biz"]
    r = c.post("/api/assistant/ask", json={"question": "Doanh nghiệp vừa cần bao nhiêu tiêu chí tự nguyện?"}).json()["answer"]
    assert "12" in r["content"] and r["sources"] and r["grounded"]
    r = c.post("/api/assistant/ask", json={"question": "How is the score calculated?"}).json()["answer"]
    assert "60" in r["content"] and r["sources"]
    r = c.post("/api/assistant/ask", json={"question": "Tôi cần bổ sung gì để đạt?", "assessment_id": 1}).json()["answer"]
    assert "Quản lý rủi ro" in r["content"] and r["sources"][0]["url"].startswith("/assessments/1/criteria/")
    r = c.post("/api/assistant/ask", json={"question": "Giá vàng hôm nay bao nhiêu một lượng?"}).json()["answer"]
    assert not r["grounded"] and not r["sources"] and "không tìm thấy căn cứ" in r["content"]
    r = c.post("/api/assistant/ask", json={"question": "Tôi có chắc chắn được vay không?"}).json()["answer"]
    assert "ngân hàng" in r["content"]
    mid = r["id"]
    assert c.post(f"/api/assistant/messages/{mid}/rate", json={"rating": "down"}).json()["rating"] == "down"
    assert S["admin"].get("/api/admin/stats").json()["chat_flags"] == 1


def test_admin_new_version_keeps_issued_dossiers_on_old_version():
    admin, c = S["admin"], S["biz"]
    old = admin.get("/api/admin/versions").json()[0]
    assert admin.put(f"/api/admin/criteria/{S['ids']['M-E1']}", json={"code": "X", "grp": "E", "kind": "mandatory", "title": {"vi": "x"}}).status_code == 409
    vid = admin.post("/api/admin/versions", json={"label": "Bản thử v2", "clone_from": old["id"]}).json()["id"]
    csv_text = "code,grp,kind,title_vi,keywords\nM-1,E,mandatory,Giấy phép môi trường,giấy phép môi trường\nV-1,E,voluntary,A,a\nV-2,S,voluntary,B,b\nV-3,G,voluntary,C,c\n"
    assert admin.post(f"/api/admin/versions/{vid}/import", files={"file": ("tc.csv", csv_text.encode(), "text/csv")}).json() == {"imported": 4}
    assert admin.post(f"/api/admin/versions/{vid}/publish").status_code == 200
    assert c.get("/api/assessments/1").json()["version"] == old["label"]
    new = c.post("/api/assessments", json={"period": "Năm 2027", "copy_from": 1}).json()
    assert new["version"] == "Bản thử v2" and len(c.get(f"/api/assessments/{new['id']}").json()["criteria"]) == 4
    assert admin.get("/api/admin/audit?action=version_publish").json()[0]["target"] == "Bản thử v2"
    for path in ("/api/assessments/1", "/api/documents/1/file", "/api/verifier/bookings"):
        assert admin.get(path).status_code in (403, 404), path  # quản trị không đọc nội dung hồ sơ


def test_session_expires_after_idle_and_logout_all():
    from app.models import AuthSession, now

    c = client_for("phien@example.com", "business")
    c2 = client_for("phien@example.com")
    with SessionLocal() as db:
        uid = db.query(User).filter(User.email == "phien@example.com").one().id
        first = db.query(AuthSession).filter(AuthSession.user_id == uid).order_by(AuthSession.id).first()
        first.last_seen = now() - timedelta(minutes=31)
        db.commit()
    assert c.get("/api/me").status_code == 401 and c2.get("/api/me").status_code == 200
    assert c2.post("/api/auth/logout-all").status_code == 200 and c2.get("/api/me").status_code == 401


def test_dev_switch_gives_one_click_roles_with_demo_data():
    from fastapi.testclient import TestClient
    from app.main import app

    c = TestClient(app)
    assert c.post("/api/auth/dev-switch", json={"role": "root"}).status_code == 422
    assert c.post("/api/auth/dev-switch", json={"role": "admin"}).json()["role"] == "admin"
    stats = c.get("/api/admin/stats").json()
    assert {"by_status", "revenue_by_service", "upcoming", "recent", "levels", "users"} <= set(stats)
    assert c.post("/api/auth/dev-switch", json={"role": "business"}).json()["role"] == "business"
    assert c.get("/api/admin/stats").status_code == 403  # đổi vai trò thì quyền đổi theo
    me = c.get("/api/me").json()
    assert me["company"]["size_group"] == "medium"
    a = c.get("/api/assessments").json()[0]
    assert c.get(f"/api/assessments/{a['id']}").json()["documents"].__len__() == 18
    assert c.post("/api/auth/dev-switch", json={"role": "verifier"}).json()["verifier_status"] == "approved"
    assert c.post("/api/auth/dev-switch", json={"role": "business"}).json()["role"] == "business"
    assert len(c.get("/api/assessments").json()) == 1  # gọi lại không tạo trùng hồ sơ demo


def test_dev_switch_is_off_when_google_is_configured(monkeypatch):
    from fastapi.testclient import TestClient
    from app.config import settings
    from app.main import app

    monkeypatch.setattr(settings, "dev_login", False)
    c = TestClient(app)
    assert c.post("/api/auth/dev-switch", json={"role": "admin"}).status_code == 404
    assert c.post("/api/auth/dev-login", json={"email": "x@example.com"}).status_code == 404


def test_assistant_mentions_missing_voluntary_and_asks_for_dossier_when_none():
    c = S["biz"]
    r = c.post("/api/assistant/ask", json={"question": "Tôi cần bổ sung gì để đạt?", "assessment_id": 1}).json()["answer"]
    assert "tiêu chí tự nguyện đạt để đủ ngưỡng 12" in r["content"]  # 8/12 tự nguyện: phải nói còn thiếu 4
    assert any(s["url"].endswith("/criteria") for s in r["sources"])
    r = c.post("/api/assistant/ask", json={"question": "Tôi cần bổ sung gì để đạt?"}).json()["answer"]
    assert "chọn đợt đánh giá" in r["content"] and r["sources"]
    r = c.post("/api/assistant/ask", json={"question": "What do I need to pass?"}).json()["answer"]
    assert "Pick an assessment" in r["content"]
    r = c.post("/api/assistant/ask", json={"question": "Vì sao điểm cao không bù được tiêu chí bắt buộc?"}).json()["answer"]
    assert "chọn đợt đánh giá" not in r["content"] and r["sources"]  # câu hỏi chung vẫn trả lời từ kho tri thức
