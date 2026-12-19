from datetime import UTC, datetime
from typing import Annotated, Any, Literal
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.ai.context import ContextBuilder
from app.ai.generator import ResponseGenerator
from app.ai.models import GeneratedIntervention, GeneratedTask
from app.api.dependencies import (
    AuthenticatedSession,
    adult_onboarded_read_session,
    adult_onboarded_session,
)
from app.llm.fallback import FIXED_INTERVENTION
from app.models.profile import Profile
from app.protocols.taxonomy import Constraint, SituationMode, TaskType
from app.schemas.intervention import InterventionContext, InterventionResult, SessionMode

router = APIRouter(tags=["interventions"])


class GenerationFallbackError(RuntimeError):
    pass


class InterventionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    mode: SessionMode
    time_bucket: Literal["morning", "afternoon", "evening", "late_night"]
    weekly_opens: Literal["none", "low", "moderate", "high"] = "none"


class OptionalContext(BaseModel):
    model_config = ConfigDict(extra="forbid")

    location: Literal["home", "work", "school", "public", "vehicle", "other"] | None = None
    current_position: (
        Literal["bed", "desk", "sitting", "standing", "walking", "parked", "driving", "other"]
        | None
    ) = None
    social_context: Literal["alone", "around_people", "unknown"] | None = None
    next_responsibility: str | None = Field(default=None, min_length=2, max_length=160)


class PrototypeSelection(BaseModel):
    model_config = ConfigDict(extra="forbid")

    mode: SessionMode
    optional_context: OptionalContext = Field(default_factory=OptionalContext)


class PrototypeInterventionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    selection: PrototypeSelection
    query: str = Field(min_length=2, max_length=500)
    client_timestamp: datetime
    client_timezone: str | None = Field(default=None, min_length=1, max_length=80)

    @field_validator("client_timestamp")
    @classmethod
    def client_timestamp_must_include_timezone(cls, value: datetime) -> datetime:
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("client_timestamp must include a timezone")
        return value


class PlanPolicy(BaseModel):
    model_config = ConfigDict(extra="forbid")

    schema_version: Literal[1] = 1
    fresh_duration_seconds: Literal[7200] = 7200
    hard_expiry_seconds: Literal[86400] = 86400
    max_active_plans: Literal[1] = 1


class InterventionStartResponse(BaseModel):
    session_id: str
    status: Literal["ready"]
    response: GeneratedIntervention
    timer_started_at: datetime
    timer_duration_seconds: int
    plan_policy: PlanPolicy


class InterventionStatusResponse(BaseModel):
    status: Literal["processing", "ready", "emergency", "error", "tasks_visible", "completed"]
    response: dict[str, Any] | None = None
    detail: str | None = None
    timer_started_at: datetime | None = None
    timer_duration_seconds: int | None = None
    tasks_ready_at: datetime | None = None
    tasks_opened_at: datetime | None = None
    delay_elapsed_seconds: int | None = None


class OpenTasksRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    opened_at: datetime
    delay_elapsed_seconds: int = Field(ge=0, le=86_400)

    @field_validator("opened_at")
    @classmethod
    def opened_at_must_include_timezone(cls, value: datetime) -> datetime:
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("opened_at must include a timezone")
        return value


class TaskStatusRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Literal["completed", "pending"]
    entry: str | None = Field(default=None, max_length=3000)


class FinishSessionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    delay_elapsed_seconds: int = Field(ge=0, le=86_400)


class SessionCompletionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    mode: SessionMode
    completed_task_count: int = Field(ge=0, le=3)
    skipped_task_count: int = Field(ge=0, le=3)

    @field_validator("skipped_task_count")
    @classmethod
    def three_outcomes(cls, value: int, info: Any) -> int:
        completed = info.data.get("completed_task_count")
        if isinstance(completed, int) and completed + value != 3:
            raise ValueError("completed and skipped task counts must total three")
        return value


class VaultWritingRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    session_id: str = Field(min_length=8, max_length=80)
    task_id: str = Field(min_length=4, max_length=80)
    content: str = Field(min_length=1, max_length=3000)
    source: Literal["task_writing"] = "task_writing"
    client_timestamp: datetime

    @field_validator("client_timestamp")
    @classmethod
    def client_timestamp_must_include_timezone(cls, value: datetime) -> datetime:
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("client_timestamp must include a timezone")
        return value


class VaultWritingResponse(BaseModel):
    vault_entry_id: str
    task_completed: bool
    saved_at: datetime


class ReplaceTaskResponse(BaseModel):
    task: GeneratedTask


@router.post("/sessions/complete", status_code=status.HTTP_204_NO_CONTENT)
async def complete_legacy_session(
    payload: SessionCompletionRequest,
    request: Request,
    session: Annotated[AuthenticatedSession, Depends(adult_onboarded_session)],
) -> None:
    await request.app.state.session_metadata_repository.create(
        profile_id=session.profile.id,
        mode=payload.mode,
        completed_task_count=payload.completed_task_count,
        skipped_task_count=payload.skipped_task_count,
    )


def _apply_plan_task_contract(result: GeneratedIntervention) -> GeneratedIntervention:
    slots: tuple[Literal["interrupt", "process", "act"], ...] = (
        "interrupt",
        "process",
        "act",
    )
    kinds: tuple[Literal["timer", "vault", "action"], ...] = (
        "timer",
        "vault",
        "action",
    )
    if len(result.tasks) != 3:
        raise ValueError("exactly_three_tasks_required")
    used_ids: set[str] = set()
    tasks: list[GeneratedTask] = []
    for index, task in enumerate(result.tasks):
        task_id = task.task_id if task.task_id not in used_ids else uuid4().hex
        used_ids.add(task_id)
        updates: dict[str, object] = {
            "task_id": task_id,
            "slot": slots[index],
            "kind": kinds[index],
            "duration_seconds": 600 if index == 0 else None,
        }
        if index == 1:
            updates["supports_writing"] = True
            updates["writing_prompt"] = task.writing_prompt or task.instruction
        tasks.append(task.model_copy(update=updates))
    return result.model_copy(update={"tasks": tasks})


def prototype_mode(mode: SessionMode) -> SituationMode:
    if mode == "something_else":
        return SituationMode.OTHER
    return SituationMode(mode)


def frequency_bucket(session_count: int) -> Literal["first", "low", "moderate", "high"]:
    if session_count <= 1:
        return "first"
    if session_count <= 4:
        return "low"
    if session_count <= 12:
        return "moderate"
    return "high"


def time_bucket(timestamp: datetime) -> Literal["morning", "afternoon", "evening", "late_night"]:
    hour = timestamp.hour
    if hour < 6:
        return "late_night"
    if hour < 12:
        return "morning"
    if hour < 18:
        return "afternoon"
    if hour < 23:
        return "evening"
    return "late_night"


def constraints_from_optional_context(optional_context: OptionalContext) -> set[Constraint]:
    constraints: set[Constraint] = set()
    if optional_context.location == "public" or optional_context.social_context == "around_people":
        constraints.add(Constraint.PUBLIC_ENVIRONMENT)
    responsibility = (optional_context.next_responsibility or "").casefold()
    if "sleep" in responsibility:
        constraints.add(Constraint.NEEDS_SLEEP)
    elif any(word in responsibility for word in ("work", "report", "shift", "deadline")):
        constraints.add(Constraint.NEEDS_WORK)
    elif any(word in responsibility for word in ("study", "school", "assignment", "exam")):
        constraints.add(Constraint.NEEDS_STUDY)
    if optional_context.current_position == "driving":
        constraints.add(Constraint.CURRENTLY_DRIVING)
    constraints.add(Constraint.LIMITED_TIME)
    return constraints


def _generation_failure_detail(generation_metadata: dict[str, object]) -> str:
    reason_codes = generation_metadata.get("validator_reason_codes")
    reason_code_set = set(reason_codes) if isinstance(reason_codes, list) else set()
    if "provider_generation_timeout" in reason_code_set:
        return "generation_provider_timeout"
    if "claude_not_logged_in" in reason_code_set:
        return "claude_not_logged_in"
    if "provider_generation_failed" in reason_code_set:
        return "generation_provider_failed"
    return "generation_validation_failed"


