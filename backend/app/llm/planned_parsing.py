import json
import re
from typing import Any

from pydantic import ValidationError

from app.ai.models import EnhancedInterventionDraft, PlannedGenerationInput, TaskPlanItem
from app.llm.base import ProviderError
from app.protocols.taxonomy import TaskType


def parse_planned_intervention_json(
    text: str,
    payload: PlannedGenerationInput,
) -> EnhancedInterventionDraft:
    data = _json_object(text)
    normalized = _normalize_planned_intervention(data, payload)
    try:
        return EnhancedInterventionDraft.model_validate(normalized)
    except ValidationError as exc:
        raise ProviderError("Provider returned invalid structured output") from exc


def _json_object(text: str) -> dict[str, Any]:
    clean = text.strip()
    if clean.startswith("```"):
        clean = clean.removeprefix("```json").removeprefix("```").removesuffix("```").strip()
    try:
        data = json.loads(clean)
    except json.JSONDecodeError as exc:
        raise ProviderError("Provider returned invalid structured output") from exc
    if not isinstance(data, dict):
        raise ProviderError("Provider returned invalid structured output")
    return data


def _normalize_planned_intervention(
    data: dict[str, Any],
    payload: PlannedGenerationInput,
) -> dict[str, Any]:
    raw_task = data.get("task")
    task = raw_task if isinstance(raw_task, dict) else {}
    raw_steps = task.get("steps") if task else data.get("steps")
    if isinstance(raw_steps, list):
        activity = _clean_text(
            task.get("activity_name") if task else data.get("activity"),
            "Immediate pause",
            maximum_length=40,
        )
        source_tasks = [
            {"title": activity, "instruction": step}
            for step in raw_steps
            if isinstance(step, str) and step.strip()
        ]
    else:
        raw_tasks = data.get("tasks")
        source_tasks = raw_tasks if isinstance(raw_tasks, list) else []
    normalized_tasks = [
        _normalize_task(
            source_tasks[index] if index < len(source_tasks) else {},
            plan_item,
        )
        for index, plan_item in enumerate(payload.task_plan.items)
    ]
    objective = data.get("objective") or payload.backend_context.get("objective")
    return {
        "route": "normal",
        "recognition": (
            data.get("help_line")
            or data.get("recognition")
            or payload.task_plan.recognition_goal
        ),
        "activity": task.get("activity_name") if task else data.get("activity"),
        "time_minutes": task.get("estimated_minutes") if task else data.get("time_minutes"),
        "peace_line": data.get("peace_line"),
        "completion_condition": task.get("completion_condition") if task else None,
        "objective": objective,
        "tasks": normalized_tasks,
        "protocol_ids": [item.protocol_id for item in payload.task_plan.items],
    }


def _normalize_task(source: object, plan_item: TaskPlanItem) -> dict[str, Any]:
    raw = source if isinstance(source, dict) else {}
    task_type = _task_type(raw, plan_item)
    schema = plan_item.input_schema.model_dump(mode="json", exclude_none=True)
    raw_schema = raw.get("input_schema")
    if isinstance(raw_schema, dict):
        placeholder = raw_schema.get("placeholder")
        if isinstance(placeholder, str) and placeholder.strip():
            schema["placeholder"] = placeholder.strip()
        default_value = raw_schema.get("default_value")
        if isinstance(default_value, str) and default_value.strip():
            schema["default_value"] = default_value.strip()

    return {
        "task_id": _task_id(raw, plan_item.protocol_id, task_type),
        "protocol_id": plan_item.protocol_id,
        "type": task_type.value,
        "title": _clean_text(raw.get("title"), plan_item.purpose, maximum_length=80),
        "instruction": _clean_text(raw.get("instruction"), plan_item.purpose, maximum_length=260),
        "task_kind": "real_world_action",
        "supports_writing": _supports_writing(raw, task_type),
        "writing_prompt": _writing_prompt(raw, task_type),
        "replacement_allowed": bool(raw.get("replacement_allowed", True)),
        "completed": False,
        "required": bool(raw.get("required", False)),
        "estimated_minutes": plan_item.estimated_minutes,
        "input_schema": schema,
        "completion_actions": raw.get("completion_actions") or ["complete", "skip"],
    }


def _task_type(raw: dict[str, Any], plan_item: TaskPlanItem) -> TaskType:
    value = raw.get("type") or raw.get("task_type") or plan_item.task_type
    try:
        parsed = TaskType(value)
    except ValueError:
        return plan_item.task_type
    return parsed if parsed == plan_item.task_type else plan_item.task_type


def _task_id(raw: dict[str, Any], protocol_id: str, task_type: TaskType) -> str:
    value = raw.get("task_id")
    if isinstance(value, str) and 4 <= len(value) <= 80:
        return value
    if task_type == TaskType.UNSENT_MESSAGE:
        return "unsent_message"
    if task_type == TaskType.RECONSIDER_TIME:
        return "reconsider_time"
    if protocol_id == "needs_identification":
        return "expected_outcome"
    if protocol_id == "stimulus_control":
        return "close_access_until"
    fallback = re.sub(r"[^a-z0-9_]+", "_", f"{protocol_id}_{task_type.value}".casefold())
    return fallback[:80].strip("_") or "task"


def _clean_text(value: object, fallback: str, *, maximum_length: int) -> str:
    text = value if isinstance(value, str) and value.strip() else fallback
    return re.sub(r"\s+", " ", text.strip())[:maximum_length]


def _supports_writing(raw: dict[str, Any], task_type: TaskType) -> bool:
    if isinstance(raw.get("supports_writing"), bool):
        return bool(raw["supports_writing"])
    return task_type in {
        TaskType.UNSENT_MESSAGE,
        TaskType.LONG_TEXT,
        TaskType.SHORT_TEXT,
        TaskType.LIST_BUILDER,
    }


def _writing_prompt(raw: dict[str, Any], task_type: TaskType) -> str | None:
    value = raw.get("writing_prompt")
    if isinstance(value, str) and value.strip():
        return value.strip()[:180]
    if not _supports_writing(raw, task_type):
        return None
    instruction = raw.get("instruction")
    return (
        instruction.strip()[:180]
        if isinstance(instruction, str) and instruction.strip()
        else None
    )
