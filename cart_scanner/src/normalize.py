"""
Plain text helpers — no AI, no network — so they are easy to test:

  • split a typed list into lines, and read the quantity and size on a line
    ("Desi ghee 1 kg", "Kapoor x2", "2 pkt agarbatti", "घी १ किलो")
  • tidy item names
  • join repeats: "Kapoor" written twice becomes one item, quantity 2

They run on every reading, from Gemini or not, so a size left inside a name
("Desi Ghee 1 kg") is always moved out before matching.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any, Optional

from .schemas import ReadLine

_DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")
_L = r"a-zऀ-ॿ"          # letters: Latin and Devanagari (with vowel signs)
_END = rf"(?=$|[^{_L}0-9])"       # end of a word

_SIZE_UNITS = (
    r"kgs?|kilos?|kilograms?|grams?|gms?|gr|g|mls?|millilit(?:re|er)s?|ltrs?|lit(?:re|er)s?|lt|l|sticks?"
    r"|किलो|किग्रा|ग्राम|ग्रा|लीटर|लिटर|मिली"
)
_COUNT_UNITS = r"pkts?|packets?|packs?|nos?|pcs?|pieces?|boxe?s|box|bottles?|पैकेट|पीस"

_SIZE_RE = re.compile(rf"(?<![{_L}0-9.])(\d+(?:\.\d+)?)\s*({_SIZE_UNITS})\.?{_END}", re.I)
_COUNT_RE = re.compile(rf"(?<![{_L}0-9.])(\d{{1,3}})\s*({_COUNT_UNITS})\.?{_END}", re.I)
_TIMES_RE = re.compile(rf"(?:(?<![{_L}0-9.])[x×*]\s*(\d{{1,2}})(?!\d)|(?<![{_L}0-9.])(\d{{1,2}})\s*[x×](?![{_L}]))", re.I)
_LEAD_NUM_RE = re.compile(rf"^(\d{{1,2}})\s+(?=[{_L}])", re.I)
_TRAIL_NUM_RE = re.compile(r"\s*[-–:=]?\s+(\d{1,2})$")
_BULLET_RE = re.compile(r"^\s*(?:[-*•·▪◦→>]+|\(?\d{1,2}[.)]|\d{1,2}\s*[-:])\s*")
_HEADING_RE = re.compile(
    r"^(?:(?:pooja|puja|पूजा)\s*(?:ka|की|का)?\s*)?(?:saman|samaan|samagri|list|सामान|सामग्री|सूची)(?:\s*list)?\s*:?\s*$",
    re.I,
)

# A count written on the list ("Kapoor 20") is read up to MAX_READ_QTY, then
# cut to MAX_QTY: a customer may buy up to 10 of one item in one order (the
# backend's MAX_QTY_PER_LINE in backend/src/modules/cart/cart.rules.ts and
# the storefront's MAX_QTY in apps/web/lib/scannerFlow.js — change together).
MAX_READ_QTY = 50
MAX_QTY = 10
MAX_LINES = 100


def to_ascii_digits(text: str) -> str:
    """"घी १ किलो" → "घी 1 किलो"."""
    return text.translate(_DIGITS)


def split_lines(text: str) -> list[str]:
    """A typed list → one entry per line (or per comma / semicolon)."""
    parts = re.split(r"[\n\r;,|]+", text or "")
    return [p.strip() for p in parts if p.strip()][:MAX_LINES]


def is_heading(line: str) -> bool:
    """"Pooja saman:", "List" — a title, not an item."""
    text = line.strip()
    return text.endswith(":") or bool(_HEADING_RE.match(text))


def guess_language(text: str) -> str:
    return "hi" if re.search(r"[ऀ-ॿ]", text) else "en"


def clean_name(text: str) -> str:
    """Tidy an item name: no brackets or stray punctuation, single spaces, "desi ghee" → "Desi Ghee"."""
    text = re.sub(r"[()\[\]{}\"“”‘’]", " ", text or "")
    text = re.sub(r"\s+", " ", text).strip(" -–—:;,.*•/\\|'")
    words = [w.capitalize() if re.fullmatch(r"[a-z][a-z0-9'-]*", w) else w for w in text.split(" ")]
    return " ".join(words)[:80].strip()


def name_key(name: str) -> str:
    """What two names are compared by: "Desi  ghee" and "desi-Ghee" are the same."""
    return re.sub(rf"[^{_L}0-9]+", "", (name or "").casefold())


def size_key(size: Optional[str]) -> str:
    """"1 KG", "1kg" and "1 kgs" are the same size when joining repeats."""
    if not size:
        return ""
    text = re.sub(r"\s+", "", to_ascii_digits(size).casefold())
    text = re.sub(r"(kilograms?|kilos?|kgs)$", "kg", text)
    text = re.sub(r"(grams?|gms?|gr)$", "g", text)
    text = re.sub(r"(lit(?:re|er)s?|ltrs?|lt)$", "l", text)
    return text


@dataclass(frozen=True)
class ParsedLine:
    name: str
    qty: Optional[int]
    size: Optional[str]


def _cut(text: str, match: re.Match[str]) -> str:
    return (text[: match.start()] + " " + text[match.end() :]).strip()


def parse_line(line: str) -> ParsedLine:
    """
    Read one line of a list: the item name, how many, and the pack size.
    "Desi ghee 1 kg" → ("Desi Ghee", None, "1 kg"); "Kapoor x2" → ("Kapoor", 2, None);
    "2 pkt agarbatti" → ("Agarbatti", 2, None).
    """
    text = _BULLET_RE.sub("", to_ascii_digits(line or "").strip(), count=1)
    size: Optional[str] = None
    qty: Optional[int] = None

    match = _SIZE_RE.search(text)
    if match:
        unit = match.group(2).lower()
        size = f"{match.group(1)} {'L' if unit == 'l' else unit}"  # "1 L", not "1 l"
        text = _cut(text, match)

    match = _COUNT_RE.search(text)
    if match:
        number, unit = int(match.group(1)), match.group(2).lower()
        if unit.startswith(("pc", "piece", "पीस")) and number > 12 and not size:
            size = f"{number} pcs"  # "20 pcs" of agarbatti is a pack size, not 20 packs
        else:
            qty = number
        text = _cut(text, match)

    if qty is None:
        match = _TIMES_RE.search(text)
        if match:
            qty = int(match.group(1) or match.group(2))
            text = _cut(text, match)

    if qty is None:
        match = _LEAD_NUM_RE.match(text)
        if match:
            qty = int(match.group(1))
            text = text[match.end() :]

    if qty is None:
        match = _TRAIL_NUM_RE.search(text)
        if match and text[: match.start()].strip():
            qty = int(match.group(1))
            text = text[: match.start()]

    if qty is not None and not 1 <= qty <= MAX_READ_QTY:
        qty = None
    elif qty is not None:
        qty = min(qty, MAX_QTY)
    return ParsedLine(name=clean_name(text), qty=qty, size=size)


@dataclass
class ListItem:
    """One item to buy, after repeats are joined."""

    id: str
    name: str
    written: list[str]
    alternatives: list[str]
    qty: int
    size: Optional[str]
    language: str
    confidence: str
    name_changed: bool
    repeats: int = 1

    def match_request(self) -> dict[str, Any]:
        request: dict[str, Any] = {"name": self.name}
        if self.alternatives:
            request["alternatives"] = self.alternatives
        if self.size:
            request["sizeHint"] = self.size
        return request


@dataclass
class BuildInfo:
    lines_read: int
    repeats_merged: int
    truncated: bool
    dropped: list[str] = field(default_factory=list)


_CONFIDENCE = {"low": 0, "medium": 1, "high": 2}


def build_items(lines: list[ReadLine], max_items: int) -> tuple[list[ListItem], BuildInfo]:
    """
    Readings → items to match. The size and quantity are taken out of names,
    repeats of the same item and size are joined (their quantities added),
    and at most `max_items` are kept — `truncated` says when more were read.
    """
    merged: dict[tuple[str, str], ListItem] = {}

    for line in lines:
        parsed = parse_line(line.name)
        name = parsed.name
        if not name:
            continue
        size = line.size or parsed.size
        qty = min(line.quantity or parsed.qty or 1, MAX_QTY)
        written = line.written or line.name
        key = (name_key(name), size_key(size))

        item = merged.get(key)
        if item:
            item.qty = min(item.qty + qty, MAX_QTY)
            item.written.append(written)
            item.repeats += 1
            known = {name_key(a) for a in item.alternatives} | {name_key(item.name)}
            item.alternatives += [a for a in line.alternatives if name_key(a) not in known]
            item.alternatives = item.alternatives[:4]
            if _CONFIDENCE.get(line.confidence, 1) < _CONFIDENCE.get(item.confidence, 1):
                item.confidence = line.confidence
            continue

        merged[key] = ListItem(
            id=str(len(merged) + 1),
            name=name,
            written=[written],
            alternatives=[a for a in line.alternatives if name_key(a) != name_key(name)][:4],
            qty=qty,
            size=size,
            language=line.language,
            confidence=line.confidence,
            name_changed=name_key(parse_line(written).name) != name_key(name),
        )

    items = list(merged.values())
    info = BuildInfo(
        lines_read=len(lines),
        repeats_merged=sum(i.repeats - 1 for i in items),
        truncated=len(items) > max_items,
    )
    return items[:max_items], info