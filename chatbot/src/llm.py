"""
Thin wrapper around the Anthropic Messages API, shared by every agent.

Adapted from Ticketresolver's src/llm.py. Differences:
  - the client is created when first needed, not at import, so the service
    (and the tests) start without an API key; with no key, chats go to the
    team instead of the assistant
  - `parse_json` reads JSON even when the model wraps it in ``` fences or
    adds a sentence around it, and returns None (never guesses) otherwise
  - `create` returns the raw message so the Action agent can run a full
    tool-use loop, not just the first tool call
"""

from __future__ import annotations

import json
import re
from typing import Any, Optional, Protocol


class LLM(Protocol):
    def complete(self, system: str, user: str, max_tokens: int = 1024) -> str: ...

    def create(self, system: str, messages: list[dict[str, Any]], tools: list[dict[str, Any]], max_tokens: int = 1024) -> Any: ...


class LLMUnavailable(Exception):
    """No API key, or the provider could not be reached."""


class AnthropicLLM:
    def __init__(self, api_key: str, model: str, timeout_seconds: float = 60.0) -> None:
        self._api_key = api_key
        self.model = model
        self._timeout = timeout_seconds
        self._client: Any = None

    @property
    def available(self) -> bool:
        return bool(self._api_key)

    def _get_client(self) -> Any:
        if not self._api_key:
            raise LLMUnavailable("AI_API_KEY is not set")
        if self._client is None:
            import anthropic

            self._client = anthropic.Anthropic(api_key=self._api_key, timeout=self._timeout, max_retries=2)
        return self._client

    def complete(self, system: str, user: str, max_tokens: int = 1024) -> str:
        try:
            response = self._get_client().messages.create(
                model=self.model,
                max_tokens=max_tokens,
                system=system,
                messages=[{"role": "user", "content": user}],
            )
        except LLMUnavailable:
            raise
        except Exception as exc:
            raise LLMUnavailable(str(exc)) from exc
        return "".join(block.text for block in response.content if getattr(block, "type", "") == "text")

    def create(self, system: str, messages: list[dict[str, Any]], tools: list[dict[str, Any]], max_tokens: int = 1024) -> Any:
        try:
            kwargs: dict[str, Any] = {"model": self.model, "max_tokens": max_tokens, "system": system, "messages": messages}
            if tools:
                kwargs["tools"] = tools
            return self._get_client().messages.create(**kwargs)
        except LLMUnavailable:
            raise
        except Exception as exc:
            raise LLMUnavailable(str(exc)) from exc


_FENCE_RE = re.compile(r"```(?:json)?\s*(.*?)```", re.DOTALL | re.IGNORECASE)


def parse_json(text: str) -> Optional[dict[str, Any]]:
    """The first JSON object in `text`, or None when there is none."""
    if not text:
        return None
    candidates = [text.strip()]
    candidates += [m.strip() for m in _FENCE_RE.findall(text)]
    start, end = text.find("{"), text.rfind("}")
    if start != -1 and end > start:
        candidates.append(text[start : end + 1])
    for candidate in candidates:
        try:
            value = json.loads(candidate)
        except (ValueError, TypeError):
            continue
        if isinstance(value, dict):
            return value
    return None
