"""The whole scan, with Gemini, the backend and the counter faked."""

import pytest

from src.backend_client import BackendError
from src.gemini import AIUnavailable
from src.service import ScanError
from src.uploads import UploadError
from tests.conftest import GIF, JPEG, PDF, PNG, FakeGemini, fixture


def test_a_handwritten_list_end_to_end(make_service, asha, backend):
    result = make_service(FakeGemini(fixture("handwritten_hinglish.json"))).scan_photo(asha, JPEG)

    assert result["source"] == "photo" and result["readWith"] == "ai"
    assert (result["linesRead"], result["repeatsMerged"], result["empty"]) == (6, 1, False)
    names = [i["name"] for i in result["items"]]
    assert names == ["Desi Ghee", "Kapoor", "Agarbatti", "Mustard Oil", "Mishri"]

    ghee, kapoor, agarbatti, oil, mishri = result["items"]
    assert ghee["sizeWritten"] == "1 kg" and ghee["match"]["status"] == "matched"
    assert [p["brand"] for p in ghee["match"]["products"]] == ["Brand A", "Brand B"]
    assert (kapoor["qty"], kapoor["repeats"], kapoor["written"]) == (2, 2, ["Kapoor", "Kapoor"])
    assert kapoor["match"]["singleSize"] is True
    assert agarbatti["nameChanged"] is True and agarbatti["written"] == ["Agarbati"]
    assert oil["match"]["sizes"][0]["inStock"] is False  # sold out in every size: shown, not hidden
    assert mishri["match"]["status"] == "not_found" and mishri["match"]["products"] == []  # kept, not dropped
    assert mishri["confidence"] == "low"

    sent = [i["name"] for i in backend.calls[-1][1]]
    assert sent == names  # every name goes to the backend; nothing is matched by the AI


def test_sizes_and_other_names_are_passed_to_the_backend(make_service, asha, backend):
    make_service(FakeGemini(fixture("handwritten_hinglish.json"))).scan_photo(asha, JPEG)
    sent = backend.calls[-1][1]
    assert sent[0] == {"name": "Desi Ghee", "alternatives": ["घी", "Ghee"], "sizeHint": "1 kg"}
    assert sent[3]["alternatives"] == ["Sarso Tel", "सरसों तेल"]


def test_a_hindi_list(make_service, asha):
    result = make_service(FakeGemini(fixture("hindi_list.json"))).scan_photo(asha, PNG)
    assert [(i["name"], i["language"], i["match"]["status"]) for i in result["items"]] == [
        ("Ghee", "hi", "matched"), ("Kapoor", "hi", "matched"), ("Mustard Oil", "hi", "matched"),
    ]
    assert result["items"][0]["written"] == ["घी १ किलो"]


def test_a_pdf_is_read_too(make_service, asha):
    result = make_service(FakeGemini(fixture("printed_list.json"))).scan_photo(asha, PDF)
    assert [i["name"] for i in result["items"]] == ["Ghee", "Kapoor", "Roli"]


def test_an_unreadable_photo(make_service, asha):
    with pytest.raises(ScanError) as err:
        make_service(FakeGemini(fixture("unreadable.json"))).scan_photo(asha, JPEG)
    assert (err.value.status, err.value.code) == (422, "unreadable")


def test_a_readable_photo_with_no_items(make_service, asha, backend):
    result = make_service(FakeGemini('{"readable": true, "lines": []}')).scan_photo(asha, JPEG)
    assert result["empty"] is True and result["items"] == []
    assert not any(isinstance(c, tuple) for c in backend.calls)  # nothing to match


@pytest.mark.parametrize(
    "data, status, code",
    [(b"", 400, "empty_file"), (GIF, 415, "unsupported_file"), (JPEG + b"\x00" * (1024 * 1024), 413, "file_too_large")],
)
def test_upload_checks(make_service, asha, counter, data, status, code):
    with pytest.raises(UploadError) as err:
        make_service(FakeGemini()).scan_photo(asha, data)
    assert (err.value.status, err.value.code) == (status, code)
    assert counter.values == {}  # a bad file doesn't use up a scan


def test_no_gemini_key_means_no_photo_scans_and_no_scan_used(make_service, asha, counter):
    with pytest.raises(ScanError) as err:
        make_service(FakeGemini(available=False)).scan_photo(asha, JPEG)
    assert (err.value.status, err.value.code) == (503, "ai_unavailable")
    assert counter.values == {}


