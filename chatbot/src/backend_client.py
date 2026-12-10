"""
Calls to the main backend API (backend/, served at api.adminns.in).

The chat service never reads the backend's database directly. It asks the
backend, passing on the caller's own login token, so the backend's own
rules decide what each person may see — a customer can only ever get their
own orders.

Endpoints used (all existing, unchanged):
    GET  /auth/me                                  who the token belongs to
    GET  /orders?limit=N                           the customer's recent orders
    GET  /orders/:orderId                          one order (own orders only for customers)
    GET  /integrations/shipping/track/:orderId     live tracking (Eshopbox)
    POST /payments/refund                          send money back (team members with "orders.manage" only)

Production runs the backend as a blue/green pair. When BACKEND_ACTIVE_FILE
is set (devops/nginx/active/api-backend.conf, mounted read-only), each call
goes to whichever color nginx is currently sending traffic to.
"""

from __future__ import annotations

import re
import threading
import time
from dataclasses import dataclass
from typing import Any, Optional
from urllib.parse import quote

from .config import Settings

ORDER_ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{2,39}$")
_ACTIVE_RE = re.compile(r'"([A-Za-z0-9_.-]+:\d+)"')
_ACTIVE_CACHE_SECONDS = 15
# A refund waits for the payment gateway, so it gets longer than a lookup.
_REFUND_TIMEOUT_SECONDS = 30


class BackendError(Exception):
    """A backend call that did not succeed. `status` is the HTTP status, or 0 when unreachable."""

    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.message = message


def valid_order_id(order_id: str) -> bool:
    return bool(order_id) and bool(ORDER_ID_RE.match(order_id))


@dataclass
class _ActiveTarget:
    base: str
    read_at: float


class BackendClient:
    def __init__(self, settings: Settings, http: Any = None) -> None:
        self._fallback = settings.backend_api_url.rstrip("/")
        self._active_file = settings.backend_active_file
        self._timeout = settings.backend_timeout_seconds
        self._lock = threading.Lock()
        self._active: Optional[_ActiveTarget] = None
        if http is None:
            import httpx

            http = httpx.Client(timeout=self._timeout)
        self._http = http

    # ── where the backend is ──────────────────────────────────────────────
    def base_url(self) -> str:
        if not self._active_file:
            return self._fallback
        now = time.monotonic()
        with self._lock:
            if self._active and now - self._active.read_at < _ACTIVE_CACHE_SECONDS:
                return self._active.base
            base = self._fallback
            try:
                with open(self._active_file, encoding="utf-8") as fh:
                    match = _ACTIVE_RE.search(fh.read())
                if match:
                    base = f"http://{match.group(1)}/api/v1"
            except OSError:
                pass
            self._active = _ActiveTarget(base=base, read_at=now)
            return base

    # ── calls ─────────────────────────────────────────────────────────────
    def _call(
        self,
        method: str,
        path: str,
        token: str,
        params: Optional[dict[str, Any]] = None,
        body: Optional[dict[str, Any]] = None,
        timeout: Optional[float] = None,
    ) -> dict[str, Any]:
        try:
            res = self._http.request(
                method,
                f"{self.base_url()}{path}",
                params=params,
                json=body,
                headers={"Authorization": f"Bearer {token}", "Accept": "application/json"},
                timeout=timeout or self._timeout,
            )
        except Exception as exc:  # network error, timeout
            raise BackendError(0, f"Backend unreachable: {exc}") from exc

        try:
            answer = res.json()
        except ValueError:
            answer = {}
        if res.status_code >= 400 or not isinstance(answer, dict) or answer.get("success") is False:
            message = answer.get("message") if isinstance(answer, dict) else None
            raise BackendError(res.status_code, message or f"Backend returned {res.status_code}")
        data = answer.get("data")
        return data if isinstance(data, dict) else {}

    def _get(self, path: str, token: str, params: Optional[dict[str, Any]] = None) -> dict[str, Any]:
        return self._call("GET", path, token, params=params)

    def me(self, token: str) -> dict[str, Any]:
        """The signed-in user: {_id, name, phone, email, role, permissions, …}."""
        return self._get("/auth/me", token).get("user") or {}

    def my_orders(self, token: str, limit: int = 5) -> list[dict[str, Any]]:
        orders = self._get("/orders", token, params={"limit": limit, "page": 1}).get("orders")
        return orders if isinstance(orders, list) else []

    def order(self, token: str, order_id: str) -> dict[str, Any]:
        if not valid_order_id(order_id):
            raise BackendError(404, "Order not found")
        return self._get(f"/orders/{quote(order_id, safe='')}", token).get("order") or {}

    def tracking(self, token: str, order_id: str) -> dict[str, Any]:
        if not valid_order_id(order_id):
            raise BackendError(404, "Order not found")
        return self._get(f"/integrations/shipping/track/{quote(order_id, safe='')}", token).get("tracking") or {}

    def refund(self, token: str, order_id: str, amount: Optional[float] = None, reason: str = "") -> dict[str, Any]:
        """
        Send money back for an order through the payment gateway, as the team
        member whose token this is — the backend refuses (403) anyone without
        the "orders.manage" permission. `amount` is in rupees; leave it out to
        refund everything that has not been refunded yet.

        Returns {refundId, amount, totalRefunded}.
        """
        if not valid_order_id(order_id):
            raise BackendError(404, "Order not found")
        body: dict[str, Any] = {"orderId": order_id}
        if amount is not None:
            body["amount"] = amount
        if reason:
            body["reason"] = reason[:300]
        return self._call("POST", "/payments/refund", token, body=body, timeout=max(self._timeout, _REFUND_TIMEOUT_SECONDS))
