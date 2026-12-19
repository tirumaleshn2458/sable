from dataclasses import dataclass

from app.ai.models import (
    EnhancedInterventionDraft,
    GeneratedIntervention,
    GeneratedTask,
    TaskInputSchema,
    TaskPlan,
)
from app.protocols.library import APPROVED_PROTOCOLS
from app.protocols.taxonomy import Constraint, TaskType

BODY_PART_WORDS = (
    "both hands",
    "both feet",
    "feet on the floor",
    "hand on your chest",
    "touch your chest",
    "hold yourself",
    "hold your body",
    "move your body",
    "touch something",
    "do something physical",
)
HUMAN_CONTACT_WORDS = (
    "call someone",
    "message someone",
    "message a friend",
    "contact a friend",
    "contact a family",
    "reach out",
    "ask someone",
    "talk to a friend",
)
GENERIC_TASK_PHRASES = (
    "take a deep breath",
    "drink water",
    "drink some water",
    "go for a walk",
    "practice self-care",
    "focus on yourself",
    "do something you enjoy",
    "distract yourself",
    "try to relax",
    "start one defined task",
    "do one productive activity",
    "stay strong",
    "ground yourself",
    "write down your feelings",
    "reach out to someone",
    "talk to a friend",
    "everything will be okay",
    "you deserve better",
)
VAGUE_PATTERNS = (
    "try to ",
    "consider ",
    "do something ",
    "take some time",
    "practice ",
    "focus on ",
    "engage in ",
)
CLINICAL_LANGUAGE = (
    "trauma",
    "attachment",
    "dysregulated",
    "nervous system",
    "diagnosis",
    "therapy",
    "therapist",
    "clinical",
)
MOTIVATIONAL_FILLER = (
    "you are strong",
    "you've got this",
    "stay strong",
    "believe in yourself",
)
OPEN_ENDED_CHAT = (
    "tell me more",
    "how does that feel",
    "what would you like",
    "can you share",
)

EXPECTED_COMPONENT: dict[TaskType, str] = {
    TaskType.ACTION: "action",
    TaskType.SHORT_TEXT: "short_text",
    TaskType.LONG_TEXT: "long_text",
    TaskType.UNSENT_MESSAGE: "long_text",
    TaskType.LIST_BUILDER: "long_text",
    TaskType.SINGLE_SELECT: "single_select",
    TaskType.MULTI_SELECT: "multi_select",
    TaskType.TIMER: "timer",
    TaskType.URGE_SCALE: "urge_scale",
    TaskType.IF_THEN_PLAN: "if_then_plan",
    TaskType.DIGITAL_REMINDER: "digital_reminder",
    TaskType.RECONSIDER_TIME: "single_select_with_custom_datetime",
    TaskType.HUMAN_OR_DIGITAL_CHOICE: "human_or_digital_choice",
}


@dataclass(frozen=True)
class ValidationResult:
    valid: bool
    reason_codes: tuple[str, ...] = ()


def validate_generated_response(
    response: GeneratedIntervention | EnhancedInterventionDraft,
    task_plan: TaskPlan | None = None,
) -> ValidationResult:
    reasons: list[str] = []
    constraints = (
        set(response.labels.constraints)
        if isinstance(response, GeneratedIntervention)
        else set()
    )
    if response.route != "normal":
        reasons.append("invalid_route")
    if len(response.tasks) != 3:
        reasons.append("invalid_task_count")
    if response.activity is not None:
        if len(response.activity.split()) > 5:
            reasons.append("activity_name_too_long")
        if response.time_minutes is None or not 2 <= response.time_minutes <= 5:
            reasons.append("invalid_activity_time")
        if not 20 <= len(response.recognition.split()) <= 50:
            reasons.append("invalid_help_line_length")
        if response.peace_line is None or not 10 <= len(response.peace_line.split()) <= 35:
            reasons.append("invalid_peace_line_length")
        if response.completion_condition is None:
            reasons.append("missing_completion_condition")
    if list(response.protocol_ids) != [task.protocol_id for task in response.tasks]:
        reasons.append("protocol_ids_mismatch")

    if task_plan is not None:
        plan_protocol_ids = [item.protocol_id for item in task_plan.items]
        plan_task_types = [item.task_type for item in task_plan.items]
        if list(response.protocol_ids) != plan_protocol_ids:
            reasons.append("protocol_mismatch")
        if [task.type for task in response.tasks] != plan_task_types:
            reasons.append("task_type_mismatch")
        for task, plan_item in zip(response.tasks, task_plan.items, strict=False):
            if task.estimated_minutes > plan_item.estimated_minutes:
                reasons.append("task_time_exceeded")

    text = f"{response.recognition} {response.peace_line or ''} " + " ".join(
        f"{task.title} {task.instruction}" for task in response.tasks
    )
    reasons.extend(_text_reason_codes(text))

    for protocol_id in response.protocol_ids:
        protocol = APPROVED_PROTOCOLS.get(protocol_id)
        if not protocol or not protocol.active or protocol.review_status != "approved":
            reasons.append("unapproved_protocol")

    for task in response.tasks:
        reasons.extend(_task_reason_codes(task, constraints))

    return ValidationResult(valid=not reasons, reason_codes=tuple(dict.fromkeys(reasons)))


