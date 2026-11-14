import os
import tempfile

os.environ["DATA_DIR"] = tempfile.mkdtemp(prefix="glp-test-")
os.environ.pop("STATIC_DIR", None)

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from glp.main import app  # noqa: E402


@pytest.fixture(scope="session", autouse=True)
def _app():
    with TestClient(app):
        yield


@pytest.fixture
def client():
    c = TestClient(app)
    assert c.post("/api/v1/session").status_code == 200
    return c
