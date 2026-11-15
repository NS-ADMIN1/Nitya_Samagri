"""
The tools the Action agent can call (Anthropic tool use).

Adapted from Ticketresolver's src/tools.py, with the demo data replaced by
real calls to the Nitya Samagri backend — always made with the customer's
own login, so the backend only ever returns that customer's orders.

    list_my_orders                  the customer's recent orders
    get_order                       one order: status, payment, items, courier
    track_shipment                  live courier tracking
    raise_return_or_refund_request  a REQUEST for the team to approve — it
                                    never refunds or returns anything itself
    hand_to_team                    pass the chat to a person

Ticketresolver's process_refund (refunded instantly) and reset_password
(login here is by OTP) are deliberately not carried over.

Guests (not logged in) only get hand_to_team.
"""

from __future__ import annotations

import json
from typing import Any, Callable, Optional

from .auth import Caller
from .backend_client import BackendClient, BackendError, valid_order_id
from .store import Doc, Store, new_id, utcnow

# Customer-facing wording — matches apps/web/lib/orders.js.
ORDER_STATUS_LABEL = {
    "pending": "Order placed",
    "confirmed": "Confirmed",
    "processing": "Being packed",
    "ready_for_pickup": "Ready to ship",
    "shipped": "Shipped",
    "out_for_delivery": "Out for delivery",
    "NDR": "Delivery attempted",
    "delivered": "Delivered",
    "cancelled": "Cancelled",
    "returned": "Returned",
    "refunded": "Refunded",
}
PAYMENT_METHOD_LABEL = {
    "cod": "Cash on delivery",
    "razorpay": "Paid online",
    "upi": "UPI",
    "card": "Card",
    "netbanking": "Net banking",
    "wallet": "Wallet",
}
PAID_STATUSES = ("paid", "partially_refunded")

LOGGED_IN_TOOLS: list[dict[str, Any]] = [
    {
        "name": "list_my_orders",
        "description": "List the customer's most recent orders (newest first) with status, total and items.",
        "input_schema": {
            "type": "object",
            "properties": {"limit": {"type": "integer", "minimum": 1, "maximum": 10, "description": "How many orders, default 5"}},
        },
    },
    {
        "name": "get_order",
        "description": "Get one of the customer's orders: status, payment, items, courier, tracking number and status history.",
        "input_schema": {
            "type": "object",
            "properties": {"order_id": {"type": "string", "description": "The order ID, e.g. NS-20261114-0007"}},
            "required": ["order_id"],
        },
    },
    {
        "name": "track_shipment",
        "description": "Get live courier tracking for one of the customer's shipped orders.",
        "input_schema": {
            "type": "object",
            "properties": {"order_id": {"type": "string"}},
            "required": ["order_id"],
        },
    },
    {
        "name": "raise_return_or_refund_request",
        "description": (
            "Raise a return/replacement or refund REQUEST for the team to review. This does not return or refund "
            "anything by itself; the team approves or rejects it. Only use when the customer clearly asks for a "
            "return, replacement or refund AND the policy notes allow it."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "type": {"type": "string", "enum": ["return", "refund"]},
                "order_id": {"type": "string"},
                "reason": {"type": "string", "description": "The customer's reason, in one or two sentences"},
            },
            "required": ["type", "order_id", "reason"],
        },
    },
]

HAND_TO_TEAM_TOOL: dict[str, Any] = {
    "name": "hand_to_team",
    "description": (
        "Pass this chat to a person on the Nitya Samagri team. Use when the policy notes do not cover the question, "
        "when an order detail needed to answer is missing, when the customer is upset or asks for a person, or "
        "whenever you are not sure."
    ),
    "input_schema": {
        "type": "object",
        "properties": {"reason": {"type": "string", "description": "Why a person is needed, for the team"}},
        "required": ["reason"],
    },
}


def _date(value: Any) -> str:
    return str(value)[:10] if value else ""


def summarize_order(order: dict[str, Any], detailed: bool = False) -> dict[str, Any]:
    items = order.get("items") or []
    summary: dict[str, Any] = {
        "order_id": order.get("orderId"),
        "status": ORDER_STATUS_LABEL.get(order.get("status", ""), order.get("status")),
        "placed_on": _date(order.get("createdAt")),
        "total_rupees": order.get("total"),
        "payment": PAYMENT_METHOD_LABEL.get(order.get("paymentMethod", ""), order.get("paymentMethod")),
        "payment_status": order.get("paymentStatus"),
        "items": [f"{it.get('productName', 'Item')} x{it.get('qty', 1)}" for it in items][:10],
    }
    if order.get("courierName"):
        summary["courier"] = order["courierName"]
    if order.get("trackingNo"):
        summary["tracking_number"] = order["trackingNo"]
    if detailed:
        summary["history"] = [
            {"status": ORDER_STATUS_LABEL.get(t.get("status", ""), t.get("status")), "on": _date(t.get("createdAt")), "note": t.get("note") or ""}
            for t in (order.get("timeline") or [])
        ][-8:]
    return summary


