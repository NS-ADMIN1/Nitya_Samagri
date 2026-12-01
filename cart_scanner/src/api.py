"""
HTTP API of the AI list scanner (FastAPI). Served at
listscanner.nityasamagri.in (devops/nginx/sites/list_scanner.conf).

Run:   uvicorn --factory src.api:create_app --host 0.0.0.0 --port 5100

    POST /api/scanner/scan        a photo or PDF of the list (form field "photo")
    POST /api/scanner/scan-text   a typed list  {"text": "Desi ghee 1 kg\\nKapoor"}
    GET  /health

Both scan endpoints need the storefront login (Authorization: Bearer …).
Answers use the backend's envelope: {"success": true, "data": …} or
{"success": false, "message": "…", "code": "…"}, where `code` tells the
storefront which screen to show (unreadable, daily_limit, ai_unavailable, …).
"""

from __future__ import annotations

import logging
from typing import Any, Optional

from fastapi import FastAPI, File, Header, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from starlette.exceptions import HTTPException as StarletteHTTPException

from .auth import Authenticator, AuthError
from .backend_client import BackendClient
from .config import Settings, get_settings
from .gemini import GeminiClient
from .limits import DailyLimit, MemoryCounter, redis_counter
from .service import ScanError, ScanService
from .uploads import UploadError

logger = logging.getLogger("cart_scanner")


class TextBody(BaseModel):
    text: Optional[str] = None


def ok(data: Any) -> dict[str, Any]:
    return {"success": True, "data": data}


def _fail(status: int, message: str, code: str) -> JSONResponse:
    return JSONResponse(status_code=status, content={"success": False, "message": message, "code": code})


def build_service(settings: Settings) -> tuple[ScanService, Authenticator]:
    """The real wiring: Gemini, the backend, and the backend's Redis for the daily limit."""
    backend = BackendClient(settings)
    ai = GeminiClient(settings.gemini_api_key, settings.gemini_model, settings.gemini_timeout_seconds)
    if not ai.available:
        logger.warning("GEMINI_API_KEY is not set: photo scans are off; typed lists are read without AI.")

    if settings.redis_host:
        counter: Any = redis_counter(settings.redis_host, settings.redis_port, settings.redis_password)
    else:
        logger.warning("REDIS_HOST is not set: the daily scan limit is counted per process, in memory.")
        counter = MemoryCounter()

    service = ScanService(ai, backend, DailyLimit(counter, settings.scans_per_day), settings)
    return service, Authenticator(backend, settings.auth_cache_seconds)


def create_app(
    service: Optional[ScanService] = None,
    authenticator: Optional[Authenticator] = None,
    settings: Optional[Settings] = None,
) -> FastAPI:
    settings = settings or get_settings()
    if service is None or authenticator is None:
        service, authenticator = build_service(settings)

    svc: ScanService = service
    auth: Authenticator = authenticator

    app = FastAPI(title="Nitya Samagri list scanner", version="1.0.0", docs_url=None, redoc_url=None, openapi_url=None)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_origins,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
        max_age=600,
    )

    @app.exception_handler(ScanError)
    async def _scan_error(_: Request, exc: ScanError) -> JSONResponse:
        return _fail(exc.status, exc.message, exc.code)

    @app.exception_handler(UploadError)
    async def _upload_error(_: Request, exc: UploadError) -> JSONResponse:
        return _fail(exc.status, exc.message, exc.code)

    @app.exception_handler(AuthError)
    async def _auth_error(_: Request, exc: AuthError) -> JSONResponse:
        return _fail(exc.status, exc.message, exc.code)

    @app.exception_handler(RequestValidationError)
    async def _bad_request(_: Request, exc: RequestValidationError) -> JSONResponse:
        return _fail(400, "Please choose a photo of your list, or type the list.", "bad_request")

    @app.exception_handler(StarletteHTTPException)
    async def _http_error(_: Request, exc: StarletteHTTPException) -> JSONResponse:
        return _fail(exc.status_code, "Not found." if exc.status_code == 404 else str(exc.detail), "http_error")

    @app.exception_handler(Exception)
    async def _unexpected(_: Request, exc: Exception) -> JSONResponse:
        logger.exception("Unhandled error", exc_info=exc)
        return _fail(500, "Something went wrong. Please try again.", "server_error")

    # ── health ────────────────────────────────────────────────────────────
    @app.get("/health")
    def health() -> dict[str, Any]:
        return {"status": "ok", "photoScanning": svc.photo_scanning}

    # ── scanning ──────────────────────────────────────────────────────────
    @app.post("/api/scanner/scan")
    def scan(photo: UploadFile = File(...), authorization: Optional[str] = Header(None)):
        caller = auth.require(authorization)  # before anything is done with the file
        data = photo.file.read(settings.max_upload_bytes + 1)
        return ok(svc.scan_photo(caller, data))

    @app.post("/api/scanner/scan-text")
    def scan_text(body: TextBody, authorization: Optional[str] = Header(None)):
        caller = auth.require(authorization)
        return ok(svc.scan_text(caller, body.text))

    return app
