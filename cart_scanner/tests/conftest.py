"""
Test fakes. Nothing here talks to Gemini, the backend or Redis:

    FakeGemini    scripted answers (the files in fixtures/), or an error
    FakeBackend   /auth/me for a few logins, and /products/match on a tiny catalogue
    MemoryCounter the daily-limit counter, in memory (src/limits.py)
"""

from __future__ import annotations

import os
import re
import sys
from pathlib import Path
from typing import Any, Optional

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
os.environ.setdefault("GEMINI_API_KEY", "")

from src.auth import Authenticator, Caller  # noqa: E402
from src.backend_client import BackendError  # noqa: E402
from src.config import Settings  # noqa: E402
from src.limits import DailyLimit, MemoryCounter  # noqa: E402
from src.service import ScanService  # noqa: E402

FIXTURES = Path(__file__).parent / "fixtures"

# Real photo headers (the rest of the bytes don't matter: Gemini is faked).
JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 64
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
PDF = b"%PDF-1.7\n" + b"\x00" * 64
GIF = b"GIF89a" + b"\x00" * 64

USERS = {
    "tok-asha": {"_id": "u-asha", "name": "Asha Verma", "role": "customer", "status": "active"},
    "tok-ravi": {"_id": "u-ravi", "name": "Ravi Kumar", "role": "customer"},
    "tok-blocked": {"_id": "u-blocked", "name": "Blocked", "role": "customer", "status": "blocked"},
}


def fixture(name: str) -> str:
    return (FIXTURES / name).read_text(encoding="utf-8")


def _key(name: str) -> str:
    return re.sub(r"[^a-zऀ-ॿ]+", "", name.casefold())


def _product(pid: str, brand: Optional[str], options: list[dict[str, Any]]) -> dict[str, Any]:
    return {"productId": pid, "slug": pid, "name": pid, "brand": brand, "imageUrl": None,
            "inStock": any(o["inStock"] for o in options), "options": options}


def _option(vid: Optional[str], label: Optional[str], key: str, price: int, stock: int) -> dict[str, Any]:
    return {"variantId": vid, "label": label, "sizeKey": key, "price": price, "mrp": price,
            "discountPct": 0, "stock": stock, "inStock": stock > 0, "lowStock": False, "imageUrl": None}


GHEE = {
    "status": "matched", "match": "exact", "singleSize": False,
    "sizes": [{"key": "500g", "label": "500 g", "inStock": True, "productCount": 2},
              {"key": "1000g", "label": "1 kg", "inStock": True, "productCount": 2}],
    "products": [_product("ghee-a", "Brand A", [_option("v1", "500 g", "500g", 300, 5), _option("v2", "1 kg", "1000g", 550, 2)]),
                 _product("ghee-b", "Brand B", [_option("v3", "500 g", "500g", 280, 0), _option("v4", "1 kg", "1000g", 520, 4)])],
}
CATALOG: dict[str, dict[str, Any]] = {
    "ghee": GHEE,
    "desighee": GHEE,
    "kapoor": {"status": "matched", "match": "exact", "singleSize": True,
               "sizes": [{"key": "standard", "label": None, "inStock": True, "productCount": 1}],
               "products": [_product("kapoor", None, [_option(None, None, "standard", 40, 10)])]},
    "agarbatti": {"status": "matched", "match": "exact", "singleSize": False,
                  "sizes": [{"key": "50g", "label": "50 g", "inStock": True, "productCount": 1},
                            {"key": "100g", "label": "100 g", "inStock": True, "productCount": 2}],
                  "products": [_product("agarbatti-a", "Brand A", [_option("v5", "100 g", "100g", 60, 9)])]},
    "mustardoil": {"status": "matched", "match": "exact", "singleSize": True,
                   "sizes": [{"key": "1000ml", "label": "1 L", "inStock": False, "productCount": 1}],
                   "products": [_product("oil", "Brand C", [_option("v6", "1 L", "1000ml", 200, 0)])]},
    "roli": {"status": "matched", "match": "close", "singleSize": True,
             "sizes": [{"key": "standard", "label": None, "inStock": True, "productCount": 1}],
             "products": [_product("roli", None, [_option(None, None, "standard", 20, 50)])]},
}


class FakeGemini:
    def __init__(self, *answers: str, available: bool = True) -> None:
        self.answers = list(answers)
        self.calls: list[dict[str, Any]] = []
        self.error: Optional[Exception] = None
        self._available = available

    @property
    def available(self) -> bool:
        return self._available

    def generate_json(self, system: str, prompt: str, schema: dict[str, Any], attachment: Optional[tuple[bytes, str]] = None) -> str:
        self.calls.append({"system": system, "prompt": prompt, "schema": schema, "attachment": attachment})
        if self.error:
            raise self.error
        return self.answers.pop(0) if self.answers else '{"readable": true, "lines": []}'


class FakeBackend:
    def __init__(self) -> None:
        self.calls: list[Any] = []
        self.fail: Optional[Exception] = None
        self.short_answer = False  # answer fewer items than asked

    def me(self, token: str) -> dict[str, Any]:
        self.calls.append("me")
        user = USERS.get(token)
        if not user:
            raise BackendError(401, "Invalid token")
        return dict(user)

    def match(self, token: str, items: list[dict[str, Any]]) -> list[dict[str, Any]]:
        self.calls.append(("match", items))
        if self.fail:
            raise self.fail
        if token not in USERS:
            raise BackendError(401, "Invalid token")
        answers = [CATALOG.get(_key(i["name"]), {"status": "not_found", "match": None, "sizes": [], "products": []}) for i in items]
        return answers[:-1] if self.short_answer else answers


@pytest.fixture
def settings() -> Settings:
    return Settings(gemini_api_key="test-key", scans_per_day=3, max_upload_mb=1, max_text_chars=500, max_items=30)


@pytest.fixture
def backend() -> FakeBackend:
    return FakeBackend()


@pytest.fixture
def counter() -> MemoryCounter:
    return MemoryCounter()


@pytest.fixture
def make_service(backend: FakeBackend, counter: MemoryCounter, settings: Settings):
    def make(gemini: FakeGemini, **overrides: Any) -> ScanService:
        cfg = Settings(**{**settings.__dict__, **overrides}) if overrides else settings
        return ScanService(gemini, backend, DailyLimit(counter, cfg.scans_per_day), cfg)

    return make


@pytest.fixture
def asha() -> Caller:
    return Caller(user_id="u-asha", token="tok-asha", name="Asha Verma")


@pytest.fixture
def authenticator(backend: FakeBackend) -> Authenticator:
    return Authenticator(backend, cache_seconds=60)