def _result(**fields: Any) -> str:
    return json.dumps(fields, ensure_ascii=False, default=str)


class Toolbox:
    """Tools for one customer message. Collects what was done, for the service to act on."""

    def __init__(self, backend: BackendClient, store: Store, caller: Caller, conversation: Doc, now: Callable = utcnow) -> None:
        self._backend = backend
        self._store = store
        self._caller = caller
        self._conversation = conversation
        self._now = now
        self.calls: list[str] = []
        self.requests_raised: list[Doc] = []
        self.handover_reason: Optional[str] = None

    def schemas(self) -> list[dict[str, Any]]:
        if self._caller.logged_in:
            return [*LOGGED_IN_TOOLS, HAND_TO_TEAM_TOOL]
        return [HAND_TO_TEAM_TOOL]

    def execute(self, name: str, tool_input: dict[str, Any]) -> str:
        tool_input = tool_input if isinstance(tool_input, dict) else {}
        try:
            result = self._dispatch(name, tool_input)
        except BackendError as exc:
            if exc.status == 404:
                result = _result(success=False, error="Order not found on this customer's account.")
            elif exc.status in (401, 403):
                result = _result(success=False, error="The customer's login has expired; ask them to log in again.")
            else:
                result = _result(success=False, error="The order system did not answer. Hand this chat to the team.")
        self.calls.append(f"{name}({json.dumps(tool_input, ensure_ascii=False)}) -> {result[:300]}")
        return result

    def _dispatch(self, name: str, tool_input: dict[str, Any]) -> str:
        if name == "hand_to_team":
            self.handover_reason = str(tool_input.get("reason") or "The assistant asked for a person.")[:500]
            return _result(success=True, note="The chat will go to the team after your reply.")

        if not self._caller.logged_in:
            return _result(success=False, error="The customer is not logged in, so orders cannot be looked up.")

        token = self._caller.token
        if name == "list_my_orders":
            limit = tool_input.get("limit") or 5
            limit = max(1, min(int(limit), 10)) if str(limit).isdigit() else 5
            orders = self._backend.my_orders(token, limit=limit)
            return _result(success=True, orders=[summarize_order(o) for o in orders])

        order_id = str(tool_input.get("order_id") or "").strip()
        if not valid_order_id(order_id):
            return _result(success=False, error="That does not look like an order ID. Ask the customer for it.")

        if name == "get_order":
            return _result(success=True, order=summarize_order(self._backend.order(token, order_id), detailed=True))

        if name == "track_shipment":
            tracking = self._backend.tracking(token, order_id)
            history = tracking.get("trackingHistory") or tracking.get("history") or []
            return _result(
                success=True,
                status=tracking.get("status"),
                awb=tracking.get("awb"),
                courier=tracking.get("courier") or tracking.get("courierName"),
                recent_updates=history[-5:] if isinstance(history, list) else [],
            )

        if name == "raise_return_or_refund_request":
            return self._raise_request(order_id, str(tool_input.get("type") or ""), str(tool_input.get("reason") or ""))

        return _result(success=False, error=f"Unknown tool {name}")

    def _raise_request(self, order_id: str, kind: str, reason: str) -> str:
        if kind not in ("return", "refund"):
            return _result(success=False, error="type must be 'return' or 'refund'.")
        reason = reason.strip()[:500]
        if not reason:
            return _result(success=False, error="Ask the customer for the reason first.")

        # Reading the order with the customer's login proves it is theirs.
        order = self._backend.order(self._caller.token, order_id)
        status = order.get("status")
        if kind == "return" and status != "delivered":
            label = ORDER_STATUS_LABEL.get(status or "", status)
            return _result(success=False, error=f"Only delivered orders can be returned. This order is: {label}.")
        if kind == "refund":
            if status == "refunded" or order.get("paymentStatus") == "refunded":
                return _result(success=False, error="This order has already been refunded.")
            if order.get("paymentStatus") not in PAID_STATUSES:
                return _result(success=False, error="This order has not been paid online, so there is no payment to refund.")

        user_key = self._caller.owner_key()
        existing = self._store.find_pending_request(user_key, order_id, kind)
        if existing:
            return _result(success=True, request_id=existing["_id"], status="pending", note="A request for this was already raised.")

        now = self._now()
        doc: Doc = {
            "_id": new_id(),
            "conversation_id": self._conversation["_id"],
            "user_key": user_key,
            "type": kind,
            "order_id": order_id,
            "reason": reason,
            "status": "pending",
            "created_at": now,
            "decided_at": None,
            "decided_by": None,
            "decision_note": None,
        }
        self._store.insert_request(doc)
        self.requests_raised.append(doc)
        return _result(success=True, request_id=doc["_id"], status="pending", note="The team will review it and reply in this chat.")
