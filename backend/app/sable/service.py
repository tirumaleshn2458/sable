import json
from datetime import UTC, datetime
from time import perf_counter
from typing import Literal
from uuid import uuid4

from app.sable.action_catalog import approved_actions
from app.sable.context import extract_session_context
from app.sable.direct_planner import (
    DIRECT_PROMPT_VERSION,
    DirectOutputError,
    direct_input_diagnostics,
    generate_direct_with_provider,
)
from app.sable.direct_validation import (
    generated_instruction_hashes,
    generated_sequence_signature,
    render_direct_tasks,
    validate_direct_response,
)
from app.sable.filtering import filter_actions
from app.sable.models import (
    ApprovedAction,
    CandidateSequence,
    FailureResponse,
    FilterContext,
    GeneratedSafetyHoldDraft,
    GeneratedTasksDraft,
    GenerateSequenceRequest,
    GenerateSequenceResponse,
    RenderedTask,
    ResolvedContext,
    Responsibility,
    SafetyHoldResponse,
    Stage,
    TasksResponse,
)
from app.sable.positive_line import fallback_positive_line, resolve_positive_line
from app.sable.responsibilities import render_responsibility_actions
from app.sable.sequences import build_candidate_sequences

OFFLINE_CATALOG_VERSION = "offline-catalog-compat-v1"



def build_context(payload: GenerateSequenceRequest) -> FilterContext:
    return FilterContext(
        session=extract_session_context(payload),
        privacy=payload.privacy,
        transport_state=payload.transport_state,
        profile=payload.compiled_profile,
        history=payload.bounded_history,
        resolved_context=payload.resolved_context,
    )


def responsibility_from_context(context: FilterContext) -> Responsibility | None:
    value = context.session.next_responsibility
    responsibility_id = value.get("source_id") or value.get("id")
    if not isinstance(responsibility_id, str):
        return None
    return Responsibility.model_validate(
        {
            "id": responsibility_id,
            "label": value.get("label"),
            "responsibility_type": value.get("responsibility_type"),
            "actionable_part": value.get("actionable_part"),
        }
    )


def candidate_pool_from_context(
    context: FilterContext,
) -> tuple[dict[Stage, list[ApprovedAction]], list[CandidateSequence]]:
    responsibility = responsibility_from_context(context)
    rendered = render_responsibility_actions(responsibility)
    actions = approved_actions(
        rendered,
        include_personal_forward=responsibility is None,
    )
    eligible = filter_actions(actions, context)
    specific_forward = [action for action in eligible[Stage.FORWARD] if not action.fallback_only]
    if specific_forward:
        eligible[Stage.FORWARD] = specific_forward
    return eligible, build_candidate_sequences(eligible, context)


def candidate_pool(
    payload: GenerateSequenceRequest,
) -> tuple[FilterContext, dict[Stage, list[ApprovedAction]], list[CandidateSequence]]:
    context = build_context(payload)
    eligible, candidates = candidate_pool_from_context(context)
    return context, eligible, candidates


def catalog_failure_response(
    context: FilterContext,
    eligible: dict[Stage, list[ApprovedAction]],
    candidates: list[CandidateSequence],
) -> FailureResponse:
    del context
    for stage, reason in (
        (Stage.RESET, "no_reset_action"),
        (Stage.SHIFT, "no_shift_action"),
        (Stage.FORWARD, "no_forward_action"),
    ):
        if not eligible[stage]:
            return FailureResponse(reason_code=reason)
    if not candidates:
        return FailureResponse(reason_code="no_connected_sequence")
    return FailureResponse(reason_code="no_connected_sequence")


def catalog_matched_context_ids(
    stage: Stage,
    resolved: ResolvedContext | None,
) -> list[str]:
    if resolved is None:
        return []
    ids: list[str] = []
    if resolved.location:
        ids.append(f"location.{resolved.location}")
    if stage == Stage.FORWARD and resolved.next_responsibility:
        ids.append(f"next_responsibility.{resolved.next_responsibility}")
    return ids


def tasks_response(
    candidate: CandidateSequence,
    actions: tuple[ApprovedAction, ApprovedAction, ApprovedAction] | None = None,
    generation_source: Literal["mock", "offline"] = "offline",
    crisis_type_id: str = "other",
    model_version: str = "not_configured",
    context: FilterContext | None = None,
) -> TasksResponse:
    rendered_actions = actions or candidate.actions
    generated_at = datetime.now(UTC).isoformat()
    # Catalog plans carry the same connected-plan metadata as generated ones, so
    # the client never has to guess whether the last task bridges back to the
    # selected responsibility.
    resolved = context.resolved_context if context is not None else None
    return TasksResponse(
        session_id=uuid4().hex,
        sequence_id=uuid4().hex,
        sequence_signature=candidate.signature,
        positive_line=fallback_positive_line(crisis_type_id),
        positive_line_source="fallback",
        positive_line_generated_at=generated_at,
        model_version=model_version,
        tasks=[
            RenderedTask(
                action_id=action.action_id,
                stage=stage,
                instruction=action.instruction,
                done_when=action.done_when,
                task_family_id=action.task_family_id,
                estimated_duration_seconds=action.estimated_duration_seconds,
                matched_context_ids=catalog_matched_context_ids(stage, resolved),
                avoided_preference_ids=(
                    [f"boredom.{item}" for item in resolved.boredom_avoidance]
                    if resolved is not None and stage == Stage.SHIFT
                    else []
                ),
                supports_next_responsibility=(
                    stage == Stage.FORWARD
                    and resolved is not None
                    and resolved.next_responsibility is not None
                ),
                writing=action.writing,
            )
            for stage, action in zip(
                (Stage.RESET, Stage.SHIFT, Stage.FORWARD),
                rendered_actions,
                strict=True,
            )
        ],
        generation_source=generation_source,
        prompt_version=OFFLINE_CATALOG_VERSION,
        generated_at=generated_at,
    )