async def _build_generated_intervention(
    *,
    app: Any,
    profile: Profile,
    payload: PrototypeInterventionRequest,
    server_received_at: datetime,
    forced_session_id: str | None = None,
) -> tuple[GeneratedIntervention, dict[str, object], str]:
    optional_context = payload.selection.optional_context
    selected_constraints = constraints_from_optional_context(optional_context)
    selected_time_bucket = time_bucket(payload.client_timestamp)
    context = await ContextBuilder(
        app.state.session_metadata_repository,
        app.state.interaction_repository,
    ).build(
        profile=profile,
        mode=prototype_mode(payload.selection.mode),
        text=payload.query,
        time_bucket=selected_time_bucket,
        constraints=selected_constraints,
        optional_inputs=optional_context.model_dump(exclude_none=True),
    )
    current_request: dict[str, object] = {
        "mode": payload.selection.mode,
        "query": payload.query,
        "client_time": payload.client_timestamp.isoformat(),
        "optional_context": optional_context.model_dump(exclude_none=True),
    }
    result, generation_metadata = await ResponseGenerator().generate(
        app.state.llm_provider,
        context,
        payload.query,
        current_request,
    )
    if forced_session_id is not None:
        result = result.model_copy(update={"session_id": forced_session_id})
    metadata: dict[str, object] = {
        "selection": {
            "mode": payload.selection.mode,
            "optional_context": optional_context.model_dump(exclude_none=True),
        },
        "client_timestamp": payload.client_timestamp.isoformat(),
        "server_received_at": server_received_at.isoformat(),
        "derived_time_bucket": selected_time_bucket,
        "derived_constraints": [
            item.value for item in sorted(selected_constraints, key=lambda item: item.value)
        ],
        "generation": generation_metadata,
    }
    return result, metadata, selected_time_bucket


async def _checked_safety_detail(
    *,
    app: Any,
    payload: PrototypeInterventionRequest,
) -> str | None:
    if payload.selection.optional_context.current_position == "driving":
        return "driving_hold"
    last_error: Exception | None = None
    for _ in range(2):
        try:
            safety = await app.state.llm_provider.check_safety(payload.query)
            break
        except Exception as exc:
            last_error = exc
    else:
        raise HTTPException(status_code=503, detail="safety_provider_failed") from last_error
    if safety.concern:
        provider_failures = {
            "claude_not_logged_in",
            "safety_provider_failed",
            "safety_provider_timeout",
        }
        reason_codes = set(safety.reason_codes)
        detail = (
            next(iter(reason_codes.intersection(provider_failures)))
            if reason_codes.intersection(provider_failures)
            else safety.route
        )
        return str(detail)
    return None


async def _build_generated_intervention_with_retry(
    *,
    app: Any,
    profile: Profile,
    payload: PrototypeInterventionRequest,
    server_received_at: datetime,
    forced_session_id: str,
) -> tuple[GeneratedIntervention, dict[str, object]]:
    last_error: Exception | None = None
    for _ in range(2):
        try:
            result, metadata, _ = await _build_generated_intervention(
                app=app,
                profile=profile,
                payload=payload,
                server_received_at=server_received_at,
                forced_session_id=forced_session_id,
            )
            generation = metadata.get("generation")
            if isinstance(generation, dict) and generation.get("fallback_used") is True:
                raise GenerationFallbackError(_generation_failure_detail(generation))
            return result, metadata
        except Exception as exc:
            last_error = exc
    detail = (
        str(last_error) if isinstance(last_error, GenerationFallbackError) else "generation_failed"
    )
    raise HTTPException(status_code=503, detail=detail) from last_error


def _status_response(document: dict[str, Any]) -> InterventionStatusResponse:
    payload = document.get("payload", {})
    request_context = payload.get("request_context", {})
    response = payload.get("response")
    status_value = payload.get("status")
    if not isinstance(status_value, str):
        status_value = "ready" if response else "processing"
    return InterventionStatusResponse(
        status=status_value,
        response=response if isinstance(response, dict) else None,
        detail=payload.get("detail"),
        timer_started_at=request_context.get("timer_started_at"),
        timer_duration_seconds=request_context.get("timer_duration_seconds"),
        tasks_ready_at=payload.get("tasks_ready_at"),
        tasks_opened_at=payload.get("tasks_opened_at"),
        delay_elapsed_seconds=payload.get("delay_elapsed_seconds"),
    )


