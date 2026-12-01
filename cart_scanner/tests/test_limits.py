"""Scans per customer per day, counted in Indian time."""

from datetime import datetime, timezone

import pytest

from src.limits import KEY_TTL_SECONDS, DailyLimit, LimitReached, MemoryCounter, day_key


def test_counts_down_and_stops_at_the_limit():
    counter = MemoryCounter()
    limit = DailyLimit(counter, per_day=2)
    assert [limit.take("u1"), limit.take("u1")] == [1, 0]
    with pytest.raises(LimitReached):
        limit.take("u1")
    assert counter.values[day_key("u1")] == 2  # a refused scan isn't counted


def test_each_customer_has_their_own_count():
    limit = DailyLimit(MemoryCounter(), per_day=1)
    limit.take("u1")
    assert limit.take("u2") == 0


def test_a_scan_can_be_given_back():
    limit = DailyLimit(MemoryCounter(), per_day=1)
    limit.take("u1")
    limit.give_back("u1")
    assert limit.take("u1") == 0


def test_the_day_is_indian_time():
    # 20:00 UTC on 1 Dec is already 01:30 on 2 Dec in India
    assert day_key("u1", datetime(2026, 12, 1, 20, 0, tzinfo=timezone.utc)).endswith(":2026-12-02")
    assert day_key("u1", datetime(2026, 12, 1, 18, 0, tzinfo=timezone.utc)).endswith(":2026-12-01")


def test_the_count_expires_on_its_own():
    class Recording(MemoryCounter):
        def __init__(self):
            super().__init__()
            self.expiry = {}

        def expire(self, key, seconds):
            self.expiry[key] = seconds
            return True

    counter = Recording()
    DailyLimit(counter, per_day=5).take("u1")
    assert counter.expiry == {day_key("u1"): KEY_TTL_SECONDS}


def test_redis_down_lets_the_scan_through():
    class Broken:
        def incr(self, key):
            raise ConnectionError("redis down")

        def decr(self, key):
            raise ConnectionError("redis down")

    limit = DailyLimit(Broken(), per_day=5)
    assert limit.take("u1") == 5
    limit.give_back("u1")  # doesn't raise either
