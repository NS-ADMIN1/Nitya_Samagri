"""
Checks the uploaded list: a photo (JPG, PNG, WebP, HEIC) or a PDF, not empty
and not too big. The file type is read from the file's own first bytes, not
from what the browser says it is.

The file is kept in memory only, sent to Gemini to be read, and dropped. It
is never saved or logged.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Optional


class UploadError(Exception):
    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message


@dataclass(frozen=True)
class Upload:
    data: bytes
    mime: str


_HEIC_BRANDS = (b"heic", b"heix", b"hevc", b"hevx", b"heim", b"heis", b"mif1", b"msf1")


def sniff(data: bytes) -> Optional[str]:
    """The real file type from its first bytes, or None when it isn't one we take."""
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    if data[4:8] == b"ftyp" and data[8:12] in _HEIC_BRANDS:
        return "image/heif" if data[8:12] in (b"mif1", b"msf1") else "image/heic"
    if data.startswith(b"%PDF-"):
        return "application/pdf"
    return None


def check_upload(data: bytes, max_bytes: int) -> Upload:
    if not data:
        raise UploadError(400, "empty_file", "Please choose a photo of your list.")
    if len(data) > max_bytes:
        mb = max_bytes // (1024 * 1024)
        raise UploadError(413, "file_too_large", f"That file is too large. Please use a photo or PDF under {mb} MB.")
    mime = sniff(data)
    if not mime:
        raise UploadError(415, "unsupported_file", "Please upload a JPG, PNG, WebP or HEIC photo, or a PDF.")
    return Upload(data=data, mime=mime)