def _replacement_task(
    *,
    session_id: str,
    original_task: dict[str, Any],
    existing_tasks: list[dict[str, Any]],
    request_context: dict[str, Any],
) -> GeneratedTask:
    optional = request_context.get("optional_context", {})
    immediate = optional.get("next_responsibility", "") if isinstance(optional, dict) else ""
    existing_text = " ".join(
        str(task.get("instruction", "")).casefold()
        for task in existing_tasks
        if isinstance(task, dict)
    )
    candidates = [
        (
            "phone_distance_replacement",
            "Create ten minutes of distance",
            "Leave the current thread closed while keeping the Sable plan visible for ten minutes.",
            False,
        ),
        (
            "visible_task_replacement",
            "Finish one visible task",
            "Complete one small visible task nearby, such as clearing one surface "
            "or organizing five things.",
            False,
        ),
        (
            "environment_shift_replacement",
            "Change the immediate environment",
            "For five minutes, move to another safe nearby place or change what is "
            "playing around you.",
            False,
        ),
        (
            "facts_replacement",
            "Write only known facts",
            "Write three facts you know and leave out anything you are assuming.",
            True,
        ),
    ]
    if isinstance(immediate, str) and immediate.strip():
        candidates.insert(
            1,
            (
                "responsibility_replacement",
                "Finish one concrete section",
                f"Work on this next responsibility for fifteen minutes: {immediate.strip()}.",
                False,
            ),
        )
    original_text = str(original_task.get("instruction", "")).casefold()
    selected = candidates[0]
    for candidate in candidates:
        if (
            candidate[2].casefold() not in existing_text
            and candidate[2].casefold() != original_text
        ):
            selected = candidate
            break
    task_id, title, instruction, supports_writing = selected
    return GeneratedTask(
        task_id=f"{task_id}_{uuid4().hex[:8]}",
        protocol_id="replacement",
        type=TaskType.LONG_TEXT if supports_writing else TaskType.ACTION,
        title=title,
        instruction=instruction,
        task_kind="real_world_action",
        supports_writing=supports_writing,
        writing_prompt=instruction if supports_writing else None,
        replacement_allowed=True,
        completed=False,
        estimated_minutes=5,
        input_schema={
            "component": "long_text" if supports_writing else "action",
            "placeholder": instruction if supports_writing else None,
            "maximum_length": 1000 if supports_writing else None,
        },
    )


@router.post("/interventions/generate", response_model=InterventionResult)
async def generate_intervention(
    payload: InterventionRequest,
    request: Request,
    session: Annotated[AuthenticatedSession, Depends(adult_onboarded_session)],
) -> InterventionResult:
    await request.app.state.rate_limiter.check(f"intervention:{session.profile.id}", limit=20)
    context = InterventionContext(
        mode=payload.mode,
        time_bucket=payload.time_bucket,
        session_frequency=frequency_bucket(session.profile.session_count),
        weekly_opens=payload.weekly_opens,
        country_code="US",
    )
    try:
        raw = await request.app.state.llm_provider.generate_intervention(context)
        result = InterventionResult.model_validate(raw)
    except Exception:
        result = FIXED_INTERVENTION.model_copy(deep=True)
    try:
        await request.app.state.interaction_repository.record(
            session.profile.id,
            "intervention",
            {
                "context": context.model_dump(),
                "note": result.note,
                "tasks": [task.model_dump() for task in result.tasks],
            },
        )
    except Exception:
        pass
    return result


