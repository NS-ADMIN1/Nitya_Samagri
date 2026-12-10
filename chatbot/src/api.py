"""
HTTP API of the help chat service (FastAPI), served at chat.nityasamagri.in
behind devops/nginx/sites/chatbot.conf.

Run:   uvicorn --factory src.api:create_app --host 0.0.0.0 --port 5000

Customer endpoints   /api/chat/...          used by apps/web/lib/chatApi.ts
Team endpoints       /api/chat/admin/...    used by apps/admin/lib/helpChats.ts
Health               /health

Every answer uses the backend's envelope: {"success": true, "data": …} or
{"success": false, "message": "…"}.
"""

from __future__ import annotations

import logging
from typing import Any, Optional

from fastapi import FastAPI, File, Header, Query, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from starlette.exceptions import HTTPException as StarletteHTTPException

from .auth import Authenticator, AuthError, Caller
from .backend_client import BackendClient
from .config import Settings, get_settings
from .photos import MAX_PHOTO_BYTES, PhotoError, PhotoStorage
from .service import ChatService, ServiceError

logger = logging.getLogger("chatbot")


# ── request bodies ────────────────────────────────────────────────────────────
class StartBody(BaseModel):
    topic: str
    orderId: Optional[str] = None
    text: Optional[str] = None


class TextBody(BaseModel):
    text: Optional[str] = None


class FeedbackBody(BaseModel):
    solved: Optional[bool] = None


class PriorityBody(BaseModel):
    priority: Optional[str] = None


class DecisionBody(BaseModel):
    decision: Optional[str] = None
    note: Optional[str] = None
    # Refund requests only: rupees to send back. Leave out to refund everything that is left.
    refundAmount: Optional[float] = None


class RefundBody(BaseModel):
    amount: Optional[float] = None  # rupees; leave out to refund everything that is left


def ok(data: Any) -> dict[str, Any]:
    return {"success": True, "data": data}


def _fail(status: int, message: str) -> JSONResponse:
    return JSONResponse(status_code=status, content={"success": False, "message": message})


def build_service(settings: Settings) -> tuple[ChatService, Authenticator, Any]:
    """The real wiring: MongoDB, the backend, S3 and the Anthropic-powered agents."""
    from .graph import run_agents
    from .llm import AnthropicLLM, LLMUnavailable
    from .store import MongoStore

    if not settings.mongo_uri:
        raise RuntimeError("MONGO_URI is required")

    llm = AnthropicLLM(settings.ai_api_key, settings.anthropic_model)
    if not llm.available:
        logger.warning("AI_API_KEY is not set: every chat will go straight to the team.")

    def resolver(state, toolbox):  # type: ignore[no-untyped-def]
        if not llm.available:
            raise LLMUnavailable("AI_API_KEY is not set")
        return run_agents(state, llm, toolbox)

    backend = BackendClient(settings)
    service = ChatService(
        store=MongoStore(settings.mongo_uri, settings.mongo_db),
        backend=backend,
        photos=PhotoStorage(settings.aws_s3_bucket, settings.aws_region, settings.photo_url_seconds),
        settings=settings,
        resolver=resolver,
    )
    return service, Authenticator(backend, settings.auth_cache_seconds), llm


