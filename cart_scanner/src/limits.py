"""
Scans per customer per day (SCANS_PER_DAY), counted in Indian time so the
count starts again at midnight IST.

The count lives in the backend's Redis, so it holds across both workers and
every container. A scan that fails on our side (Gemini or the backend down)
is given back. If Redis itself can't be reached the scan is allowed and a
warning is logged — a Redis hiccup shouldn't switch the scanner off for
everyone, and every scan still needs a login.
"""

from __future__ import annotations

import logging
import threading
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

logger = logging.getLogger("cart_scanner")

IST = timezone(timedelta(hours=5, minutes=30))
KEY_PREFIX = "scanner:scans"
KEY_TTL_SECONDS = 2 * 24 * 60 * 60  # long enough to cover the whole day, then gone


class LimitReached(Exception):
    def __init__(self, per_day: int) -> None:
        super().__init__(f"Daily scan limit of {per_day} reached")
        self.per_day = per_day


def day_key(user_id: str, now: Optional[datetime] = None) -> str:
    today = (now or datetime.now(timezone.utc)).astimezone(IST).strftime("%Y-%m-%d")
    return f"{KEY_PREFIX}:{user_id}:{today}"


class MemoryCounter:
    """A stand-in for Redis (incr / decr / expire) for local work and tests. One process only."""

    def __init__(self) -> None:
        self.values: dict[str, int] = {}
        self._lock = threading.Lock()

    def incr(self, key: str) -> int:
        with self._lock:
            self.values[key] = self.values.get(key, 0) + 1
            return self.values[key]

    def decr(self, key: str) -> int:
        with self._lock:
            self.values[key] = self.values.get(key, 0) - 1
            return self.values[key]

    def expire(self, key: str, seconds: int) -> bool:
        return True


def redis_counter(host: str, port: int, password: str) -> Any:
    """The backend's Redis, as a counter."""
    import redis

    return redis.Redis(host=host, port=port, password=password or None, socket_timeout=2, socket_connect_timeout=2)


class DailyLimit:
    def __init__(self, counter: Any, per_day: int) -> None:
        self._counter = counter
        self.per_day = per_day

    def take(self, user_id: str, now: Optional[datetime] = None) -> int:
        """Count one scan. Returns how many are left today; raises LimitReached when there are none."""
        key = day_key(user_id, now)
        try:
            used = int(self._counter.incr(key))
            if used == 1:
                self._counter.expire(key, KEY_TTL_SECONDS)
        except Exception as exc:  # Redis down: allow, but say so in the logs
            logger.warning("Scan limit not checked (counter unavailable): %s", exc)
            return self.per_day

        if used > self.per_day:
            self._safe_decr(key)
            raise LimitReached(self.per_day)
        return self.per_day - used

    def give_back(self, user_id: str, now: Optional[datetime] = None) -> None:
        """Undo one take() — for a scan that failed on our side."""
        self._safe_decr(day_key(user_id, now))

    def _safe_decr(self, key: str) -> None:
        try:
            self._counter.decr(key)
        except Exception as exc:
            logger.warning("Scan limit not updated (counter unavailable): %s", exc)
