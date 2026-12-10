"""
Test fakes. Nothing here talks to MongoDB, the backend, S3 or Anthropic:

    FakeBackend   the backend API, with two customers and their orders, and
                  refunds that only an admin's login may send
    FakeLLM       scripted answers per agent
    FakeS3        records uploads, signs fake links
"""

from __future__ import annotations

import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace
from typing import Any, Optional

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
os.environ.setdefault("AI_API_KEY", "")

from src.auth import Authenticator, Caller  # noqa: E402
from src.backend_client import BackendError  # noqa: E402
from src.config import Settings  # noqa: E402
from src.photos import PhotoStorage  # noqa: E402
from src.service import ChatService  # noqa: E402
from src.store import MemoryStore  # noqa: E402

USERS = {
    "tok-asha": {"_id": "u-asha", "name": "Asha Verma", "phone": "+919800000001", "email": "asha@example.com", "role": "customer"},
    "tok-ravi": {"_id": "u-ravi", "name": "Ravi Kumar", "phone": "+919800000002", "role": "customer"},
    "tok-support": {"_id": "s-neha", "name": "Neha Singh", "email": "neha@adminns.in", "role": "support"},
    "tok-admin": {"_id": "s-admin", "name": "Amit Admin", "email": "amit@adminns.in", "role": "admin"},
    "tok-warehouse": {"_id": "s-ware", "name": "Wasim", "email": "w@adminns.in", "role": "warehouse"},
}

ORDERS = {
    "u-asha": {
        "NS-20261101-0001": {
            "orderId": "NS-20261101-0001", "status": "delivered", "paymentStatus": "paid", "paymentMethod": "upi",
            "razorpayPaymentId": "pay_asha_0001",
            "total": 499, "createdAt": "2026-11-01T10:00:00Z",
            "items": [{"productName": "Kapoor 100g", "qty": 2}],
            "timeline": [{"status": "delivered", "createdAt": "2026-11-04T10:00:00Z"}],
        },
        "NS-20261110-0002": {
            "orderId": "NS-20261110-0002", "status": "shipped", "paymentStatus": "pending", "paymentMethod": "cod",
            "total": 299, "createdAt": "2026-11-10T10:00:00Z", "courierName": "Delhivery", "trackingNo": "AWB123",
            "items": [{"productName": "Agarbatti", "qty": 1}],
        },
        # Cash on delivery, delivered: paid in cash, so there is no online payment to send back.
        "NS-20261103-0004": {
            "orderId": "NS-20261103-0004", "status": "delivered", "paymentStatus": "paid", "paymentMethod": "cod",
            "total": 350, "createdAt": "2026-11-03T10:00:00Z",
            "items": [{"productName": "Diya set", "qty": 1}],
        },
    },
    "u-ravi": {
        "NS-20261105-0003": {
            "orderId": "NS-20261105-0003", "status": "pending", "paymentStatus": "paid", "paymentMethod": "card",
            "total": 999, "createdAt": "2026-11-05T10:00:00Z", "items": [],
        }
    },
}


# Roles the fake backend lets send a refund (the real one checks the "orders.manage" permission).
REFUND_ROLES = ("admin", "super_admin", "order_manager")


class FakeBackend:
    def __init__(self) -> None:
        self.calls: list[str] = []
        self.refunds: list[dict] = []          # every refund actually sent
        self.refunded: dict[str, float] = {}   # order id -> rupees refunded so far
        self.refund_error: Optional[BackendError] = None  # set to make the next refund fail

    def _user(self, token: str) -> dict:
        user = USERS.get(token)
        if not user:
            raise BackendError(401, "Invalid token")
        return user

    def me(self, token: str) -> dict:
        self.calls.append("me")
        return dict(self._user(token))

    def my_orders(self, token: str, limit: int = 5) -> list[dict]:
        self.calls.append("my_orders")
        return list(ORDERS.get(self._user(token)["_id"], {}).values())[:limit]

    def _with_refunds(self, order: dict) -> dict:
        """The order as the backend would show it after the refunds sent in this test."""
        order = dict(order)
        refunded = self.refunded.get(order["orderId"], 0)
        if refunded:
            order["refundAmount"] = refunded
            order["paymentStatus"] = "refunded" if refunded >= order["total"] else "partially_refunded"
        return order

    def order(self, token: str, order_id: str) -> dict:
        self.calls.append(f"order:{order_id}")
        user = self._user(token)
        if user["role"] != "customer":
            for orders in ORDERS.values():
                if order_id in orders:
                    return self._with_refunds(orders[order_id])
            raise BackendError(404, "Order not found")
        found = ORDERS.get(user["_id"], {}).get(order_id)
        if not found:
            raise BackendError(404, "Order not found")
        return self._with_refunds(found)

    def refund(self, token: str, order_id: str, amount: Optional[float] = None, reason: str = "") -> dict:
        """POST /payments/refund — the same answers the real backend gives."""
        self.calls.append(f"refund:{order_id}")
        user = self._user(token)
        if user["role"] not in REFUND_ROLES:
            raise BackendError(403, "You do not have permission to do this")
        if self.refund_error:
            raise self.refund_error
        order = self.order(token, order_id)
        if not order.get("razorpayPaymentId"):
            raise BackendError(400, "No payment found for this order")
        left = order["total"] - order.get("refundAmount", 0)
        if left <= 0:
            raise BackendError(400, "Already refunded")
        sending = left if amount is None else amount
        if sending > left:
            raise BackendError(400, "Refund would exceed order total.")
        self.refunded[order_id] = order.get("refundAmount", 0) + sending
        self.refunds.append({"orderId": order_id, "amount": sending, "reason": reason, "by": user["name"]})
        return {"refundId": f"rfnd_{len(self.refunds)}", "amount": sending, "totalRefunded": self.refunded[order_id]}

    def tracking(self, token: str, order_id: str) -> dict:
        self.order(token, order_id)
        return {"status": "In transit", "awb": "AWB123", "trackingHistory": [{"remark": "Reached Noida hub"}]}


