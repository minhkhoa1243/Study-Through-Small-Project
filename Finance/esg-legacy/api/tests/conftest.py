import os
import tempfile

_tmp = tempfile.mkdtemp(prefix="esg-test-")
# Kiểm thử luồng đầy đủ chạy với SIMPLE_MODE=0; kiểm thử chế độ gọn bật cờ lúc chạy (tests/test_simple.py).
os.environ.update(DATA_DIR=_tmp, INLINE_WORKER="0", VIRUS_SCAN="0", GOOGLE_CLIENT_ID="", ADMIN_EMAILS="admin@example.com", SIMPLE_MODE="0",
                  PAYMENT_PROVIDER="mock", LLM_PROVIDER="rules")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app import samples  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture(scope="session")
def sample_files(tmp_path_factory):
    return samples.generate(tmp_path_factory.mktemp("samples"))


@pytest.fixture(scope="session", autouse=True)
def _app():
    with TestClient(app):
        yield


def client_for(email: str, role: str | None = None, admin: bool = False) -> TestClient:
    c = TestClient(app)
    r = c.post("/api/auth/dev-login", json={"email": email, "name": email.split("@")[0], "admin": admin})
    assert r.status_code == 200, r.text
    if role and not r.json()["role"]:
        body = {"accept_terms": True, "role": role, "accept_contractor": True}
        if role == "verifier":
            body |= {"expertise": ["Kiểm toán"], "certificate": "CPA mẫu"}
        assert c.post("/api/me/onboarding", json=body).status_code == 200
    return c