def test_gemini_down_gives_the_scan_back(make_service, asha, counter):
    gemini = FakeGemini()
    gemini.error = AIUnavailable("503")
    with pytest.raises(ScanError) as err:
        make_service(gemini).scan_photo(asha, JPEG)
    assert (err.value.status, err.value.code) == (503, "ai_unavailable")
    assert sum(counter.values.values()) == 0


def test_backend_down_gives_the_scan_back(make_service, asha, backend, counter):
    backend.fail = BackendError(0, "unreachable")
    with pytest.raises(ScanError) as err:
        make_service(FakeGemini(fixture("printed_list.json"))).scan_photo(asha, JPEG)
    assert (err.value.status, err.value.code) == (502, "backend_unavailable")
    assert sum(counter.values.values()) == 0


def test_an_expired_login_while_matching(make_service, asha, backend):
    backend.fail = BackendError(401, "expired")
    with pytest.raises(ScanError) as err:
        make_service(FakeGemini(fixture("printed_list.json"))).scan_photo(asha, JPEG)
    assert (err.value.status, err.value.code) == (401, "login_required")


def test_daily_limit_for_photos(make_service, asha):
    service = make_service(FakeGemini(*[fixture("printed_list.json")] * 4))
    lefts = [service.scan_photo(asha, JPEG)["scansLeftToday"] for _ in range(3)]
    assert lefts == [2, 1, 0]
    with pytest.raises(ScanError) as err:
        service.scan_photo(asha, JPEG)
    assert (err.value.status, err.value.code) == (429, "daily_limit")


def test_a_typed_list_is_read_by_gemini_within_the_limit(make_service, asha, counter):
    result = make_service(FakeGemini(fixture("hindi_list.json"))).scan_text(asha, "घी १ किलो\nकपूर\nसरसों का तेल")
    assert result["readWith"] == "ai" and result["source"] == "text"
    assert sum(counter.values.values()) == 1


def test_a_typed_list_is_never_refused_past_the_limit(make_service, asha):
    gemini = FakeGemini(*[fixture("printed_list.json")] * 3)
    service = make_service(gemini)
    for _ in range(3):
        service.scan_photo(asha, JPEG)
    result = service.scan_text(asha, "Desi ghee 1 kg\nKapoor x2")
    assert result["readWith"] == "basic" and result["scansLeftToday"] == 0
    assert len(gemini.calls) == 3  # read without AI
    assert [(i["name"], i["qty"], i["sizeWritten"]) for i in result["items"]] == [("Desi Ghee", 1, "1 kg"), ("Kapoor", 2, None)]


def test_a_typed_list_read_without_ai_costs_nothing(make_service, asha, counter):
    gemini = FakeGemini()
    gemini.error = AIUnavailable("down")
    result = make_service(gemini).scan_text(asha, "Kapoor\nRoli")
    assert result["readWith"] == "basic" and result["scansLeftToday"] == 3
    assert sum(counter.values.values()) == 0


@pytest.mark.parametrize("text, status, code", [("   ", 400, "empty_list"), ("x" * 501, 413, "list_too_long")])
def test_typed_list_checks(make_service, asha, text, status, code):
    with pytest.raises(ScanError) as err:
        make_service(FakeGemini()).scan_text(asha, text)
    assert (err.value.status, err.value.code) == (status, code)


def test_too_many_items_are_cut_and_said_so(make_service, asha, backend):
    text = "\n".join(f"Item {chr(65 + i)}" for i in range(5))
    result = make_service(FakeGemini(available=False), max_items=3).scan_text(asha, text)
    assert result["truncated"] is True and len(result["items"]) == 3
    assert len(backend.calls[-1][1]) == 3


def test_a_missing_backend_answer_is_not_found(make_service, asha, backend):
    backend.short_answer = True
    result = make_service(FakeGemini(fixture("printed_list.json"))).scan_photo(asha, JPEG)
    assert result["items"][-1]["match"]["status"] == "not_found"


def test_matched_without_products_is_not_found(make_service, asha, backend, monkeypatch):
    monkeypatch.setattr(backend, "match", lambda token, items: [{"status": "matched", "products": []} for _ in items])
    result = make_service(FakeGemini(available=False)).scan_text(asha, "Ghee")
    assert result["items"][0]["match"] == {
        "status": "not_found", "match": None, "sizes": [], "singleSize": False, "suggestedSize": None, "products": [],
    }
