"""Reading sizes and counts off a line, tidying names, and joining repeats — no AI involved."""

import json

import pytest

from src.normalize import build_items, clean_name, is_heading, name_key, parse_line, split_lines, to_ascii_digits
from src.schemas import ListReading, ReadLine
from tests.conftest import fixture


@pytest.mark.parametrize(
    "line, name, qty, size",
    [
        ("Desi ghee 1 kg", "Desi Ghee", None, "1 kg"),
        ("1. Desi ghee 1 kg", "Desi Ghee", None, "1 kg"),
        ("Ghee (1kg)", "Ghee", None, "1 kg"),
        ("Ghee 1.5 kg", "Ghee", None, "1.5 kg"),
        ("Mustard oil 1L", "Mustard Oil", None, "1 L"),
        ("gangajal 500ml x 2", "Gangajal", 2, "500 ml"),
        ("Kapoor x2", "Kapoor", 2, None),
        ("3x Diya", "Diya", 3, None),
        ("2 pkt agarbatti", "Agarbatti", 2, None),
        ("Agarbatti 2 packets", "Agarbatti", 2, None),
        ("Kalawa 2 nos", "Kalawa", 2, None),
        ("2 Kapoor", "Kapoor", 2, None),
        ("Kapoor - 2", "Kapoor", 2, None),
        ("Agarbatti 20 pcs", "Agarbatti", None, "20 pcs"),
        ("LED Diya 2", "LED Diya", 2, None),
        ("Roli", "Roli", None, None),
        ("घी १ किलो", "घी", None, "1 किलो"),
        ("सरसों तेल 1 लीटर", "सरसों तेल", None, "1 लीटर"),
    ],
)
def test_parse_line(line, name, qty, size):
    parsed = parse_line(line)
    assert (parsed.name, parsed.qty, parsed.size) == (name, qty, size)


def test_hindi_digits():
    assert to_ascii_digits("१२५ ग्राम") == "125 ग्राम"


def test_split_typed_list():
    assert split_lines("Ghee 1kg, kapoor\nagarbati; roli\n\n") == ["Ghee 1kg", "kapoor", "agarbati", "roli"]


@pytest.mark.parametrize("line", ["Pooja saman:", "Pooja Samagri List", "सामान", "List", "Items:"])
def test_headings(line):
    assert is_heading(line)


@pytest.mark.parametrize("line", ["Ghee", "Roli 1", "Kapoor x2"])
def test_not_headings(line):
    assert not is_heading(line)


def test_clean_name():
    assert clean_name("  desi   ghee. ") == "Desi Ghee"
    assert clean_name("LED diya") == "LED Diya"  # all-capital words stay as written
    assert clean_name('"kapoor"') == "Kapoor"
    assert name_key("Desi  ghee") == name_key("desi-Ghee")


def _lines(name: str) -> list[ReadLine]:
    return ListReading.model_validate(json.loads(fixture(name))).lines


def test_repeats_are_joined_and_quantities_added():
    items, info = build_items(_lines("duplicates.json"), max_items=30)
    kapoor, ghee_1kg, ghee_500 = items
    assert (kapoor.name, kapoor.qty, kapoor.repeats) == ("Kapoor", 3, 2)
    assert kapoor.written == ["Kapoor", "kapoor x2"]
    assert (ghee_1kg.size, ghee_1kg.qty, ghee_1kg.repeats) == ("1kg", 2, 2)  # "1kg" and "1 kg" are one size
    assert ghee_1kg.confidence == "medium"  # the less sure reading wins
    assert (ghee_500.size, ghee_500.qty) == ("500g", 1)  # another size is another item
    assert info.repeats_merged == 2 and info.lines_read == 5


def test_size_left_in_a_name_is_moved_out():
    items, _ = build_items([ReadLine(written="Desi ghee 1 kg", name="Desi Ghee 1 kg")], max_items=30)
    assert (items[0].name, items[0].size) == ("Desi Ghee", "1 kg")
    assert items[0].match_request() == {"name": "Desi Ghee", "sizeHint": "1 kg"}


def test_fixed_names_are_flagged_so_the_app_can_show_what_was_written():
    items, _ = build_items(_lines("handwritten_hinglish.json"), max_items=30)
    by_name = {i.name: i for i in items}
    assert by_name["Agarbatti"].name_changed is True        # "Agarbati"
    assert by_name["Mustard Oil"].name_changed is True      # "Sarso tel"
    assert by_name["Desi Ghee"].name_changed is False       # "Desi ghee 1 kg"
    assert by_name["Mustard Oil"].match_request()["alternatives"] == ["Sarso Tel", "सरसों तेल"]


def test_at_most_max_items_are_kept():
    lines = [ReadLine(written=f"item {i}", name=f"Item {chr(65 + i)}") for i in range(5)]
    items, info = build_items(lines, max_items=3)
    assert [i.name for i in items] == ["Item A", "Item B", "Item C"]
    assert info.truncated is True


def test_lines_without_a_name_are_skipped():
    items, _ = build_items([ReadLine(written="1 kg", name="1 kg")], max_items=30)
    assert items == []
