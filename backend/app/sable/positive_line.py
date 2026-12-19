import re

FALLBACK_POSITIVE_LINES = {
    "miss_them": "Missing them does not require you to act on it right now.",
    "i_miss_them": "Missing them does not require you to act on it right now.",
    "want_to_contact": "You can let the message remain unsent while this moment settles.",
    "i_want_to_text_them": "You can let the message remain unsent while this moment settles.",
    "saw_something": "What you saw can hurt without deciding what you do next.",
    "i_saw_something": "What you saw can hurt without deciding what you do next.",
    "reminded": "A reminder can bring the feeling back without pulling you backward.",
    "something_reminded_me": "A reminder can bring the feeling back without pulling you backward.",
    "other": "You only need to handle the next few minutes, not everything at once.",
    "something_else": "You only need to handle the next few minutes, not everything at once.",
}

PROHIBITED_POSITIVE_LINE_PHRASES = (
    "everything will be okay",
    "everything is going to be okay",
    "it will all be okay",
    "you will be fine",
    "you'll be fine",
    "you are strong",
    "you deserve so much better",
    "they never deserved you",
    "you are healing",
    "healing beautifully",
    "stay positive",
    "you've got this",
    "you got this",
    "believe in yourself",
    "this will not matter",
    "reach out to them",
    "text them now",
    "message them now",
    "call them now",
    "contact them now",
    "nervous system",
    "trauma",
    "closure",
)

_URL = re.compile(r"(?:https?://|www\.|\b[a-z0-9-]+\.(?:com|org|net|io)\b)", re.I)
_MARKDOWN_CHARACTER = re.compile(r"[`*_#\[\]<>]")
_EMOJI = re.compile(
    "["
    "\U0001F000-\U0001FAFF"
    "\U00002700-\U000027BF"
    "\U00002600-\U000026FF"
    "\U0000FE00-\U0000FE0F"
    "]"
)
_QUOTE = re.compile(r"[\"“”„‟«»]")
_SENTENCE_END = re.compile(r"[.!?]+")


def validate_positive_line(value: object) -> str | None:
    if not isinstance(value, str) or "\n" in value or "\r" in value:
        return None
    cleaned = value.strip()
    if not cleaned or len(cleaned) > 160:
        return None
    if _URL.search(cleaned) or _MARKDOWN_CHARACTER.search(cleaned):
        return None
    if _EMOJI.search(cleaned) or _QUOTE.search(cleaned):
        return None
    endings = list(_SENTENCE_END.finditer(cleaned))
    if len(endings) != 1 or endings[0].end() != len(cleaned):
        return None
    if "!" in endings[0].group():
        return None
    normalized = cleaned.casefold()
    if any(phrase in normalized for phrase in PROHIBITED_POSITIVE_LINE_PHRASES):
        return None
    return cleaned


def fallback_positive_line(crisis_type_id: str) -> str:
    return FALLBACK_POSITIVE_LINES.get(
        crisis_type_id,
        FALLBACK_POSITIVE_LINES["other"],
    )


def resolve_positive_line(value: object, crisis_type_id: str) -> tuple[str, str]:
    validated = validate_positive_line(value)
    if validated is not None:
        return validated, "model"
    return fallback_positive_line(crisis_type_id), "fallback"
