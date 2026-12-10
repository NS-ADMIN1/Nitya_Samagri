"""The HTTP layer (needs fastapi + httpx: pip install -r requirements-dev.txt)."""

import pytest

pytest.importorskip("fastapi")
pytest.importorskip("httpx")

from fastapi.testclient import TestClient  # noqa: E402

from src.api import create_app  # noqa: E402


@pytest.fixture
def client(service, auth, settings):
    return TestClient(create_app(service=service, authenticator=auth, settings=settings))


def test_health(client):
    assert client.get("/health").json()["status"] == "ok"


def test_customer_flow_and_envelope(client):
    res = client.post("/api/chat/conversations", json={"topic": "product"})
    body = res.json()
    assert res.status_code == 200 and body["success"] is True
    token, chat_id = body["data"]["guestToken"], body["data"]["conversation"]["id"]

    res = client.post(f"/api/chat/conversations/{chat_id}/messages", json={"text": "Hi"}, headers={"X-Chat-Guest": token})
    assert res.json()["data"]["messages"][0]["role"] == "customer"

    res = client.get(f"/api/chat/conversations/{chat_id}")
    assert res.status_code == 404 and res.json() == {"success": False, "message": "Chat not found."}


def test_bad_input_is_400(client):
    res = client.post("/api/chat/conversations", json={"topic": "nope"})
    assert res.status_code == 400 and res.json()["success"] is False


def test_admin_needs_a_help_chat_role(client):
    assert client.get("/api/chat/admin/summary", headers={"Authorization": "Bearer tok-warehouse"}).status_code == 403
    res = client.get("/api/chat/admin/conversations?view=open", headers={"Authorization": "Bearer tok-support"})
    assert res.status_code == 200 and res.json()["data"]["counts"] == {"open": 0, "mine": 0}


def test_refund_endpoints(client, service, who, resolver, backend):
    """Approving a refund request over HTTP sends the money; the amount travels as refundAmount."""
    caller = who("tok-asha")
    chat = service.start(caller, "payment", "NS-20261101-0001", None)["conversation"]
    resolver.on_call = lambda state, toolbox: toolbox.execute(
        "raise_return_or_refund_request", {"type": "refund", "order_id": "NS-20261101-0001", "reason": "Missing items"}
    )
    service.send(caller, chat["id"], "Please refund the missing items")
    admin = {"Authorization": "Bearer tok-admin"}
    request_id = client.get(f"/api/chat/admin/conversations/{chat['id']}", headers=admin).json()["data"]["requests"][0]["id"]

    assert client.post(f"/api/chat/admin/requests/{request_id}/decision", json={"decision": "approved"}).status_code == 401
    assert client.post(f"/api/chat/admin/requests/{request_id}/refund", json={}, headers={"Authorization": "Bearer tok-warehouse"}).status_code == 403
    assert backend.refunds == []

    res = client.post(f"/api/chat/admin/requests/{request_id}/decision", json={"decision": "approved", "refundAmount": 150.5}, headers=admin)
    assert res.status_code == 200
    assert res.json()["data"]["request"]["refund"] == {"status": "sent", "amount": 150.5, "by": "Amit Admin", "at": res.json()["data"]["request"]["refund"]["at"]}
    assert [r["amount"] for r in backend.refunds] == [150.5]

    res = client.post(f"/api/chat/admin/requests/{request_id}/refund", json={}, headers=admin)
    assert res.status_code == 409 and res.json()["success"] is False  # already sent
    assert client.post("/api/chat/admin/requests/nope/refund", json={}, headers=admin).status_code == 404


def test_cors_allows_the_storefront(client):
    res = client.options(
        "/api/chat/conversations",
        headers={"Origin": "https://nityasamagri.in", "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "x-chat-guest,content-type"},
    )
    assert res.headers.get("access-control-allow-origin") == "https://nityasamagri.in"
