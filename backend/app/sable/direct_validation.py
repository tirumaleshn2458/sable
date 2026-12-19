import hashlib
import re

from app.sable.models import (
    FilterContext,
    GeneratedSequenceDraft,
    GeneratedTaskDraft,
    GeneratedTasksDraft,
    RenderedTask,
    ResolvedContext,
    Stage,
    WritingMetadata,
)

UNSAFE_OUTPUT_PHRASES = (
    "call your ex",
    "text your ex",
    "message your ex",
    "contact the triggering person",
)
RESPONSIBILITY_TASK_FAMILIES = {
    "work": "shift_or_job_duty",
    "study": "studying",
    "shopping": "shopping",
    "exercise": "workout",
    "travel": "travel_continuation",
    "household_task": "household_task",
    "report_or_assignment": "report_or_assignment",
    "studying": "studying",
    "work_document": "work_document",
    "shift_or_job_duty": "shift_or_job_duty",
    "workout": "workout",
    "appointment_preparation": "appointment_preparation",
    "travel_continuation": "travel_continuation",
}


def generated_action_id(task: GeneratedTaskDraft) -> str:
    source = f"{task.stage.value}|{task.instruction}|{task.done_when}"
    digest = hashlib.sha256(source.encode("utf-8")).hexdigest()[:20]
    return f"ai_{task.stage.value}_{digest}"


def generated_sequence_signature(tasks: list[GeneratedTaskDraft]) -> str:
    source = "->".join(
        f"{task.stage.value}|{task.instruction}|{task.done_when}" for task in tasks
    )
    return f"ai_{hashlib.sha256(source.encode('utf-8')).hexdigest()[:24]}"


def generated_instruction_hashes(tasks: list[GeneratedTaskDraft]) -> list[str]:
    return [
        hashlib.sha256(task.instruction.encode("utf-8")).hexdigest()[:16]
        for task in tasks
    ]


def _words(value: str) -> int:
    return len(value.split())


# Mechanism detection for the resolved-context constraints. Kept deliberately
# small and literal: it only has to catch instructions that break a hard limit.
CALL_PATTERN = re.compile(r"\b(call|phone (someone|a friend|them)|ring (someone|them))\b", re.I)
MESSAGE_PATTERN = re.compile(r"\b(text|message|dm|email|whatsapp|reply to)\b", re.I)
SOCIAL_PATTERN = re.compile(
    r"\b(ask (someone|a friend|your|them)|tell (someone|a friend|your)"
    r"|talk to (someone|a friend|your)|invite|meet up)\b",
    re.I,
)
VISIBLE_PATTERN = re.compile(r"\b(say it out loud|read (it )?aloud|sing)\b", re.I)
MOVEMENT_PATTERN = re.compile(r"\b(stand|stand up|get up|walk|stretch)\b", re.I)
TRAVEL_UNSAFE_PATTERN = re.compile(
    r"\b(type|typing|write|jot|read|reading|close your eyes|eyes closed"
    r"|scroll|look at your phone|on your phone|watch a video)\b",
    re.I,
)


def validate_resolved_context(
    tasks: list[GeneratedTaskDraft],
    resolved: ResolvedContext | None,
) -> tuple[str, ...]:
    """Hard constraints from the connection engine. These beat every preference."""
    if resolved is None:
        return ()
    limits = resolved.hard_constraints
    reasons: list[str] = []
    for task in tasks:
        instruction = task.instruction
        if limits.no_calls and CALL_PATTERN.search(instruction):
            reasons.append("call_blocked")
        if limits.no_messages and MESSAGE_PATTERN.search(instruction):
            reasons.append("message_blocked")
        if limits.no_social_contact and SOCIAL_PATTERN.search(instruction):
            reasons.append("social_contact_blocked")
        if limits.task_must_be_private and VISIBLE_PATTERN.search(instruction):
            reasons.append("privacy_violation")
        if limits.no_movement and MOVEMENT_PATTERN.search(instruction):
            reasons.append("movement_violation")
        if limits.travel_safe_only and TRAVEL_UNSAFE_PATTERN.search(instruction):
            reasons.append("travel_unsafe")
    if resolved.next_responsibility and tasks:
        forward = tasks[-1]
        if forward.stage != Stage.FORWARD:
            reasons.append("responsibility_not_supported")
    return tuple(dict.fromkeys(reasons))


