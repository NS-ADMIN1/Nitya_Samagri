"""
Settings for the help chat service, read once from the environment (or a
.env file when running locally). Every other module takes what it needs
from `get_settings()` instead of reading os.environ itself, so the full list
of settings lives here and in .env.example.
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

# Staff roles that may open the Help chats inbox. apps/admin/lib/nav.ts
# (HELP_CHAT_ROLES) shows the menu item to the same roles — keep in step.
HELP_CHAT_ROLES = ("super_admin", "admin", "support")

# Every staff role the backend knows (backend/src/config/permissions.ts).
STAFF_ROLES = ("super_admin", "admin", "order_manager", "warehouse", "support", "pandit")

DEFAULT_ORIGINS = (
    "https://nityasamagri.in",
    "https://www.nityasamagri.in",
    "https://adminns.in",
    "https://www.adminns.in",
    "http://localhost:3000",
    "http://localhost:3001",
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
    # AI provider. With no key the service still runs, but every chat goes
    # straight to the team instead of the assistant.
    ai_api_key: str = ""
    anthropic_model: str = "claude-sonnet-4-6"

    # Database — the same MongoDB as the backend; this service only uses its
    # own chat_* collections.
    mongo_uri: str = ""
    mongo_db: str = "nityasamagri"

    # The main backend API. In production BACKEND_ACTIVE_FILE points at
    # devops/nginx/active/api-backend.conf so calls follow the live
    # blue/green color; BACKEND_API_URL is the fallback.
    backend_api_url: str = "http://localhost:4000/api/v1"
    backend_active_file: str = ""
    backend_timeout_seconds: int = 10

    allowed_origins: list[str] = field(default_factory=lambda: list(DEFAULT_ORIGINS))

    # Customer photos (S3, private; shown through expiring links).
    aws_region: str = "ap-south-1"
    aws_s3_bucket: str = ""
    photo_url_seconds: int = 3600

    # Limits
    max_bot_turns: int = 20          # assistant replies per chat before it hands over
    auth_cache_seconds: int = 60     # how long a checked login is trusted
    port: int = 5000


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    env = os.environ
    return Settings(
        ai_api_key=(env.get("AI_API_KEY") or env.get("ANTHROPIC_API_KEY") or "").strip(),
        anthropic_model=env.get("ANTHROPIC_MODEL", "").strip() or Settings.anthropic_model,
        mongo_uri=env.get("MONGO_URI", "").strip(),
        mongo_db=env.get("MONGO_DB", "").strip() or Settings.mongo_db,
        backend_api_url=(env.get("BACKEND_API_URL", "").strip() or Settings.backend_api_url).rstrip("/"),
        backend_active_file=env.get("BACKEND_ACTIVE_FILE", "").strip(),
        backend_timeout_seconds=_int("BACKEND_TIMEOUT_SECONDS", Settings.backend_timeout_seconds),
        allowed_origins=_list(env.get("ALLOWED_ORIGINS"), DEFAULT_ORIGINS),
        aws_region=env.get("AWS_REGION", "").strip() or Settings.aws_region,
        aws_s3_bucket=env.get("AWS_S3_BUCKET", "").strip(),
        photo_url_seconds=_int("PHOTO_URL_SECONDS", Settings.photo_url_seconds),
        max_bot_turns=_int("MAX_BOT_TURNS", Settings.max_bot_turns),
        auth_cache_seconds=_int("AUTH_CACHE_SECONDS", Settings.auth_cache_seconds),
        port=_int("PORT", Settings.port),
    )
