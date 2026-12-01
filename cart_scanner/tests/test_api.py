"""The HTTP layer: login, uploads, the answer envelope and error codes."""

import pytest

pytest.importorskip("fastapi")
pytest.importorskip("httpx")  # FastAPI's TestClient needs it

from fastapi.testclient import TestClient  # noqa: E402

from src.api import create_app  # noqa: E402
from tests.conftest import GIF, JPEG, FakeGemini, fixture  # noqa: E402

ASHA = {"Authorization": "Bearer tok-asha"}


@pytest.fixture
def client_for(make_service, authenticator, settings):
    def make(gemini):
        return TestClient(create_app(service=make_service(gemini), authenticator=authenticator, settings=settings))

    return make


def test_health(client_for):
    res = client_for(FakeGemini()).get("/health")
    assert res.status_code == 200 and res.json() == {"status": "ok", "photoScanning": True}


@pytest.mark.parametrize("headers", [{}, {"Authorization": "Bearer nope"}, {"Authorization": "Basic x"}])
def test_login_is_required(client_for, headers):
    res = client_for(FakeGemini()).post("/api/scanner/scan-text", json={"text": "Ghee"}, headers=headers)
    assert res.status_code == 401
    assert res.json()["success"] is False and res.json()["code"] == "login_required"


def test_a_blocked_account_is_refused(client_for):
    res = client_for(FakeGemini()).post("/api/scanner/scan-text", json={"text": "Ghee"}, headers={"Authorization": "Bearer tok-blocked"})
    assert res.status_code == 403 and res.json()["code"] == "blocked"


def test_scan_a_photo(client_for):
    res = client_for(FakeGemini(fixture("handwritten_hinglish.json"))).post(
        "/api/scanner/scan", files={"photo": ("list.jpg", JPEG, "image/jpeg")}, headers=ASHA
    )
    assert res.status_code == 200
    body = res.json()
    assert body["success"] is True
    assert [i["name"] for i in body["data"]["items"]] == ["Desi Ghee", "Kapoor", "Agarbatti", "Mustard Oil", "Mishri"]


def test_scan_a_typed_list(client_for):
    res = client_for(FakeGemini(available=False)).post("/api/scanner/scan-text", json={"text": "Kapoor x2"}, headers=ASHA)
    assert res.status_code == 200 and res.json()["data"]["readWith"] == "basic"


def test_the_file_type_comes_from_the_file_not_its_name(client_for):
    res = client_for(FakeGemini()).post("/api/scanner/scan", files={"photo": ("list.jpg", GIF, "image/jpeg")}, headers=ASHA)
    assert res.status_code == 415 and res.json()["code"] == "unsupported_file"


def test_a_missing_photo(client_for):
    res = client_for(FakeGemini()).post("/api/scanner/scan", headers=ASHA)
    assert res.status_code == 400 and res.json()["code"] == "bad_request"


def test_an_unreadable_photo(client_for):
    res = client_for(FakeGemini(fixture("unreadable.json"))).post(
        "/api/scanner/scan", files={"photo": ("list.jpg", JPEG, "image/jpeg")}, headers=ASHA
    )
    assert res.status_code == 422
    assert res.json() == {
        "success": False,
        "code": "unreadable",
        "message": "We couldn't read this photo. Please try again in good light, with the whole list in the frame.",
    }