@router.post("/interventions", response_model=InterventionStartResponse)
async def start_intervention(
    payload: PrototypeInterventionRequest,
    request: Request,
    session: Annotated[AuthenticatedSession, Depends(adult_onboarded_session)],
) -> InterventionStartResponse:
    await request.app.state.rate_limiter.check(
        f"prototype-intervention:{session.profile.id}", limit=20
    )
    session_id = uuid4().hex
    server_received_at = datetime.now(UTC)
    timer_duration_seconds = 300

    safety_detail = await _checked_safety_detail(app=request.app, payload=payload)
    if safety_detail is not None:
        raise HTTPException(status_code=409, detail=safety_detail)

    result, _metadata = await _build_generated_intervention_with_retry(
        app=request.app,
        profile=session.profile,
        payload=payload,
        server_received_at=server_received_at,
        forced_session_id=session_id,
    )
    result = _apply_plan_task_contract(result)

    timer_started_at = server_received_at
    return InterventionStartResponse(
        session_id=session_id,
        status="ready",
        response=result,
        timer_started_at=timer_started_at,
        timer_duration_seconds=timer_duration_seconds,
        plan_policy=PlanPolicy(),
    )


@router.get("/interventions/{session_id}/status", response_model=InterventionStatusResponse)
async def intervention_status(
    session_id: str,
    request: Request,
    session: Annotated[AuthenticatedSession, Depends(adult_onboarded_read_session)],
) -> InterventionStatusResponse:
    document = await request.app.state.interaction_repository.get_intervention_session(
        session.profile.id,
        session_id,
    )
    if not document:
        raise HTTPException(status_code=404, detail="Session not found")
    return _status_response(document)


@router.post("/interventions/{session_id}/open-tasks", status_code=status.HTTP_204_NO_CONTENT)
async def open_intervention_tasks(
    session_id: str,
    payload: OpenTasksRequest,
    request: Request,
    session: Annotated[AuthenticatedSession, Depends(adult_onboarded_session)],
) -> None:
    updated = await request.app.state.interaction_repository.record_tasks_opened(
        session.profile.id,
        session_id,
        payload.opened_at,
        payload.delay_elapsed_seconds,
    )
    if not updated:
        raise HTTPException(status_code=404, detail="Session not found")


@router.post("/interventions/prototype/generate", response_model=GeneratedIntervention)
async def generate_prototype_intervention(
    payload: PrototypeInterventionRequest,
    request: Request,
    session: Annotated[AuthenticatedSession, Depends(adult_onboarded_session)],
) -> GeneratedIntervention:
    await request.app.state.rate_limiter.check(
        f"prototype-intervention:{session.profile.id}", limit=20
    )
    try:
        safety = await request.app.state.llm_provider.check_safety(payload.query)
    except Exception:
        raise HTTPException(status_code=409, detail="safety_provider_failed") from None
    if safety.concern:
        provider_failures = {
            "claude_not_logged_in",
            "safety_provider_failed",
            "safety_provider_timeout",
        }
        reason_codes = set(safety.reason_codes)
        detail = (
            next(iter(reason_codes.intersection(provider_failures)))
            if reason_codes.intersection(provider_failures)
            else safety.route
        )
        raise HTTPException(status_code=409, detail=detail)

    server_received_at = datetime.now(UTC)
    result, metadata, _ = await _build_generated_intervention(
        app=request.app,
        profile=session.profile,
        payload=payload,
        server_received_at=server_received_at,
    )
    generation = metadata.get("generation")
    if isinstance(generation, dict) and generation.get("fallback_used") is True:
        raise HTTPException(status_code=503, detail=_generation_failure_detail(generation))
    await request.app.state.interaction_repository.create_intervention_session(
        session.profile.id,
        result.session_id,
        result.model_dump(mode="json"),
        metadata,
    )
    return result


