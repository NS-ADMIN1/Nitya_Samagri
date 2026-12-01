"""
The scan, step by step:

    login (api.py) → daily limit → read the list (Gemini) → tidy and join
    repeats → match every name with the backend → answer

The answer pairs each item the customer wrote with what the backend found
for it: the real products, the pack sizes on offer, each brand's price and
stock. The AI only reads names; it never decides products, sizes or prices.
Items the shop doesn't have are kept on the list as "not_found", never
dropped quietly.

What failed on our side (Gemini or the backend down) doesn't use up one of
the customer's scans for the day.
"""

from __future__ import annotations

import logging
import secrets
import time
from typing import Any, Optional, Protocol

from .auth import Caller
from .config import Settings
from .gemini import AIUnavailable
from .limits import DailyLimit, LimitReached
from .normalize import ListItem, build_items
from .reader import JsonReader, Unreadable, read_photo, read_text
from .schemas import ListReading
from .uploads import check_upload

logger = logging.getLogger("cart_scanner")


class ScanError(Exception):
    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message


class Matcher(Protocol):
    def match(self, token: str, items: list[dict[str, Any]]) -> list[dict[str, Any]]: ...


MESSAGES = {
    "photo_off": "Photo scanning isn't available right now. You can type your list instead.",
    "ai_busy": "The scanner is busy right now. Please try again, or type your list instead.",
    "unreadable": "We couldn't read this photo. Please try again in good light, with the whole list in the frame.",
    "daily_limit": "You've used all of today's photo scans. You can still type your list, or scan again tomorrow.",
    "backend": "We read your list but couldn't check our shop just now. Please try again in a moment.",
    "login": "Your login has expired. Please log in again.",
    "empty_list": "Please type at least one item.",
}


def _list(value: Any) -> list[Any]:
    return value if isinstance(value, list) else []


def match_view(answer: dict[str, Any]) -> dict[str, Any]:
    """The backend's answer for one item, passed on as is (only its shape is made safe)."""
    status = answer.get("status") if answer.get("status") in ("matched", "not_found") else "not_found"
    products = _list(answer.get("products")) if status == "matched" else []
    return {
        "status":        status if products else "not_found",
        "match":         answer.get("match") if products else None,
        "sizes":         _list(answer.get("sizes")) if products else [],
        "singleSize":    bool(answer.get("singleSize")) if products else False,
        "suggestedSize": answer.get("suggestedSize") if products else None,
        "products":      products,
    }


def item_view(item: ListItem, answer: dict[str, Any]) -> dict[str, Any]:
    return {
        "id":          item.id,
        "name":        item.name,
        "written":     item.written,
        "qty":         item.qty,
        "sizeWritten": item.size,
        "nameChanged": item.name_changed,
        "repeats":     item.repeats,
        "language":    item.language,
        "confidence":  item.confidence,
        "match":       match_view(answer),
    }


class ScanService:
    def __init__(self, ai: JsonReader, backend: Matcher, limit: DailyLimit, settings: Settings) -> None:
        self.ai = ai
        self.backend = backend
        self.limit = limit
        self.settings = settings

    @property
    def photo_scanning(self) -> bool:
        return self.ai.available

    # ── a photo or PDF ────────────────────────────────────────────────────
    def scan_photo(self, caller: Caller, data: bytes) -> dict[str, Any]:
        upload = check_upload(data, self.settings.max_upload_bytes)  # UploadError → 400/413/415
        if not self.ai.available:
            raise ScanError(503, "ai_unavailable", MESSAGES["photo_off"])

        try:
            left = self.limit.take(caller.user_id)
        except LimitReached:
            raise ScanError(429, "daily_limit", MESSAGES["daily_limit"]) from None

        started = time.monotonic()
        try:
            reading = read_photo(self.ai, upload)
        except AIUnavailable:
            self.limit.give_back(caller.user_id)
            raise ScanError(503, "ai_unavailable", MESSAGES["ai_busy"]) from None
        except Unreadable:
            raise ScanError(422, "unreadable", MESSAGES["unreadable"]) from None

        if not reading.readable and not reading.lines:
            raise ScanError(422, "unreadable", MESSAGES["unreadable"])
        return self._finish(caller, reading, "photo", True, left, started)

    # ── a typed list ──────────────────────────────────────────────────────
    def scan_text(self, caller: Caller, text: Optional[str]) -> dict[str, Any]:
        text = (text or "").strip()
        if not text:
            raise ScanError(400, "empty_list", MESSAGES["empty_list"])
        if len(text) > self.settings.max_text_chars:
            raise ScanError(413, "list_too_long", f"Please keep the list under {self.settings.max_text_chars} characters.")

        # A typed list always works. Within the daily limit Gemini reads it
        # (spellings fixed, Hindi read); past it, it is read without AI.
        try:
            left = self.limit.take(caller.user_id)
            within_limit = True
        except LimitReached:
            left, within_limit = 0, False

        started = time.monotonic()
        reading, used_ai = read_text(self.ai, text, use_ai=within_limit)
        if within_limit and not used_ai:
            self.limit.give_back(caller.user_id)  # read without AI: costs nothing
            left += 1
        return self._finish(caller, reading, "text", used_ai, left, started)

    # ── shared ────────────────────────────────────────────────────────────
    def _finish(
        self, caller: Caller, reading: ListReading, source: str, used_ai: bool, left: int, started: float
    ) -> dict[str, Any]:
        items, info = build_items(reading.lines, self.settings.max_items)
        result: dict[str, Any] = {
            "scanId":         f"scan_{secrets.token_hex(8)}",
            "source":         source,
            "readWith":       "ai" if used_ai else "basic",
            "linesRead":      info.lines_read,
            "repeatsMerged":  info.repeats_merged,
            "truncated":      info.truncated,
            "maxItems":       self.settings.max_items,
            "scansLeftToday": max(0, left),
            "empty":          not items,
            "items":          [],
        }
        if not items:
            self._log(caller, result, started, matched=0)
            return result

        try:
            answers = self.backend.match(caller.token, [item.match_request() for item in items])
        except Exception as exc:
            from .backend_client import BackendError

            if isinstance(exc, BackendError) and exc.status in (401, 403):
                raise ScanError(401, "login_required", MESSAGES["login"]) from None
            if used_ai:
                self.limit.give_back(caller.user_id)
            logger.warning("Product matching failed: %s", exc)
            raise ScanError(502, "backend_unavailable", MESSAGES["backend"]) from None

        result["items"] = [item_view(item, answers[i] if i < len(answers) else {}) for i, item in enumerate(items)]
        self._log(caller, result, started, matched=sum(1 for i in result["items"] if i["match"]["status"] == "matched"))
        return result

    @staticmethod
    def _log(caller: Caller, result: dict[str, Any], started: float, matched: int) -> None:
        # Counts only: never the photo, the list or the item names.
        logger.info(
            "scan user=%s source=%s read_with=%s lines=%d items=%d matched=%d ms=%d",
            caller.user_id, result["source"], result["readWith"], result["linesRead"],
            len(result["items"]), matched, int((time.monotonic() - started) * 1000),
        )
