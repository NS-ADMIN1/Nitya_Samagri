"""The Gemini wrapper, with a fake SDK client: what is sent, retries, and errors."""

from types import SimpleNamespace

import pytest

from src.gemini import AIUnavailable, GeminiClient
from src.schemas import READING_SCHEMA


class APIError(Exception):
    def __init__(self, code: int, message: str = "error") -> None:
        super().__init__(message)
        self.code = code


class FakeModels:
    def __init__(self, outcomes):
        self.outcomes = list(outcomes)
        self.calls = []

    def generate_content(self, model, contents, config):
        self.calls.append({"model": model, "contents": contents, "config": config})
        outcome = self.outcomes.pop(0)
        if isinstance(outcome, Exception):
            raise outcome
        return SimpleNamespace(text=outcome)


def client_with(*outcomes):
    fake = SimpleNamespace(models=FakeModels(outcomes))
    return GeminiClient("", "gemini-test", client=fake), fake.models


def test_sends_the_photo_the_prompt_and_the_json_shape():
    gemini, models = client_with('{"lines": []}')
    assert gemini.generate_json("SYSTEM", "Read this", READING_SCHEMA, (b"\xff\xd8\xff", "image/jpeg")) == '{"lines": []}'

    call = models.calls[0]
    assert call["model"] == "gemini-test"
    assert call["contents"] == [{"role": "user", "parts": [
        {"inline_data": {"mime_type": "image/jpeg", "data": b"\xff\xd8\xff"}},
        {"text": "Read this"},
    ]}]
    config = call["config"]
    assert config["system_instruction"] == "SYSTEM"
    assert config["response_format"] == {"text": {"mime_type": "application/json", "schema": READING_SCHEMA}}
    assert "temperature" not in config  # deprecated for current Gemini models


def test_retries_once_when_busy():
    gemini, models = client_with(APIError(503), '{"lines": []}')
    assert gemini.generate_json("S", "P", READING_SCHEMA) == '{"lines": []}'
    assert len(models.calls) == 2


def test_gives_up_after_two_busy_answers():
    gemini, models = client_with(APIError(429), APIError(503))
    with pytest.raises(AIUnavailable):
        gemini.generate_json("S", "P", READING_SCHEMA)
    assert len(models.calls) == 2


def test_does_not_retry_a_bad_request():
    gemini, models = client_with(APIError(400, "invalid image"))
    with pytest.raises(AIUnavailable):
        gemini.generate_json("S", "P", READING_SCHEMA)
    assert len(models.calls) == 1


def test_an_empty_answer_is_tried_again_then_unavailable():
    gemini, models = client_with("", "   ")
    with pytest.raises(AIUnavailable):
        gemini.generate_json("S", "P", READING_SCHEMA)
    assert len(models.calls) == 2


def test_falls_back_when_the_sdk_refuses_response_format():
    gemini, models = client_with(ValueError("Extra inputs are not permitted: response_format"), '{"lines": []}', '{"lines": []}')
    assert gemini.generate_json("S", "P", READING_SCHEMA) == '{"lines": []}'
    second = models.calls[1]["config"]
    assert "response_format" not in second
    assert second["response_mime_type"] == "application/json" and second["response_json_schema"] == READING_SCHEMA

    gemini.generate_json("S", "P", READING_SCHEMA)  # and keeps using what works
    assert "response_format" not in models.calls[2]["config"]


def test_no_key_means_unavailable():
    gemini = GeminiClient("", "gemini-test")
    assert gemini.available is False
    with pytest.raises(AIUnavailable):
        gemini.generate_json("S", "P", READING_SCHEMA)
