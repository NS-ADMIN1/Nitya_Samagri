"""
Who is calling. The scanner is for signed-in customers only: every request
needs the storefront's login token (Authorization: Bearer …). Guests get a
401 and the storefront asks them to log in first.

A token is checked by asking the backend's /auth/me. The answer is cached
for AUTH_CACHE_SECONDS, keyed by a hash of the token (never the token
itself), so a burst of requests doesn't mean a burst of backend calls.
"""

from __future__ import annotations

import hashlib
import threading
import time
from dataclasses import dataclass
from typing import Any, Optional, Protocol


class AuthError(Exception):
    def __init__(self, status: int, message: str, code: str = "login_required") -> None:
        super().__init__(message)
        self.status = status
        self.message = message
        self.code = code


@dataclass(frozen=True)
class Caller:
    user_id: str
    token: str
    role: str = "customer"
    name: str = ""


class WhoIs(Protocol):
    def me(self, token: str) -> dict[str, Any]: ...


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


class Authenticator:
    def __init__(self, backend: WhoIs, cache_seconds: int = 60) -> None:
        self._backend = backend
        self._cache_seconds = cache_seconds
        self._cache: dict[str, tuple[float, dict[str, Any]]] = {}
        self._lock = threading.Lock()

    def _lookup(self, token: str) -> dict[str, Any]:
        # Imported here so the module loads without httpx (tests use fakes).
        from .backend_client import BackendError

        key = hash_token(token)
        now = time.monotonic()
        with self._lock:
            hit = self._cache.get(key)
            if hit and now - hit[0] < self._cache_seconds:
                return hit[1]
        try:
            user = self._backend.me(token)
        except BackendError as exc:
            if exc.status in (401, 403, 404):  # 404: the account no longer exists
                raise AuthError(401, "Your login has expired. Please log in again.") from exc
            raise AuthError(503, "We could not check your login just now. Please try again.", "backend_unavailable") from exc
        if not user:
            raise AuthError(401, "Your login has expired. Please log in again.")
        with self._lock:
            if len(self._cache) > 5000:  # keep memory bounded
                self._cache.clear()
            self._cache[key] = (now, user)
        return user

    def require(self, authorization: Optional[str]) -> Caller:
        """The signed-in caller, or AuthError(401)."""
        if not authorization or not authorization.lower().startswith("bearer "):
            raise AuthError(401, "Please log in to scan your list.")
        token = authorization[7:].strip()
        if not token:
            raise AuthError(401, "Please log in to scan your list.")

        user = self._lookup(token)
        user_id = str(user.get("_id") or user.get("id") or "")
        if not user_id:
            raise AuthError(401, "Your login has expired. Please log in again.")
        if str(user.get("status") or "active") == "blocked":
            raise AuthError(403, "This account can't use the scanner.", "blocked")
        return Caller(user_id=user_id, token=token, role=str(user.get("role") or "customer"), name=str(user.get("name") or ""))
