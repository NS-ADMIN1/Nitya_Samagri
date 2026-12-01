"""
Photo, PDF or typed list → the lines written on it (schemas.ListReading).

Gemini does the reading. Its answer is checked line by line against
schemas.ReadLine: a line that doesn't fit is dropped, and an answer that
isn't JSON at all is treated as "couldn't read". Nothing is ever filled in
by guessing.

A typed list is read by Gemini too (to fix spellings and read Hindi), but it
doesn't depend on it: when Gemini is unavailable, or the daily limit is used
up, it is read line by line here instead (normalize.parse_line) — no spelling
fixes, but sizes, quantities and matching all still work.
"""

from __future__ import annotations

import json
import logging
import re
from typing import Any, Optional, Protocol

from pydantic import ValidationError

from . import normalize
from .gemini import AIUnavailable
from .prompts import SYSTEM_PROMPT, photo_prompt, text_prompt
from .schemas import READING_SCHEMA, ListReading, ReadLine
from .uploads import Upload

logger = logging.getLogger("cart_scanner")

MAX_READ_LINES = 100


class Unreadable(Exception):
    """Gemini answered, but not with a list we can use."""


class JsonReader(Protocol):
    @property
    def available(self) -> bool: ...

    def generate_json(
        self, system: str, prompt: str, schema: dict[str, Any], attachment: Optional[tuple[bytes, str]] = None
    ) -> str: ...


_FENCE_RE = re.compile(r"```(?:json)?\s*(.*?)```", re.DOTALL | re.IGNORECASE)


def parse_json(text: str) -> Optional[dict[str, Any]]:
    """The first JSON object in `text` (even inside ``` fences or a sentence), or None."""
    if not text:
        return None
    candidates = [text.strip()] + [m.strip() for m in _FENCE_RE.findall(text)]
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


def parse_reading(text: str) -> Optional[ListReading]:
    """Gemini's answer → a checked ListReading, or None when it isn't one. Bad lines are dropped one by one."""
    data = parse_json(text)
    if data is None:
        return None
    raw_lines = data.get("lines")
    lines: list[ReadLine] = []
    for raw in raw_lines[:MAX_READ_LINES] if isinstance(raw_lines, list) else []:
        try:
            line = ReadLine.model_validate(raw)
        except ValidationError:
            continue
        if line.name:
            lines.append(line)
    readable = data.get("readable")
    return ListReading(readable=readable if isinstance(readable, bool) else bool(lines), lines=lines)


def read_photo(ai: JsonReader, upload: Upload) -> ListReading:
    """Raises AIUnavailable (no key, or Gemini down) or Unreadable (an answer we can't use)."""
    if not ai.available:
        raise AIUnavailable("GEMINI_API_KEY is not set")
    answer = ai.generate_json(SYSTEM_PROMPT, photo_prompt(upload.mime), READING_SCHEMA, (upload.data, upload.mime))
    reading = parse_reading(answer)
    if reading is None:
        raise Unreadable("Gemini's answer was not a list")
    return reading


def basic_reading(text: str) -> ListReading:
    """A typed list read line by line, without AI."""
    lines: list[ReadLine] = []
    for raw in normalize.split_lines(text):
        if normalize.is_heading(raw):
            continue
        parsed = normalize.parse_line(raw)
        if parsed.name:
            lines.append(
                ReadLine(
                    written=raw,
                    name=parsed.name,
                    quantity=parsed.qty,
                    size=parsed.size,
                    language=normalize.guess_language(raw),
                )
            )
    return ListReading(readable=True, lines=lines)


def read_text(ai: JsonReader, text: str, use_ai: bool = True) -> tuple[ListReading, bool]:
    """A typed list → (reading, whether Gemini read it). Falls back to basic_reading, never fails."""
    if use_ai and ai.available:
        try:
            reading = parse_reading(ai.generate_json(SYSTEM_PROMPT, text_prompt(text), READING_SCHEMA))
            if reading is not None and reading.lines:
                return reading, True
        except AIUnavailable:
            logger.info("Typed list read without AI (Gemini unavailable)")
    return basic_reading(text), False
