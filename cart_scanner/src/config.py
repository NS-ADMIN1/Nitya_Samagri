"""
Settings for the list scanner, read once from the environment (or a .env
file when running locally). Every other module takes what it needs from
`get_settings()` instead of reading os.environ itself, so the full list of
settings lives here and in .env.example.
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from functools import lru_cache

try:  # python-dotenv is in requirements.txt; tests run without it.
    from dotenv import load_dotenv

    load_dotenv()
except ImportError:  # pragma: no cover
    pass

DEFAULT_ORIGINS = (
    "https://nityasamagri.in",
    "https://www.nityasamagri.in",
    "http://localhost:3000",
)


def _list(value: str | None, default: tuple[str, ...]) -> list[str]:
    if not value:
        return list(default)
    return [part.strip() for part in value.split(",") if part.strip()]


def _int(name: str, default: int) -> int:
    raw = os.environ.get(name, "").strip()
    if not raw:
        return default
    try:
        return int(raw)
    except ValueError as exc:
        raise RuntimeError(f"{name} must be a whole number, got {raw!r}") from exc


@dataclass(frozen=True)
class Settings:
    # Gemini reads the photo. With no key, photo scans are switched off but a
    # typed list still works (read without AI, then matched as usual).
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.6-flash"
    gemini_timeout_seconds: int = 45

    # The main backend API: login check and product matching. In production
    # BACKEND_ACTIVE_FILE points at devops/nginx/active/api-backend.conf so
    # calls follow the live blue/green color; BACKEND_API_URL is the fallback.
    backend_api_url: str = "http://localhost:4000/api/v1"
    backend_active_file: str = ""
    backend_timeout_seconds: int = 15

    # The backend's Redis, for the daily scan limit. Empty host: counted in
    # memory instead (one process only — for local work and tests).
    redis_host: str = ""
    redis_port: int = 6379
    redis_password: str = ""

    allowed_origins: list[str] = field(default_factory=lambda: list(DEFAULT_ORIGINS))

    # Limits
    scans_per_day: int = 20          # per customer, counted in Indian time
    max_upload_mb: int = 8           # photo or PDF
    max_text_chars: int = 2000       # a typed list
    max_items: int = 30              # items matched from one list (the backend's limit per request)
    auth_cache_seconds: int = 60     # how long a checked login is trusted
    port: int = 5100

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    env = os.environ
    return Settings(
        gemini_api_key=(env.get("GEMINI_API_KEY") or env.get("GOOGLE_API_KEY") or "").strip(),
        gemini_model=env.get("GEMINI_MODEL", "").strip() or Settings.gemini_model,
        gemini_timeout_seconds=_int("GEMINI_TIMEOUT_SECONDS", Settings.gemini_timeout_seconds),
        backend_api_url=(env.get("BACKEND_API_URL", "").strip() or Settings.backend_api_url).rstrip("/"),
        backend_active_file=env.get("BACKEND_ACTIVE_FILE", "").strip(),
        backend_timeout_seconds=_int("BACKEND_TIMEOUT_SECONDS", Settings.backend_timeout_seconds),
        redis_host=env.get("REDIS_HOST", "").strip(),
        redis_port=_int("REDIS_PORT", Settings.redis_port),
        redis_password=env.get("REDIS_PASSWORD", "").strip(),
        allowed_origins=_list(env.get("ALLOWED_ORIGINS"), DEFAULT_ORIGINS),
        scans_per_day=_int("SCANS_PER_DAY", Settings.scans_per_day),
        max_upload_mb=_int("MAX_UPLOAD_MB", Settings.max_upload_mb),
        max_text_chars=_int("MAX_TEXT_CHARS", Settings.max_text_chars),
        max_items=min(_int("MAX_ITEMS", Settings.max_items), 30),
        auth_cache_seconds=_int("AUTH_CACHE_SECONDS", Settings.auth_cache_seconds),
        port=_int("PORT", Settings.port),
    )
