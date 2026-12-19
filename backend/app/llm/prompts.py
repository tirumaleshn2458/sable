import json
from functools import lru_cache
from pathlib import Path

from app.ai.models import PlannedGenerationInput
from app.schemas.intervention import InterventionContext

SAFETY_PROMPT_VERSION = "2026-07-19.safety.v2"
CONTEXT_PROMPT_VERSION = "2026-07-19.context-taxonomy.v2"
INTERVENTION_PROMPT_VERSION = "2026-07-28.production-obstruction.v1"
INTERVENTION_REPAIR_PROMPT_VERSION = "2026-07-28.production-obstruction-repair.v1"

PROMPT_DIR = Path(__file__).resolve().parents[1] / "ai" / "prompts"


@lru_cache
def _prompt(name: str) -> str:
    return (PROMPT_DIR / name).read_text(encoding="utf-8").strip()


SAFETY_SYSTEM_PROMPT = _prompt("safety_system.txt")
INTERVENTION_SYSTEM_PROMPT = _prompt("intervention_generation_system.txt")
INTERVENTION_REPAIR_SYSTEM_PROMPT = _prompt("intervention_repair_system.txt")


def safety_prompt(text: str) -> str:
    return f"{SAFETY_SYSTEM_PROMPT}\n\nText:\n{text}"


def intervention_prompt(context: InterventionContext) -> str:
    return json.dumps(context.model_dump(), separators=(",", ":"))


def planned_intervention_prompt(payload: PlannedGenerationInput) -> str:
    return json.dumps(payload.model_dump(mode="json"), separators=(",", ":"))


def repair_intervention_prompt(
    payload: PlannedGenerationInput,
    invalid_response: dict[str, object],
    reason_codes: tuple[str, ...],
) -> str:
    repair_payload = {
        "original_generation_input": payload.model_dump(mode="json"),
        "invalid_response": invalid_response,
        "validator_reason_codes": list(reason_codes),
        "repair_rules": [
            "return one activity with exactly three ordered steps",
            "preserve every protocol_id",
            "preserve every task type",
            "keep the total activity between two and five minutes",
            "make the help_line 20-50 words and the peace_line 10-35 words",
            "include one visible practical completion_condition",
            "correct only invalid wording or schema fields",
            "do not ask the user a question",
            "use only the user's supplied words and context",
        ],
    }
    return json.dumps(repair_payload, separators=(",", ":"))