@router.post(
    "/interventions/{session_id}/tasks/{task_id}/status",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def update_task_status(
    session_id: str,
    task_id: str,
    payload: TaskStatusRequest,
    request: Request,
    session: Annotated[AuthenticatedSession, Depends(adult_onboarded_session)],
) -> None:
    updated = await request.app.state.interaction_repository.update_task_status(
        profile_id=session.profile.id,
        session_id=session_id,
        task_id=task_id,
        status_value=payload.status,
        entry=payload.entry,
    )
    if not updated:
        raise HTTPException(status_code=404, detail="Task not found")


@router.post(
    "/interventions/{session_id}/tasks/{task_id}/replace", response_model=ReplaceTaskResponse
)
async def replace_intervention_task(
    session_id: str,
    task_id: str,
    request: Request,
    session: Annotated[AuthenticatedSession, Depends(adult_onboarded_session)],
) -> ReplaceTaskResponse:
    document = await request.app.state.interaction_repository.get_intervention_session(
        session.profile.id,
        session_id,
    )
    if not document:
        raise HTTPException(status_code=404, detail="Session not found")
    payload = document.get("payload", {})
    if not isinstance(payload, dict):
        raise HTTPException(status_code=404, detail="Session not found")
    if payload.get("task_statuses", {}).get(task_id) == "completed":
        raise HTTPException(status_code=409, detail="completed_task_cannot_be_replaced")
    response = payload.get("response", {})
    tasks = response.get("tasks", []) if isinstance(response, dict) else []
    if not isinstance(tasks, list):
        raise HTTPException(status_code=404, detail="Task not found")
    original_task = next(
        (task for task in tasks if isinstance(task, dict) and task.get("task_id") == task_id),
        None,
    )
    if not isinstance(original_task, dict):
        raise HTTPException(status_code=404, detail="Task not found")
    if original_task.get("replacement_allowed") is False:
        raise HTTPException(status_code=409, detail="task_replacement_not_allowed")
    replacement = _replacement_task(
        session_id=session_id,
        original_task=original_task,
        existing_tasks=tasks,
        request_context=payload.get("request_context", {})
        if isinstance(payload.get("request_context"), dict)
        else {},
    )
    updated = await request.app.state.interaction_repository.replace_task(
        session.profile.id,
        session_id,
        task_id,
        replacement.model_dump(mode="json"),
    )
    if not updated:
        raise HTTPException(status_code=404, detail="Task not found")
    return ReplaceTaskResponse(task=replacement)


@router.post("/vault/task-writing", response_model=VaultWritingResponse)
async def save_task_writing(
    payload: VaultWritingRequest,
    request: Request,
    session: Annotated[AuthenticatedSession, Depends(adult_onboarded_session)],
) -> VaultWritingResponse:
    saved = await request.app.state.interaction_repository.save_task_writing_to_vault(
        session.profile.id,
        payload.session_id,
        payload.task_id,
        payload.content,
        payload.source,
        payload.client_timestamp,
    )
    if saved is None:
        raise HTTPException(status_code=404, detail="Task not found")
    return VaultWritingResponse.model_validate(saved)


@router.post("/interventions/{session_id}/finish", status_code=status.HTTP_204_NO_CONTENT)
async def finish_intervention_session(
    session_id: str,
    payload: FinishSessionRequest,
    request: Request,
    session: Annotated[AuthenticatedSession, Depends(adult_onboarded_session)],
) -> None:
    document = await request.app.state.interaction_repository.get_intervention_session(
        session.profile.id,
        session_id,
    )
    if not document:
        raise HTTPException(status_code=404, detail="Session not found")
    session_payload = document.get("payload", {})
    statuses = (
        session_payload.get("task_statuses", {})
        if isinstance(session_payload, dict)
        and isinstance(session_payload.get("task_statuses"), dict)
        else {}
    )
    completed_count = sum(1 for value in statuses.values() if value == "completed")
    if completed_count < 1:
        raise HTTPException(status_code=409, detail="at_least_one_task_required")
    updated = await request.app.state.interaction_repository.finish_intervention_session(
        session.profile.id,
        session_id,
        payload.delay_elapsed_seconds,
    )
    if not updated:
        raise HTTPException(status_code=404, detail="Session not found")
    mode = (
        session_payload.get("request_context", {}).get("mode")
        if isinstance(session_payload, dict)
        and isinstance(session_payload.get("request_context"), dict)
        else "unknown"
    )
    await request.app.state.session_metadata_repository.create(
        profile_id=session.profile.id,
        mode=mode if isinstance(mode, str) else "unknown",
        completed_task_count=completed_count,
        skipped_task_count=max(0, 3 - completed_count),
    )