async def generate_sequence(
    payload: GenerateSequenceRequest,
    provider: object,
    llm_mode: str = "unknown",
    log_generated_task_text: bool = False,
) -> GenerateSequenceResponse:
    context = build_context(payload)
    if llm_mode == "openai":
        return await generate_direct_sequence(
            context,
            provider,
            log_generated_task_text=log_generated_task_text,
        )
    if llm_mode not in {"mock", "offline"}:
        return FailureResponse(reason_code="provider_failure")
    eligible, candidates = candidate_pool_from_context(context)
    if not candidates:
        return catalog_failure_response(context, eligible, candidates)
    source: Literal["mock", "offline"] = "mock" if llm_mode == "mock" else "offline"
    return tasks_response(
        candidates[0],
        generation_source=source,
        crisis_type_id=context.session.crisis_type_id,
        model_version=str(getattr(provider, "model", "not_configured")),
        context=context,
    )


async def generate_direct_sequence(
    context: FilterContext,
    provider: object,
    avoided_tasks: tuple[RenderedTask, ...] = (),
    log_generated_task_text: bool = False,
) -> GenerateSequenceResponse:
    request_id = uuid4().hex
    provider_call_count = 0
    started = perf_counter()
    model = str(getattr(provider, "model", "unknown"))
    input_tokens: int | None = None
    output_tokens: int | None = None
    prompt_context_hash, recent_task_avoid_count = direct_input_diagnostics(
        context, avoided_tasks
    )

    def diagnostics(
        status: str,
        validation_codes: tuple[str, ...] = (),
        draft: GeneratedTasksDraft | None = None,
        error_type: str | None = None,
        schema_validation_issues: tuple[str, ...] = (),
    ) -> None:
        payload: dict[str, object] = {
            "request_id": request_id,
            "llm_mode": "openai",
            "generation_source": "direct_openai",
            "prompt_version": DIRECT_PROMPT_VERSION,
            "model": model,
            "provider_call_count": provider_call_count,
            "openai_calls_per_request": provider_call_count,
            "generation_status": status,
            "response_status": status,
            "validation_codes": list(validation_codes),
            "generated_task_stages": (
                [task.stage.value for task in draft.tasks] if draft else []
            ),
            "generated_instruction_hashes": (
                generated_instruction_hashes(draft.tasks) if draft else []
            ),
            "provider_latency_ms": round((perf_counter() - started) * 1000, 2),
            "provider_input_tokens": input_tokens,
            "provider_output_tokens": output_tokens,
            "prompt_context_hash": prompt_context_hash,
            "recent_task_avoid_count": recent_task_avoid_count,
            "catalog_fallback": False,
            "retry_count": 0,
        }
        if error_type is not None:
            payload["error_type"] = error_type
        if schema_validation_issues:
            payload["schema_validation_issues"] = list(schema_validation_issues)
        if log_generated_task_text and draft is not None:
            payload["generated_task_text"] = [task.instruction for task in draft.tasks]
        print(f"[Sable generation] {json.dumps(payload, sort_keys=True)}", flush=True)

    if getattr(provider, "generate_sable_sequence", None) is None:
        diagnostics("failure", ("provider_failure",))
        return FailureResponse(reason_code="provider_failure")

    try:
        provider_call_count = 1
        generated = await generate_direct_with_provider(provider, context, avoided_tasks)
        model = generated.model
        input_tokens = generated.input_tokens
        output_tokens = generated.output_tokens
    except DirectOutputError as exc:
        diagnostics(
            "failure",
            (exc.code,),
            schema_validation_issues=exc.validation_issues,
        )
        return FailureResponse(reason_code=exc.code)
    except Exception as exc:
        diagnostics("failure", ("provider_failure",), error_type=type(exc).__name__)
        return FailureResponse(reason_code="provider_failure")

    response = generated.response
    reasons = validate_direct_response(response, context, avoided_tasks)
    if reasons:
        draft = response if isinstance(response, GeneratedTasksDraft) else None
        diagnostics("failure", reasons, draft)
        return FailureResponse(safety=response.safety, reason_code=reasons[0])
    if isinstance(response, GeneratedTasksDraft):
        diagnostics("tasks", draft=response)
        positive_line, positive_line_source = resolve_positive_line(
            response.positive_line,
            context.session.crisis_type_id,
        )
        generated_at = datetime.now(UTC).isoformat()
        return TasksResponse(
            safety=response.safety,
            session_id=uuid4().hex,
            sequence_id=uuid4().hex,
            sequence_signature=generated_sequence_signature(response.tasks),
            positive_line=positive_line,
            positive_line_source=positive_line_source,
            positive_line_generated_at=generated_at,
            model_version=model,
            tasks=render_direct_tasks(response, context),
            generation_source="direct_openai",
            prompt_version=DIRECT_PROMPT_VERSION,
            generated_at=generated_at,
        )
    if isinstance(response, GeneratedSafetyHoldDraft):
        diagnostics("safety_hold")
        return SafetyHoldResponse(
            safety=response.safety,
            reason_code=response.safety.reason or "unknown_immediate_danger",
        )
    diagnostics("failure", ("unknown_status",))
    return FailureResponse(reason_code="unknown_status")
