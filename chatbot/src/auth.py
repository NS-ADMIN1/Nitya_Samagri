"""
Who is calling.

    customer  — logged in on the storefront (Bearer token from apps/web)
    staff     — logged in on the admin panel (Bearer token from apps/admin)
    guest     — not logged in; may carry an X-Chat-Guest token that this
                service handed out when their chat started
    anonymous — neither

A Bearer token is checked by asking the backend's /auth/me. The answer is
cached for AUTH_CACHE_SECONDS (keyed by a hash of the token, never the
token itself), because the chat checks for new replies every few seconds
and each check would otherwise mean a backend call.

Guest tokens are random and only their SHA-256 is stored on the chat, so a
leaked database row cannot be used to read the chat.
"""

from __future__ import annotations

import hashlib
import re
import secrets
import threading
import time
from dataclasses import dataclass
from typing import Optional

from .backend_client import BackendClient, BackendError
from .config import HELP_CHAT_ROLES, STAFF_ROLES

_GUEST_TOKEN_RE = re.compile(r"^[a-f0-9]{64}$")


class AuthError(Exception):
    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.message = message


@dataclass(frozen=True)
class Caller:
    kind: str  # customer | staff | guest | anonymous
    token: str = ""
    user_id: str = ""
    name: str = ""
    phone: str = ""
    email: str = ""
    role: str = ""
    guest_hash: str = ""  # sha256 of the X-Chat-Guest token, when one was sent

    @property
    def logged_in(self) -> bool:
        return self.kind in ("customer", "staff")

    @property
    def first_name(self) -> str:
        return (self.name or "").split(" ")[0] or "Our team"

    def owner_key(self) -> str:
        """Who owns a chat: the user id when logged in, else the guest token hash."""
        if self.logged_in:
            return f"user:{self.user_id}"
        return f"guest:{self.guest_hash}" if self.guest_hash else ""


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def new_guest_token() -> str:
    return secrets.token_hex(32)


class Authenticator:
    def __init__(self, backend: BackendClient, cache_seconds: int = 60) -> None:
        self._backend = backend
        self._cache_seconds = cache_seconds
        self._cache: dict[str, tuple[float, dict]] = {}
        self._lock = threading.Lock()

    def _lookup(self, token: str) -> dict:
        key = hash_token(token)
        now = time.monotonic()
        with self._lock:
            hit = self._cache.get(key)
            if hit and now - hit[0] < self._cache_seconds:
                return hit[1]
        try:
            user = self._backend.me(token)
        except BackendError as exc:
            if exc.status in (401, 403):
                raise AuthError(401, "Your login has expired. Please log in again.") from exc
            raise AuthError(503, "We could not check your login just now. Please try again.") from exc
        if not user:
            raise AuthError(401, "Your login has expired. Please log in again.")
        with self._lock:
            if len(self._cache) > 5000:  # keep memory bounded
                self._cache.clear()
            self._cache[key] = (now, user)
        return user

    def resolve(self, authorization: Optional[str], guest_token: Optional[str]) -> Caller:
        guest_hash = ""
        if guest_token and _GUEST_TOKEN_RE.match(guest_token.strip()):
            guest_hash = hash_token(guest_token.strip())

        if authorization and authorization.lower().startswith("bearer "):
            token = authorization[7:].strip()
            if token:
                user = self._lookup(token)
                role = str(user.get("role") or "customer")
                return Caller(
                    kind="staff" if role in STAFF_ROLES else "customer",
                    token=token,
                    user_id=str(user.get("_id") or user.get("id") or ""),
                    name=str(user.get("name") or ""),
                    phone=str(user.get("phone") or ""),
                    email=str(user.get("email") or ""),
                    role=role,
                    guest_hash=guest_hash,
                )

        if guest_hash:
            return Caller(kind="guest", guest_hash=guest_hash)
        return Caller(kind="anonymous")


def require_help_chat_staff(caller: Caller) -> None:
    if not caller.logged_in:
        raise AuthError(401, "Please log in to the admin panel.")
    if caller.role not in HELP_CHAT_ROLES:
        raise AuthError(403, "Your role does not have access to Help chats.")