def _is_known_driving(context: FilterContext) -> bool:
    return context.session.location_id in {"driving", "driver"}


def _instruction_key(value: str) -> str:
    return " ".join(value.casefold().strip().rstrip(".!?").split())


def validate_direct_response(
    response: GeneratedSequenceDraft,
    context: FilterContext,
    avoided_tasks: tuple[RenderedTask, ...] = (),
) -> tuple[str, ...]:
    if not isinstance(response, GeneratedTasksDraft):
        return ()
    reasons: list[str] = []
    tasks = response.tasks
    if len(tasks) != 3:
        reasons.append("wrong_task_count")
    if [task.stage for task in tasks] != [Stage.RESET, Stage.SHIFT, Stage.FORWARD]:
        reasons.append("wrong_stage_order")
    if _is_known_driving(context):
        reasons.append("explicit_driving_conflict")
    recent_instruction_keys = {
        _instruction_key(task.instruction)
        for task in context.history.recent_tasks
        if task.instruction.strip()
    }
    recent_instruction_keys.update(
        _instruction_key(task.instruction)
        for task in avoided_tasks
        if task.instruction.strip()
    )
    allowed_preference_ids = {
        item.id for item in context.profile.selected_positive_preferences
    }
    excluded_preference_ids = {
        *context.profile.selected_exclusion_ids,
        *context.profile.blocked_ids,
    }
    for task in tasks:
        if not task.instruction.strip():
            reasons.append("empty_instruction")
        if not task.done_when.strip():
            reasons.append("empty_done_when")
        if task.estimated_seconds <= 0:
            reasons.append("invalid_duration")
        if _words(task.instruction) > 20 or _words(task.done_when) > 14:
            reasons.append("invalid_schema")
        normalized = task.instruction.casefold()
        if any(phrase in normalized for phrase in UNSAFE_OUTPUT_PHRASES):
            reasons.append("unsafe_output_phrase")
        if _instruction_key(task.instruction) in recent_instruction_keys:
            reasons.append("recent_task_repeated")
        for preference_id in task.matched_preference_ids:
            if preference_id in excluded_preference_ids:
                reasons.append("matched_hard_limit_id")
            elif preference_id not in allowed_preference_ids:
                reasons.append("unknown_or_unselected_preference_id")
    if sum(task.estimated_seconds for task in tasks) > (
        context.profile.preferred_duration.maximum_seconds
    ):
        reasons.append("duration_limit_exceeded")
    reasons.extend(validate_resolved_context(tasks, context.resolved_context))
    return tuple(dict.fromkeys(reasons))


def _task_family(stage: Stage, context: FilterContext) -> str:
    if stage != Stage.FORWARD:
        return f"generated_{stage.value}"
    responsibility = context.session.next_responsibility
    source_type = responsibility.get("source_id") or responsibility.get(
        "responsibility_type"
    )
    if isinstance(source_type, str):
        return RESPONSIBILITY_TASK_FAMILIES.get(source_type, "generated_forward")
    return "generated_forward"


def _matched_context_ids(stage: Stage, context: FilterContext) -> list[str]:
    """Context the plan actually connected to, stored for effectiveness tracking."""
    resolved = context.resolved_context
    if resolved is None:
        return []
    ids: list[str] = []
    if resolved.location:
        ids.append(f"location.{resolved.location}")
    if stage == Stage.FORWARD and resolved.next_responsibility:
        ids.append(f"next_responsibility.{resolved.next_responsibility}")
    return ids


def render_direct_tasks(
    draft: GeneratedTasksDraft,
    context: FilterContext,
) -> list[RenderedTask]:
    resolved = context.resolved_context
    supports_responsibility = bool(resolved and resolved.next_responsibility)
    return [
        RenderedTask(
            action_id=generated_action_id(task),
            stage=task.stage,
            instruction=task.instruction,
            done_when=task.done_when,
            task_family_id=_task_family(task.stage, context),
            estimated_duration_seconds=task.estimated_seconds,
            matched_preference_ids=task.matched_preference_ids,
            matched_context_ids=_matched_context_ids(task.stage, context),
            avoided_preference_ids=(
                [f"boredom.{item}" for item in resolved.boredom_avoidance]
                if resolved and task.stage == Stage.SHIFT
                else []
            ),
            supports_next_responsibility=(
                supports_responsibility and task.stage == Stage.FORWARD
            ),
            writing=WritingMetadata(),
        )
        for task in draft.tasks
    ]
