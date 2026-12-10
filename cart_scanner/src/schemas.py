"""
The shape Gemini must answer in. `ListReading.model_json_schema()` is sent
as the response schema, and every answer is checked against these models
again here — a line that doesn't fit is dropped, never guessed at.

These describe what was WRITTEN on the list. Products, sizes, brands and
prices are not here on purpose: they come only from the backend.
"""

from __future__ import annotations

from typing import Any, Literal, Optional

from pydantic import BaseModel, Field, field_validator

MAX_ALTERNATIVES = 4


def _text(value: Any, limit: int) -> str:
    return " ".join(str(value or "").split())[:limit]


class ReadLine(BaseModel):
    written: str = Field(
        default="",
        description="The line exactly as written on the list, in the same script and spelling.",
    )
    name: str = Field(
        description=(
            "The item to buy, with the spelling fixed, as a shop would name it, in Roman letters. "
            "No size, quantity or brand in it."
        ),
    )
    alternatives: list[str] = Field(
        default_factory=list,
        description="Up to 4 other common names for the same item: Hinglish spelling, Hindi in Devanagari, English.",
    )
    quantity: Optional[int] = Field(default=None, description="How many packs or pieces, only when written on the list.")
    size: Optional[str] = Field(default=None, description="The pack size, weight or volume exactly as written, e.g. '1 kg'. Null when not written.")
    language: Literal["en", "hi", "hinglish", "other"] = Field(
        default="en", description="hi = Devanagari, hinglish = Hindi words in Roman letters, en = English."
    )
    confidence: Literal["high", "medium", "low"] = Field(default="high", description="low when the handwriting of this line is hard to read.")

    @field_validator("written", mode="before")
    @classmethod
    def _written(cls, value: Any) -> str:
        return _text(value, 120)

    @field_validator("name", mode="before")
    @classmethod
    def _name(cls, value: Any) -> str:
        return _text(value, 80)

    @field_validator("alternatives", mode="before")
    @classmethod
    def _alternatives(cls, value: Any) -> list[str]:
        if not isinstance(value, list):
            return []
        seen: list[str] = []
        for item in value:
            text = _text(item, 80)
            if text and text.casefold() not in {s.casefold() for s in seen}:
                seen.append(text)
        return seen[:MAX_ALTERNATIVES]

    @field_validator("quantity", mode="before")
    @classmethod
    def _quantity(cls, value: Any) -> Optional[int]:
        try:
            number = int(float(value))
        except (TypeError, ValueError):
            return None
        # Up to 10 of one item per order (normalize.MAX_QTY — change together).
        return min(number, 10) if number >= 1 else None

    @field_validator("size", mode="before")
    @classmethod
    def _size(cls, value: Any) -> Optional[str]:
        text = _text(value, 30)
        return text or None

    @field_validator("language", mode="before")
    @classmethod
    def _language(cls, value: Any) -> str:
        text = str(value or "").strip().lower()
        return text if text in ("en", "hi", "hinglish") else "other" if text else "en"

    @field_validator("confidence", mode="before")
    @classmethod
    def _confidence(cls, value: Any) -> str:
        text = str(value or "").strip().lower()
        return text if text in ("high", "medium", "low") else "medium"


class ListReading(BaseModel):
    readable: bool = Field(default=True, description="false when the image is not a list or nothing on it can be read.")
    lines: list[ReadLine] = Field(default_factory=list, description="One entry per item to buy, top to bottom.")


READING_SCHEMA: dict[str, Any] = ListReading.model_json_schema()