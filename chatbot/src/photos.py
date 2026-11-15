"""
Photos customers add to a chat (a damaged or wrong item).

They are stored privately in the same S3 bucket the backend uses for media
(AWS_S3_BUCKET), under chat-photos/<chat id>/. Nothing is public: each time
a chat is read, the photo is shown through a signed link that expires after
PHOTO_URL_SECONDS.

The file type is checked from the file's first bytes, not from what the
browser claims, and only JPG, PNG and WebP are accepted.
"""

from __future__ import annotations

from typing import Any, Optional

from .store import new_id

MAX_PHOTO_BYTES = 5 * 1024 * 1024


class PhotoError(Exception):
    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.message = message


def sniff_image_type(data: bytes) -> Optional[str]:
    """The content type of JPG/PNG/WebP bytes, else None."""
    if data[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


_EXTENSION = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}


def check_photo(data: bytes) -> str:
    """Validates an upload and returns its real content type."""
    if not data:
        raise PhotoError(400, "The photo is empty. Please choose another one.")
    if len(data) > MAX_PHOTO_BYTES:
        raise PhotoError(413, "That photo is too large. Please choose one under 5 MB.")
    content_type = sniff_image_type(data)
    if not content_type:
        raise PhotoError(415, "Please choose a JPG, PNG or WebP photo.")
    return content_type


class PhotoStorage:
    def __init__(self, bucket: str, region: str, url_seconds: int, client: Any = None) -> None:
        self.bucket = bucket
        self.url_seconds = url_seconds
        self._region = region
        self._client = client

    @property
    def enabled(self) -> bool:
        return bool(self.bucket)

    def _s3(self) -> Any:
        if self._client is None:
            import boto3  # credentials come from AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY

            self._client = boto3.client("s3", region_name=self._region)
        return self._client

    def save(self, conversation_id: str, data: bytes) -> str:
        """Stores the photo and returns its S3 key."""
        if not self.enabled:
            raise PhotoError(503, "Photo upload is not available right now. Please describe the problem in a message.")
        content_type = check_photo(data)
        key = f"chat-photos/{conversation_id}/{new_id()}.{_EXTENSION[content_type]}"
        try:
            self._s3().put_object(Bucket=self.bucket, Key=key, Body=data, ContentType=content_type)
        except Exception as exc:
            raise PhotoError(502, "We could not upload your photo. Please try again.") from exc
        return key

    def url(self, key: Optional[str]) -> Optional[str]:
        if not key or not self.enabled:
            return None
        try:
            return self._s3().generate_presigned_url(
                "get_object", Params={"Bucket": self.bucket, "Key": key}, ExpiresIn=self.url_seconds
            )
        except Exception:
            return None
