"""
Calls to the main backend API (backend/, served at api.adminns.in).

The scanner never reads the database. It asks the backend, passing on the
customer's own login token, so the backend's rules decide what they may do.
Products, pack sizes, brands, prices and stock come only from here — the AI
reads names off the list and nothing more.

Endpoints used:
    GET  /auth/me          who the token belongs to
    POST /products/match   list names → real products, sizes, brands, prices, stock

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

from .config import Settings

_ACTIVE_RE = re.compile(r'"([A-Za-z0-9_.-]+:\d+)"')
_ACTIVE_CACHE_SECONDS = 15
MATCH_BATCH = 30  # the backend's limit per /products/match request


class BackendError(Exception):
    """A backend call that did not succeed. `status` is the HTTP status, or 0 when unreachable."""

    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.message = message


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
    def _send(self, method: str, path: str, token: str, body: Optional[dict[str, Any]] = None) -> dict[str, Any]:
        try:
            res = self._http.request(
                method,
                f"{self.base_url()}{path}",
                json=body,
                headers={"Authorization": f"Bearer {token}", "Accept": "application/json"},
                timeout=self._timeout,
            )
        except Exception as exc:  # network error, timeout
            raise BackendError(0, f"Backend unreachable: {exc}") from exc

        try:
            payload = res.json()
        except ValueError:
            payload = {}
        if res.status_code >= 400 or not isinstance(payload, dict) or payload.get("success") is False:
            message = payload.get("message") if isinstance(payload, dict) else None
            raise BackendError(res.status_code, message or f"Backend returned {res.status_code}")
        data = payload.get("data")
        return data if isinstance(data, dict) else {}

    def me(self, token: str) -> dict[str, Any]:
        """The signed-in user: {_id, name, phone, email, role, …}."""
        return self._send("GET", "/auth/me", token).get("user") or {}

    def match(self, token: str, items: list[dict[str, Any]]) -> list[dict[str, Any]]:
        """
        One answer per item, in the same order:
        {status, match, sizes, singleSize, suggestedSize, products}. Sent in
        batches of MATCH_BATCH.
        """
        answers: list[dict[str, Any]] = []
        for start in range(0, len(items), MATCH_BATCH):
            batch = items[start : start + MATCH_BATCH]
            found = self._send("POST", "/products/match", token, {"items": batch}).get("items")
            found = found if isinstance(found, list) else []
            # Never trust the count: anything missing is "not found".
            for i in range(len(batch)):
                answer = found[i] if i < len(found) and isinstance(found[i], dict) else {}
                answers.append(answer)
        return answers
