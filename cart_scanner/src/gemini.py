"""
Thin wrapper around the Gemini API (Google's `google-genai` SDK), used to
read a list from a photo, a PDF or typed text.

  - The client is created when first needed, not at import, so the service
    and the tests start without a key. With no GEMINI_API_KEY, photo scans
    are switched off and typed lists are read without AI.
  - It asks for JSON in a fixed shape (schemas.READING_SCHEMA). The answer is
    still checked again in reader.py, so a wrong answer is dropped, never used.
  - One retry on a busy or timed-out call. Any failure becomes AIUnavailable,
    and the customer is told to try again or type the list.
  - The photo is sent once and not kept by this service.
"""

from __future__ import annotations

import logging
from typing import Any, Optional

logger = logging.getLogger("cart_scanner")

_RETRY_STATUS = {408, 429, 500, 502, 503, 504}
MAX_OUTPUT_TOKENS = 4096


class AIUnavailable(Exception):
    """No API key, or Gemini could not be reached or gave no answer."""


def _status(exc: Exception) -> Optional[int]:
    for attr in ("code", "status_code", "status"):
        value = getattr(exc, attr, None)
        if isinstance(value, int):
            return value
    return None


def _worth_retrying(exc: Exception) -> bool:
    status = _status(exc)
    if status is not None:
        return status in _RETRY_STATUS
    text = str(exc).lower()
    return isinstance(exc, TimeoutError) or "timeout" in text or "timed out" in text or "unavailable" in text


class GeminiClient:
    # How the JSON shape is asked for. The current SDK takes `response_format`;
    # older 2.x releases take `response_mime_type` + `response_json_schema`.
    # If the installed SDK refuses the first, the second is used from then on.
    _STYLES = ("response_format", "response_json_schema")

    def __init__(self, api_key: str, model: str, timeout_seconds: int = 45, client: Any = None) -> None:
        self._api_key = api_key
        self.model = model
        self._timeout_ms = max(5, timeout_seconds) * 1000
        self._client = client
        self._style = 0

    @property
    def available(self) -> bool:
        return bool(self._api_key) or self._client is not None

    def _get_client(self) -> Any:
        if self._client is None:
            if not self._api_key:
                raise AIUnavailable("GEMINI_API_KEY is not set")
            from google import genai

            self._client = genai.Client(api_key=self._api_key, http_options={"timeout": self._timeout_ms})
        return self._client

    def _config(self, system: str, schema: dict[str, Any]) -> dict[str, Any]:
        config: dict[str, Any] = {"system_instruction": system, "max_output_tokens": MAX_OUTPUT_TOKENS}
        if self._STYLES[self._style] == "response_format":
            config["response_format"] = {"text": {"mime_type": "application/json", "schema": schema}}
        else:
            config["response_mime_type"] = "application/json"
            config["response_json_schema"] = schema
        return config

    def generate_json(
        self,
        system: str,
        prompt: str,
        schema: dict[str, Any],
        attachment: Optional[tuple[bytes, str]] = None,
    ) -> str:
        """Gemini's answer text (JSON) for `prompt`, with an optional photo or PDF (bytes, mime type)."""
        parts: list[dict[str, Any]] = []
        if attachment:
            data, mime = attachment
            parts.append({"inline_data": {"mime_type": mime, "data": data}})
        parts.append({"text": prompt})
        contents = [{"role": "user", "parts": parts}]

        client = self._get_client()
        last_error: Exception = AIUnavailable("no answer")
        attempts = 0
        while attempts < 2:
            attempts += 1
            try:
                response = client.models.generate_content(
                    model=self.model, contents=contents, config=self._config(system, schema)
                )
            except Exception as exc:
                if self._refused_style(exc):
                    attempts -= 1  # the request never went out; try the other style
                    continue
                last_error = exc
                if _worth_retrying(exc):
                    continue
                break

            text = getattr(response, "text", None) or ""
            if text.strip():
                return text
            last_error = AIUnavailable("empty answer")

        logger.warning("Gemini unavailable: %s", last_error)
        raise AIUnavailable(str(last_error)) from last_error

    def _refused_style(self, exc: Exception) -> bool:
        """True (and the style switched) when the SDK refused how the JSON shape was asked for."""
        name = self._STYLES[self._style]
        if self._style + 1 < len(self._STYLES) and name in str(exc):
            logger.info("Gemini SDK refused %s; using %s from now on", name, self._STYLES[self._style + 1])
            self._style += 1
            return True
        return False