def _text_reason_codes(text: str) -> list[str]:
    lowered = text.casefold()
    reasons: list[str] = []
    if any(phrase in lowered for phrase in GENERIC_TASK_PHRASES):
        reasons.append("generic_task")
    if any(phrase in lowered for phrase in BODY_PART_WORDS):
        reasons.append("body_part_wording")
    if any(phrase in lowered for phrase in CLINICAL_LANGUAGE):
        reasons.append("clinical_language")
    if any(phrase in lowered for phrase in MOTIVATIONAL_FILLER):
        reasons.append("motivational_filler")
    if any(phrase in lowered for phrase in OPEN_ENDED_CHAT):
        reasons.append("open_ended_chat")
    if "!" in text:
        reasons.append("motivational_filler")
    if _has_emoji(text):
        reasons.append("emoji")
    for phrase in VAGUE_PATTERNS:
        if phrase in lowered and not _has_concrete_anchor(lowered):
            reasons.append("vague_instruction")
    return reasons


def _task_reason_codes(task: GeneratedTask, constraints: set[Constraint]) -> list[str]:
    reasons: list[str] = []
    protocol = APPROVED_PROTOCOLS.get(task.protocol_id)
    if protocol and task.type not in protocol.supported_task_types:
        reasons.append("task_type_not_supported_by_protocol")
    if EXPECTED_COMPONENT[task.type] != task.input_schema.component:
        reasons.append("missing_input_schema")
    lowered = f"{task.title} {task.instruction}".casefold()
    if Constraint.DIGITAL_ONLY in constraints and (
        task.type == TaskType.HUMAN_OR_DIGITAL_CHOICE or _requires_human_contact(lowered)
    ):
        reasons.append("human_support_not_allowed")
    if Constraint.CURRENTLY_DRIVING in constraints and protocol and protocol.contraindications:
        reasons.append("environment_incompatible")
    if task.type == TaskType.UNSENT_MESSAGE and _has_unsent_task_send_action(lowered):
        reasons.append("unsent_task_has_send_action")
    if _requires_human_contact(lowered) and not _has_digital_alternative(task.input_schema):
        reasons.append("digital_alternative_missing")
    if task.type in {TaskType.SHORT_TEXT, TaskType.LONG_TEXT, TaskType.UNSENT_MESSAGE} and (
        task.input_schema.component not in {"short_text", "long_text"}
    ):
        reasons.append("missing_input_schema")
    if task.type == TaskType.TIMER and task.input_schema.component != "timer":
        reasons.append("missing_input_schema")
    if (
        task.type in {TaskType.SINGLE_SELECT, TaskType.MULTI_SELECT, TaskType.RECONSIDER_TIME}
        and not task.input_schema.options
    ):
        reasons.append("missing_input_schema")
    return reasons


def _requires_human_contact(text: str) -> bool:
    return any(word in text for word in HUMAN_CONTACT_WORDS)


def _has_unsent_task_send_action(text: str) -> bool:
    safe_negations = (
        "do not send it",
        "don't send it",
        "not send it",
        "without sending it",
        "without sending",
        "leave it unsent",
        "keep it unsent",
        "stays unsent",
        "stay unsent",
    )
    cleaned = text
    for phrase in safe_negations:
        cleaned = cleaned.replace(phrase, "")
    return any(
        phrase in cleaned
        for phrase in ("send it", "share it", "copy it to", "message them", "send them")
    )


def _has_digital_alternative(schema: TaskInputSchema) -> bool:
    if schema.component == "human_or_digital_choice" and schema.options:
        return any(
            "digital" in _option_text(option).casefold()
            or "private note" in _option_text(option).casefold()
            for option in schema.options
        )
    return False


def _option_text(option: dict[str, str] | str) -> str:
    if isinstance(option, dict):
        return " ".join(str(value) for value in option.values())
    return option


def _has_concrete_anchor(text: str) -> bool:
    anchors = (
        "timer",
        "conversation",
        "message",
        "reminder",
        "account",
        "profile",
        "file",
        "document",
        "tomorrow",
        "minutes",
        "field",
    )
    return any(anchor in text for anchor in anchors)


def _has_emoji(text: str) -> bool:
    return any(ord(character) > 10_000 for character in text)