def create_app(
    service: Optional[ChatService] = None,
    authenticator: Optional[Authenticator] = None,
    settings: Optional[Settings] = None,
    assistant_available: bool = True,
) -> FastAPI:
    settings = settings or get_settings()
    if service is None or authenticator is None:
        service, authenticator, llm = build_service(settings)
        assistant_available = llm.available

    svc: ChatService = service
    auth: Authenticator = authenticator

    app = FastAPI(title="Nitya Samagri help chat", version="1.0.0", docs_url=None, redoc_url=None)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_origins,
        allow_methods=["GET", "POST", "PATCH", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-Chat-Guest"],
        max_age=600,
    )

    @app.exception_handler(ServiceError)
    async def _service_error(_: Request, exc: ServiceError) -> JSONResponse:
        return _fail(exc.status, exc.message)

    @app.exception_handler(AuthError)
    async def _auth_error(_: Request, exc: AuthError) -> JSONResponse:
        return _fail(exc.status, exc.message)

    @app.exception_handler(PhotoError)
    async def _photo_error(_: Request, exc: PhotoError) -> JSONResponse:
        return _fail(exc.status, exc.message)

    @app.exception_handler(RequestValidationError)
    async def _bad_request(_: Request, exc: RequestValidationError) -> JSONResponse:
        return _fail(400, "Invalid request.")

    @app.exception_handler(StarletteHTTPException)
    async def _http_error(_: Request, exc: StarletteHTTPException) -> JSONResponse:
        return _fail(exc.status_code, "Not found." if exc.status_code == 404 else str(exc.detail))

    @app.exception_handler(Exception)
    async def _unexpected(_: Request, exc: Exception) -> JSONResponse:
        logger.exception("Unhandled error", exc_info=exc)
        return _fail(500, "Something went wrong. Please try again.")

    def caller_of(authorization: Optional[str], guest: Optional[str]) -> Caller:
        return auth.resolve(authorization, guest)

    # ── health ────────────────────────────────────────────────────────────
    @app.get("/health")
    def health() -> JSONResponse:
        database = svc.store.ping()
        return JSONResponse(
            status_code=200 if database else 503,
            content={"status": "ok" if database else "degraded", "database": database, "assistant": assistant_available},
        )

    # ── customer ──────────────────────────────────────────────────────────
    @app.post("/api/chat/conversations")
    def start(body: StartBody, authorization: Optional[str] = Header(None), x_chat_guest: Optional[str] = Header(None)):
        return ok(svc.start(caller_of(authorization, x_chat_guest), body.topic, body.orderId, body.text))

    @app.get("/api/chat/conversations")
    def list_mine(authorization: Optional[str] = Header(None), x_chat_guest: Optional[str] = Header(None)):
        return ok(svc.list_mine(caller_of(authorization, x_chat_guest)))

    @app.get("/api/chat/conversations/{conversation_id}")
    def get_chat(conversation_id: str, authorization: Optional[str] = Header(None), x_chat_guest: Optional[str] = Header(None)):
        return ok(svc.get(caller_of(authorization, x_chat_guest), conversation_id))

    @app.get("/api/chat/conversations/{conversation_id}/messages")
    def new_messages(
        conversation_id: str,
        after: Optional[str] = Query(None),
        authorization: Optional[str] = Header(None),
        x_chat_guest: Optional[str] = Header(None),
    ):
        return ok(svc.new_messages(caller_of(authorization, x_chat_guest), conversation_id, after))

    @app.post("/api/chat/conversations/{conversation_id}/messages")
    def send(conversation_id: str, body: TextBody, authorization: Optional[str] = Header(None), x_chat_guest: Optional[str] = Header(None)):
        return ok(svc.send(caller_of(authorization, x_chat_guest), conversation_id, body.text))

    @app.post("/api/chat/conversations/{conversation_id}/photos")
    def photo(
        conversation_id: str,
        photo: UploadFile = File(...),
        authorization: Optional[str] = Header(None),
        x_chat_guest: Optional[str] = Header(None),
    ):
        caller = caller_of(authorization, x_chat_guest)
        data = photo.file.read(MAX_PHOTO_BYTES + 1)
        return ok(svc.add_photo(caller, conversation_id, data))

    @app.post("/api/chat/conversations/{conversation_id}/feedback")
    def feedback(conversation_id: str, body: FeedbackBody, authorization: Optional[str] = Header(None), x_chat_guest: Optional[str] = Header(None)):
        return ok(svc.feedback(caller_of(authorization, x_chat_guest), conversation_id, body.solved))

    # ── team (admin panel) ────────────────────────────────────────────────
    @app.get("/api/chat/admin/summary")
    def summary(authorization: Optional[str] = Header(None)):
        return ok(svc.summary(caller_of(authorization, None)))

    @app.get("/api/chat/admin/conversations")
    def inbox(
        view: str = Query("open"),
        q: str = Query(""),
        page: int = Query(1),
        limit: int = Query(25),
        authorization: Optional[str] = Header(None),
    ):
        return ok(svc.inbox(caller_of(authorization, None), view, q, page, limit))

    @app.get("/api/chat/admin/conversations/{conversation_id}")
    def detail(conversation_id: str, authorization: Optional[str] = Header(None)):
        return ok(svc.detail(caller_of(authorization, None), conversation_id))

    @app.patch("/api/chat/admin/conversations/{conversation_id}")
    def priority(conversation_id: str, body: PriorityBody, authorization: Optional[str] = Header(None)):
        return ok(svc.set_priority(caller_of(authorization, None), conversation_id, body.priority))

    @app.post("/api/chat/admin/conversations/{conversation_id}/reply")
    def reply(conversation_id: str, body: TextBody, authorization: Optional[str] = Header(None)):
        return ok(svc.reply(caller_of(authorization, None), conversation_id, body.text))

    @app.post("/api/chat/admin/conversations/{conversation_id}/note")
    def note(conversation_id: str, body: TextBody, authorization: Optional[str] = Header(None)):
        return ok(svc.note(caller_of(authorization, None), conversation_id, body.text))

    @app.post("/api/chat/admin/conversations/{conversation_id}/assign")
    def assign(conversation_id: str, authorization: Optional[str] = Header(None)):
        return ok(svc.assign(caller_of(authorization, None), conversation_id))

    @app.post("/api/chat/admin/conversations/{conversation_id}/solve")
    def solve(conversation_id: str, authorization: Optional[str] = Header(None)):
        return ok(svc.solve(caller_of(authorization, None), conversation_id))

    # Approving a REFUND request sends the money (backend POST /payments/refund,
    # with the team member's own login). Approving a RETURN request does not.
    @app.post("/api/chat/admin/requests/{request_id}/decision")
    def decide(request_id: str, body: DecisionBody, authorization: Optional[str] = Header(None)):
        return ok(svc.decide(caller_of(authorization, None), request_id, body.decision, body.note, body.refundAmount))

    # Send the refund for a request that is already approved (a return whose item is back).
    @app.post("/api/chat/admin/requests/{request_id}/refund")
    def refund(request_id: str, body: RefundBody, authorization: Optional[str] = Header(None)):
        return ok(svc.refund_request(caller_of(authorization, None), request_id, body.amount))

    return app
