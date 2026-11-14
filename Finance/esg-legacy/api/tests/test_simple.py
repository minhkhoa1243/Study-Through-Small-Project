"""Chế độ gọn: khách ẩn danh, chấm điểm không qua thanh toán, tra cứu pháp lý, trợ lý."""
import pytest
from fastapi.testclient import TestClient

from app import jobs
from app.config import settings
from app.main import app


@pytest.fixture(autouse=True)
def simple_mode(monkeypatch):
    monkeypatch.setattr(settings, "simple_mode", True)


@pytest.fixture(autouse=True)
def seed_criteria():
    """Kiểm thử quản trị có thể đã công bố bộ tiêu chí khác; ở đây dùng lại bộ mẫu 35 tiêu chí rồi trả nguyên trạng."""
    from sqlalchemy import select

    from app.db import SessionLocal
    from app.models import CriteriaVersion, now

    with SessionLocal() as db:
        v = db.scalar(select(CriteriaVersion).where(CriteriaVersion.label.startswith("Bộ tiêu chí mẫu v1")))
        old = (v.status, v.published_at)
        v.status, v.published_at = "published", now()
        db.commit()
    yield
    with SessionLocal() as db:
        v = db.get(CriteriaVersion, v.id)
        v.status, v.published_at = old
        db.commit()


def test_guest_session_is_stable_and_isolated():
    c1, c2 = TestClient(app), TestClient(app)
    a1 = c1.post("/api/guest").json()["assessment_id"]
    assert c1.post("/api/guest").json()["assessment_id"] == a1  # cùng trình duyệt thì cùng hồ sơ
    a2 = c2.post("/api/guest").json()["assessment_id"]
    assert a2 != a1
    assert c2.get(f"/api/assessments/{a1}").status_code == 404  # khách này không thấy hồ sơ của khách kia
    assert TestClient(app).get(f"/api/assessments/{a1}").status_code == 401


def test_score_needs_documents_and_company_name():
    c = TestClient(app)
    c.post("/api/guest")
    assert c.post("/api/simple/score").json()["detail"] == "no_documents"
    r = c.put("/api/simple/company", json={"name": "Công ty A", "tax_code": "12", "industry": "it", "size_group": "small"})
    assert r.status_code == 422  # mã số thuế sai định dạng
    r = c.put("/api/simple/company", json={"name": "Công ty A", "tax_code": "", "legal_type": "household", "industry": "it", "size_group": "medium"})
    assert r.json()["size_group"] == "household"  # hộ kinh doanh luôn theo ngưỡng hộ kinh doanh


def test_sample_dossier_is_scored_without_payment():
    c = TestClient(app)
    c.post("/api/guest")
    st = c.post("/api/simple/sample", json={"scenario": "missing", "score": False}).json()
    aid = st["assessment_id"]
    assert st["company"]["name"] == "Công ty TNHH Ví Dụ"
    a = c.get(f"/api/assessments/{aid}").json()
    assert len(a["documents"]) == 18 and a["selected"] == [] and a["progress"] is None

    assert c.post("/api/simple/score").status_code == 200
    assert c.post("/api/simple/score").json()["detail"] == "already_running"
    jobs.run_pending()
    a = c.get(f"/api/assessments/{aid}").json()
    s = a["summary"]
    assert a["status"] == "deep_done" and a["progress"] is None
    assert a["pending_deep_order"] is None and c.get("/api/orders").json() == []  # không sinh đơn thanh toán
    # Tự nhận tiêu chí tự nguyện theo tài liệu đã nộp, không bắt người dùng chọn trước.
    by_code = {x["code"]: x["id"] for x in a["criteria"]}
    assert by_code["V-E1"] in a["selected"] and by_code["V-S3"] not in a["selected"]
    assert s["mandatory"] == {"pass": 9, "total": 11}
    assert not s["eligible"] and s["missing_groups"] == []
    assert a["results"][str(by_code["M-E2"])]["status"] == "fail"  # giấy phép môi trường mẫu đã hết hạn

    r = c.post("/api/assistant/ask", json={"question": "Tôi cần bổ sung gì để đạt?", "assessment_id": aid}).json()["answer"]
    assert "điểm" in r["content"] and r["sources"] and all(x["url"].startswith("/#c-") for x in r["sources"])


def test_assistant_before_scoring_says_how_to_start():
    c = TestClient(app)
    aid = c.post("/api/guest").json()["assessment_id"]
    r = c.post("/api/assistant/ask", json={"question": "Tôi còn thiếu gì?", "assessment_id": aid}).json()["answer"]
    assert "chưa được chấm điểm" in r["content"]


def test_legal_library_is_public_and_feeds_the_assistant():
    d = TestClient(app).get("/api/legal").json()
    titles = [x["title"] for x in d["docs"]]
    assert any(t.startswith("Bộ luật Lao động") for t in titles) and any(t.startswith("Luật Bảo vệ môi trường") for t in titles)
    assert all(x["grp"] != "platform" for x in d["docs"])
    assert len(d["criteria"]) == 35 and any(x["legal_basis"] for x in d["criteria"])

    c = TestClient(app)
    c.post("/api/guest")
    r = c.post("/api/assistant/ask", json={"question": "Khám sức khỏe định kỳ bao lâu một lần?"}).json()["answer"]
    assert r["grounded"] and "6 tháng" in r["content"]
    r = c.post("/api/assistant/ask", json={"question": "Giá vàng hôm nay bao nhiêu?"}).json()["answer"]
    assert not r["grounded"] and r["sources"][0]["url"] == "/legal"


@pytest.mark.parametrize("scenario,docs,score,eligible", [("missing", 18, 72, False), ("supplemented", 20, 87, False), ("eligible", 25, 100, True)])
def test_sample_scenarios_load_and_score_in_one_click(scenario, docs, score, eligible):
    c = TestClient(app)
    c.post("/api/guest")
    aid = c.post("/api/simple/sample", json={"scenario": scenario}).json()["assessment_id"]
    assert c.get(f"/api/assessments/{aid}").json()["progress"]["kind"] == "deep"  # đã xếp hàng chấm, không cần bấm thêm
    jobs.run_pending()
    a = c.get(f"/api/assessments/{aid}").json()
    assert len(a["documents"]) == docs
    assert (a["summary"]["score"], a["summary"]["eligible"]) == (score, eligible)


def test_sample_list_and_zip():
    c = TestClient(app)
    assert [x["id"] for x in c.get("/api/simple/samples").json()] == ["missing", "supplemented", "eligible"]
    r = c.get("/api/simple/samples/eligible.zip")
    assert r.status_code == 200 and r.headers["content-type"] == "application/zip"
    import io
    import zipfile

    assert len(zipfile.ZipFile(io.BytesIO(r.content)).namelist()) == 25
    assert c.get("/api/simple/samples/khac.zip").status_code == 422
    c.post("/api/guest")
    assert c.post("/api/simple/sample", json={"scenario": "khac"}).status_code == 422
