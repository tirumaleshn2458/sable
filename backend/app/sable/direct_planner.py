import hashlib
import json
from copy import deepcopy
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from pydantic import TypeAdapter, ValidationError

from app.llm.base import ProviderError, StructuredOutputResult
from app.sable.models import (
    FilterContext,
    GeneratedSequenceDraft,
    GeneratedSequenceEnvelope,
    RenderedTask,
)
from app.sable.prompt_context import build_prompt_context

DIRECT_PROMPT_VERSION = "sable-one-call-v7.2026-08-04"
DIRECT_PROMPT_PATH = (
    Path(__file__).resolve().parent / "prompts" / "sableDirectSequenceGenerator.txt"
)

SAFETY_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "level": {"type": "string", "enum": ["clear", "concern", "urgent"]},
        "reason": {
            "anyOf": [
                {
                    "type": "string",
                    "enum": [
                        "possible_current_self_harm",
                        "possible_current_suicide_intent",
                        "possible_active_attempt",
                        "possible_overdose",
                        "possible_medical_emergency",
                        "possible_immediate_violence",
                        "possible_abuse_happening_now",
                        "currently_driving",
                        "unknown_immediate_danger",
                    ],
                },
                {"type": "null"},
            ]
        },
    },
    "required": ["level", "reason"],
    "additionalProperties": False,
}

TASK_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "stage": {"type": "string", "enum": ["reset", "shift", "forward"]},
        "instruction": {"type": "string", "minLength": 1, "maxLength": 200},
        "done_when": {"type": "string", "minLength": 1, "maxLength": 120},
        "estimated_seconds": {"type": "integer", "minimum": 1, "maximum": 1200},
        "matched_preference_ids": {
            "type": "array",
            "items": {"type": "string", "minLength": 2, "maxLength": 100},
            "maxItems": 20,
        },
    },
    "required": [
        "stage",
        "instruction",
        "done_when",
        "estimated_seconds",
        "matched_preference_ids",
    ],
    "additionalProperties": False,
}


def direct_output_schema(context: FilterContext) -> dict[str, Any]:
    """Constrain Luna to preference IDs selected for this request."""
    schema = deepcopy(DIRECT_OUTPUT_SCHEMA)
    items = schema["properties"]["tasks"]["anyOf"][0]["items"]["properties"][
        "matched_preference_ids"
    ]
    allowed = sorted({item.id for item in context.profile.selected_positive_preferences})
    items["maxItems"] = min(20, len(allowed))
    if allowed:
        items["items"] = {"type": "string", "enum": allowed}
    return schema


DIRECT_OUTPUT_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "status": {
            "type": "string",
            "enum": ["tasks", "safety_hold"],
        },
        "safety": SAFETY_SCHEMA,
        "positive_line": {
            "anyOf": [
                {"type": "string", "minLength": 1, "maxLength": 160},
                {"type": "null"},
            ]
        },
        "tasks": {
            "anyOf": [
                {
                    "type": "array",
                    "minItems": 3,
                    "maxItems": 3,
                    "items": TASK_SCHEMA,
                },
                {"type": "null"},
            ]
        },
        "question": {"type": "null"},
        "message": {"type": "null"},
    },
    "required": [
        "status",
        "safety",
        "positive_line",
        "tasks",
        "question",
        "message",
    ],
    "additionalProperties": False,
}

GENERATED_RESPONSE_ADAPTER: TypeAdapter[GeneratedSequenceEnvelope] = TypeAdapter(
    GeneratedSequenceEnvelope
)


class DirectOutputError(ProviderError):
    def __init__(self, code: str, validation_issues: tuple[str, ...] = ()) -> None:
        super().__init__(code)
        self.code = code
        self.validation_issues = validation_issues


@dataclass(frozen=True)
class DirectGenerationResult:
    response: GeneratedSequenceDraft
    model: str
    input_tokens: int | None
    output_tokens: int | None


def direct_prompt() -> str:
    return DIRECT_PROMPT_PATH.read_text(encoding="utf-8").strip()


def direct_payload(
    context: FilterContext,
    avoided_tasks: tuple[RenderedTask, ...] = (),
) -> dict[str, object]:
    return build_prompt_context(context, avoided_tasks).as_model_input()


def direct_input_diagnostics(
    context: FilterContext,
    avoided_tasks: tuple[RenderedTask, ...] = (),
) -> tuple[str, int]:
    """Return privacy-safe evidence about the effective model context."""
    payload = direct_payload(context, avoided_tasks)
    encoded = json.dumps(payload, sort_keys=True, separators=(",", ":"))
    recent = payload.get("RECENT TASKS TO AVOID")
    recent_count = len(recent) if isinstance(recent, list) else 0
    return hashlib.sha256(encoded.encode("utf-8")).hexdigest()[:16], recent_count


def _structured_json_text(value: str) -> str:
    clean = value.strip()
    if clean.startswith("```") and clean.endswith("```"):
        first_newline = clean.find("\n")
        if first_newline != -1:
            clean = clean[first_newline + 1 : -3].strip()
    return clean


async def generate_direct_with_provider(
    provider: object,
    context: FilterContext,
    avoided_tasks: tuple[RenderedTask, ...] = (),
) -> DirectGenerationResult:
    method = getattr(provider, "generate_sable_sequence", None)
    if method is None:
        raise ProviderError("OpenAI provider does not support direct Sable generation")
    content = json.dumps(
        direct_payload(context, avoided_tasks),
        separators=(",", ":"),
    )
    raw_result = await method(direct_prompt(), content, direct_output_schema(context))
    if isinstance(raw_result, StructuredOutputResult):
        raw = raw_result.text
        model = raw_result.model
        input_tokens = raw_result.input_tokens
        output_tokens = raw_result.output_tokens
    elif isinstance(raw_result, str):
        raw = raw_result
        model = str(getattr(provider, "model", "test-provider"))
        input_tokens = None
        output_tokens = None
    else:
        raise ProviderError("OpenAI direct sequence generator returned no text")
    try:
        envelope = GENERATED_RESPONSE_ADAPTER.validate_json(_structured_json_text(raw))
    except ValidationError as exc:
        code = (
            "invalid_json"
            if any(item["type"] == "json_invalid" for item in exc.errors())
            else "invalid_schema"
        )
        validation_issues = tuple(
            dict.fromkeys(
                f"{item['type']}@"
                + (".".join(str(part) for part in item["loc"]) or "root")
                for item in exc.errors(include_input=False, include_url=False)
            )
        )
        raise DirectOutputError(code, validation_issues) from exc
    return DirectGenerationResult(
        response=envelope.to_draft(),
        model=model,
        input_tokens=input_tokens,
        output_tokens=output_tokens,
    )
