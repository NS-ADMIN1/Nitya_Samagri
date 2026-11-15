"""Knowledge base search and JSON reading — no services needed."""

from src.knowledge_base import KNOWLEDGE_DIR, load_sections, search
from src.llm import parse_json


def test_placeholder_policy_files_are_ignored():
    sources = {s.source for s in load_sections(str(KNOWLEDGE_DIR))}
    assert "contact.md" in sources
    for placeholder in ("shipping.md", "returns.md", "refunds.md", "payments.md", "products.md", "faq.md"):
        assert placeholder not in sources, f"{placeholder} still has <!-- PLACEHOLDER --> and must not be used"


def test_search_finds_the_matching_section(tmp_path):
    (tmp_path / "returns.md").write_text(
        "# Returns\n\n## Damaged items\nReport damaged items within 2 days with a photo.\n\n"
        "## Change of mind\nWe do not accept returns for change of mind.\n",
        encoding="utf-8",
    )
    (tmp_path / "draft.md").write_text("<!-- PLACEHOLDER -->\n# Draft\n\n## Damaged\nsecret\n", encoding="utf-8")
    results = search("my kapoor arrived damaged", directory=str(tmp_path))
    assert results and results[0].startswith("Returns — Damaged items")
    assert all("secret" not in r for r in results)


def test_search_returns_nothing_rather_than_guessing(tmp_path):
    (tmp_path / "contact.md").write_text("# Contact\n\n## Phone\nCall us.\n", encoding="utf-8")
    assert search("xyzzy plugh", directory=str(tmp_path)) == []


def test_parse_json_handles_fences_and_extra_text():
    assert parse_json('{"approved": true}') == {"approved": True}
    assert parse_json('```json\n{"approved": false, "feedback": "x"}\n```') == {"approved": False, "feedback": "x"}
    assert parse_json('Here you go: {"category": "refund"} hope that helps') == {"category": "refund"}


def test_parse_json_never_guesses():
    assert parse_json("") is None
    assert parse_json("approved") is None
    assert parse_json("[1, 2]") is None
