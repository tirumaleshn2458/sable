import pytest

from app.sable.positive_line import (
    FALLBACK_POSITIVE_LINES,
    fallback_positive_line,
    resolve_positive_line,
    validate_positive_line,
)


@pytest.mark.parametrize(
    ("moment", "expected"),
    [
        (
            "miss_them",
            "Missing them does not require you to act on it right now.",
        ),
        (
            "want_to_contact",
            "You can let the message remain unsent while this moment settles.",
        ),
        (
            "saw_something",
            "What you saw can hurt without deciding what you do next.",
        ),
        (
            "reminded",
            "A reminder can bring the feeling back without pulling you backward.",
        ),
        (
            "other",
            "You only need to handle the next few minutes, not everything at once.",
        ),
    ],
)
def test_fallback_matches_selected_moment(moment: str, expected: str) -> None:
    assert fallback_positive_line(moment) == expected
    assert validate_positive_line(expected) == expected
    assert len(expected) <= 160


def test_attachment_moment_aliases_use_the_same_fallbacks() -> None:
    aliases = {
        "i_miss_them": "miss_them",
        "i_want_to_text_them": "want_to_contact",
        "i_saw_something": "saw_something",
        "something_reminded_me": "reminded",
        "something_else": "other",
    }
    for alias, active_id in aliases.items():
        assert FALLBACK_POSITIVE_LINES[alias] == FALLBACK_POSITIVE_LINES[active_id]


@pytest.mark.parametrize(
    "value",
    [
        "",
        "   ",
        42,
        None,
        "One line.\nAnother line.",
        "**Missing them does not require action.**",
        "See https://example.com for reassurance.",
        '"Missing them does not require action right now."',
        "Missing them does not require action right now. 😊",
        "First sentence. Second sentence.",
        "Stay positive.",
        "You are strong and everything will be okay.",
        "You are healing beautifully.",
        "A" * 160 + ".",
    ],
)
def test_invalid_content_is_rejected_and_resolved_to_fallback(value: object) -> None:
    assert validate_positive_line(value) is None
    line, source = resolve_positive_line(value, "miss_them")
    assert line == FALLBACK_POSITIVE_LINES["miss_them"]
    assert source == "fallback"


def test_valid_model_line_is_trimmed_and_retained() -> None:
    line, source = resolve_positive_line(
        "  This feeling can be present while you take care of the next ten minutes.  ",
        "other",
    )
    assert line == (
        "This feeling can be present while you take care of the next ten minutes."
    )
    assert source == "model"