class FakeS3:
    def __init__(self) -> None:
        self.objects: dict[str, bytes] = {}

    def put_object(self, Bucket: str, Key: str, Body: bytes, ContentType: str) -> None:  # noqa: N803
        self.objects[Key] = Body

    def generate_presigned_url(self, op: str, Params: dict, ExpiresIn: int) -> str:  # noqa: N803
        return f"https://signed.example/{Params['Key']}?exp={ExpiresIn}"


def text_block(text: str) -> dict:
    return {"type": "text", "text": text}


def tool_block(id_: str, name: str, tool_input: dict) -> dict:
    return {"type": "tool_use", "id": id_, "name": name, "input": tool_input}


class FakeLLM:
    """complete() answers per agent; create() plays `action_script` turn by turn."""

    def __init__(self, triage: str = '{"category":"other","urgency":"low","wants_human":false}',
                 reviews: Optional[list[str]] = None, action_script: Optional[list[list[dict]]] = None) -> None:
        self.triage = triage
        self.reviews = list(reviews or ['{"approved": true, "feedback": ""}'])
        self.action_script = list(action_script or [[text_block("Namaste! Here is your answer.")]])
        self.create_calls: list[dict[str, Any]] = []

    def complete(self, system: str, user: str, max_tokens: int = 1024) -> str:
        if "Triage Agent" in system:
            return self.triage
        if "QA Reviewer" in system:
            return self.reviews.pop(0) if len(self.reviews) > 1 else self.reviews[0]
        raise AssertionError("unexpected complete() call")

    def create(self, system: str, messages: list, tools: list, max_tokens: int = 1024) -> Any:
        self.create_calls.append({"messages": [dict(m) for m in messages], "tools": [t["name"] for t in tools]})
        blocks = self.action_script.pop(0) if len(self.action_script) > 1 else self.action_script[0]
        return SimpleNamespace(content=blocks)


class Clock:
    def __init__(self) -> None:
        self.t = datetime(2026, 11, 14, 6, 0, tzinfo=timezone.utc)

    def __call__(self) -> datetime:
        from datetime import timedelta

        self.t = self.t + timedelta(seconds=1)
        return self.t


@pytest.fixture
def backend() -> FakeBackend:
    return FakeBackend()


@pytest.fixture
def store() -> MemoryStore:
    return MemoryStore()


@pytest.fixture
def s3() -> FakeS3:
    return FakeS3()


@pytest.fixture
def settings() -> Settings:
    return Settings(mongo_uri="memory://", max_bot_turns=20)


class ScriptedResolver:
    """Stands in for the agent graph in service tests."""

    def __init__(self) -> None:
        self.result: dict[str, Any] = {"final_response": "Namaste! Happy to help."}
        self.raise_error: Optional[Exception] = None
        self.states: list[dict] = []
        self.on_call = None  # optional callback(state, toolbox)

    def __call__(self, state: dict, toolbox: Any) -> dict:
        self.states.append(dict(state))
        if self.on_call:
            self.on_call(state, toolbox)
        if self.raise_error:
            raise self.raise_error
        return dict(self.result)


@pytest.fixture
def resolver() -> ScriptedResolver:
    return ScriptedResolver()


@pytest.fixture
def service(store, backend, s3, settings, resolver) -> ChatService:
    photos = PhotoStorage("test-bucket", "ap-south-1", 600, client=s3)
    return ChatService(store=store, backend=backend, photos=photos, settings=settings, resolver=resolver, now=Clock())


@pytest.fixture
def auth(backend) -> Authenticator:
    return Authenticator(backend, cache_seconds=60)  # type: ignore[arg-type]


@pytest.fixture
def who(auth):
    def _who(token: Optional[str] = None, guest: Optional[str] = None) -> Caller:
        return auth.resolve(f"Bearer {token}" if token else None, guest)

    return _who
