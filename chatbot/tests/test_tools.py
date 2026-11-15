"""Tools: customers only reach their own orders, requests are requests, never refunds."""

import json

from src.tools import Toolbox


def run(toolbox, name, **tool_input):
    return json.loads(toolbox.execute(name, tool_input))


def test_customer_cannot_read_someone_elses_order(store, backend, who):
    tb = Toolbox(backend, store, who("tok-asha"), {"_id": "c1"})
    result = run(tb, "get_order", order_id="NS-20261105-0003")  # Ravi's order
    assert result["success"] is False and "not found" in result["error"].lower()


def test_bad_order_id_is_rejected_before_calling_the_backend(store, backend, who):
    tb = Toolbox(backend, store, who("tok-asha"), {"_id": "c1"})
    backend.calls.clear()
    assert run(tb, "get_order", order_id="../../admin")["success"] is False
    assert not any(c.startswith("order:") for c in backend.calls)


def test_guest_cannot_look_up_orders(store, backend, who):
    tb = Toolbox(backend, store, who(), {"_id": "c1"})
    assert [t["name"] for t in tb.schemas()] == ["hand_to_team"]
    assert run(tb, "list_my_orders")["success"] is False


def test_refund_request_needs_an_online_payment(store, backend, who):
    tb = Toolbox(backend, store, who("tok-asha"), {"_id": "c1"})
    result = run(tb, "raise_return_or_refund_request", type="refund", order_id="NS-20261110-0002", reason="Changed my mind")
    assert result["success"] is False and "not been paid online" in result["error"]
    assert store.requests == []


def test_return_request_only_for_delivered_orders(store, backend, who):
    tb = Toolbox(backend, store, who("tok-asha"), {"_id": "c1"})
    result = run(tb, "raise_return_or_refund_request", type="return", order_id="NS-20261110-0002", reason="Wrong item")
    assert result["success"] is False and "delivered" in result["error"]


def test_request_is_pending_and_not_duplicated(store, backend, who):
    tb = Toolbox(backend, store, who("tok-asha"), {"_id": "c1"})
    first = run(tb, "raise_return_or_refund_request", type="return", order_id="NS-20261101-0001", reason="Box arrived crushed")
    second = run(tb, "raise_return_or_refund_request", type="return", order_id="NS-20261101-0001", reason="Again")
    assert first["success"] and first["status"] == "pending"
    assert second["request_id"] == first["request_id"]
    assert len(store.requests) == 1 and store.requests[0]["status"] == "pending"
    assert len(tb.requests_raised) == 1
