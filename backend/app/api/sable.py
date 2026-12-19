import json
import re
from datetime import UTC, datetime
from typing import Annotated
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Request

from app.api.dependencies import (
    AuthenticatedSession,
    adult_onboarded_read_session,
    adult_onboarded_session,
)
from app.sable.context import extract_session_context
from app.sable.direct_planner import DIRECT_PROMPT_VERSION
from app.sable.models import (
    ClearSafetyResponse,
    ExtractedSessionContext,
    FailureResponse,
    FilterContext,
    GenerateSequenceRequest,
    GenerateSequenceResponse,
    PreferenceEffectivenessItem,
    RegenerateSequenceRequest,
    RenderedTask,
    SableTaskWritingRequest,
    SableVaultWriteResponse,
    SafetyAssessment,
    SafetyCheckRequest,
    SafetyCheckResponse,
    SafetyHoldResponse,
    SignedRegenerationContext,
    TasksResponse,
)
from app.sable.positive_line import resolve_positive_line, validate_positive_line
from app.sable.service import (
    build_context,
    candidate_pool_from_context,
    catalog_failure_response,
    generate_direct_sequence,
    generate_sequence,
    tasks_response,
)

router = APIRouter(prefix="/sable", tags=["sable"])
ACTIVE_DRIVING = re.compile(r"\b(i am|i'm|currently) driving\b|\bbehind the wheel\b", re.I)


def _iso(value: object) -> str | None:
    if isinstance(value, datetime):
        return value.astimezone(UTC).isoformat()
    return value if isinstance(value, str) else None


def _safety_session_payload(
    payload: GenerateSequenceRequest,
    safety: SafetyAssessment,
    reason_code: str,
) -> dict[str, object]:
    profile = payload.compiled_profile
    return {
        "session_id": uuid4().hex,
        "selected_moment": payload.crisis_type_id,
        "original_input": payload.pain_text,
        "additional_context": {
            "location_id": payload.location_id,
            "custom_location_label": payload.custom_location_label,
            "social_setting_id": payload.social_setting_id,
            "privacy": payload.privacy,
            "transport_state": payload.transport_state,
            "responsibility_selection_id": payload.responsibility_selection_id,
            "next_responsibility": (
                payload.next_responsibility.model_dump(mode="json")
                if payload.next_responsibility
                else None
            ),
        },
        "selected_positive_preferences": [
            item.model_dump(mode="json") for item in profile.selected_positive_preferences
        ],
        "selected_context": [
            item.model_dump(mode="json") for item in profile.selected_context
        ],
        "selected_exclusion_ids": profile.selected_exclusion_ids,
        "hard_limits": profile.hard_limits,
        "writing_preference": profile.preferred_writing_surface,
        "preferred_duration": profile.preferred_duration.model_dump(mode="json"),
        "safety": safety.model_dump(mode="json"),
        "reason_code": reason_code,
    }


async def _stored_sequence_response(
    document: dict[str, object],
    request: Request,
    profile_id: str,
    *,
    touch_opened: bool = False,
) -> TasksResponse:
    repository = request.app.state.interaction_repository
    sequence_id = str(document["sequence_id"])
    if touch_opened:
        touched = await repository.touch_sable_sequence_opened(profile_id, sequence_id)
        if touched is not None:
            document = touched
    task_documents = await repository.list_sable_tasks(profile_id, sequence_id)
    selected_moment = str(document.get("selected_moment", "other"))
    stored_positive_line = validate_positive_line(document.get("positive_line"))
    if stored_positive_line is None:
        positive_line, positive_line_source = resolve_positive_line(
            None,
            selected_moment,
        )
    else:
        positive_line = stored_positive_line
        stored_source = document.get("positive_line_source")
        positive_line_source = (
            str(stored_source)
            if stored_source in {"model", "fallback"}
            else "fallback"
        )
    tasks = [
        RenderedTask(
            action_id=str(task["action_id"]),
            stage=str(task["stage"]),
            instruction=str(task["instruction"]),
            done_when=str(task["done_when"]),
            task_family_id=str(task.get("task_family_id", f"generated_{task['stage']}")),
            estimated_duration_seconds=int(task["estimated_seconds"]),
            matched_preference_ids=[str(value) for value in task.get("matched_preference_ids", [])],
            writing=task.get("writing", {}),
            observable_completion=True,
            task_status=str(task.get("status", "pending")),
            generated_at=_iso(task.get("generated_at")),
            completed_at=_iso(task.get("completed_at")),
            rejected_at=_iso(task.get("rejected_at")),
            task_order=int(task.get("task_order", index)),
            replacement_for_action_id=task.get("replacement_for_action_id"),
        )
        for index, task in enumerate(task_documents)
    ]
    response = TasksResponse(
        safety=document.get("safety", {"level": "clear", "reason": None}),
        session_id=str(document["session_id"]),
        sequence_id=sequence_id,
        sequence_signature=str(document["sequence_signature"]),
        positive_line=positive_line,
        positive_line_source=positive_line_source,
        positive_line_generated_at=(
            _iso(document.get("positive_line_generated_at"))
            or _iso(document.get("generated_at"))
            or datetime.now(UTC).isoformat()
        ),
        model_version=str(
            document.get("model_version", document.get("model", "unknown"))
        ),
        tasks=tasks,
        generation_source=str(document.get("generation_source", "direct_openai")),
        prompt_version=str(document.get("prompt_version", DIRECT_PROMPT_VERSION)),
        generated_at=_iso(document.get("generated_at")) or datetime.now(UTC).isoformat(),
        original_input=str(document.get("original_input", "")),
        selected_moment=selected_moment,
        additional_context=document.get("additional_context", {}),
        note=document.get("note"),
        plan_status=str(document.get("status", "generated")),
        expires_at=_iso(document.get("expires_at")),
        first_opened_at=_iso(document.get("first_opened_at")),
        last_opened_at=_iso(document.get("last_opened_at")),
    )
    return with_regeneration_token(
        response,
        request,
        profile_id,
        FilterContext.model_validate(document["request_context"]),
    )


async def _persist_generated_sequence(
    response: TasksResponse,
    request: Request,
    profile_id: str,
    context: FilterContext,
    client_request_id: str | None,
    *,
    replacement_for_sequence_id: str | None = None,
    replacement_for_action_id: str | None = None,
    replacement_stage: str | None = None,
) -> TasksResponse:
    document = await request.app.state.interaction_repository.create_sable_sequence(
        profile_id,
        response.model_dump(mode="json"),
        context.model_dump(mode="json"),
        str(getattr(request.app.state.llm_provider, "model", "unknown")),
        client_request_id,
        replacement_for_sequence_id,
        replacement_for_action_id,
        replacement_stage,
    )
    return await _stored_sequence_response(document, request, profile_id)


def with_regeneration_token(
    response: TasksResponse,
    request: Request,
    profile_id: str,
    context: object,
) -> TasksResponse:
    from app.sable.models import FilterContext

    concrete_context = FilterContext.model_validate(context)
    token = request.app.state.sable_regeneration_signer.sign(
        SignedRegenerationContext(
            profile_id=profile_id,
            sequence_id=response.sequence_id,
            action_ids=[task.action_id for task in response.tasks],
            context=concrete_context,
            previous_tasks=response.tasks,
        )
    )
    return response.model_copy(update={"regeneration_token": token})


async def safety_result(payload: SafetyCheckRequest, request: Request) -> SafetyCheckResponse:
    if payload.operating_equipment:
        return SafetyHoldResponse(
            safety=SafetyAssessment(level="urgent", reason="unknown_immediate_danger"),
            reason_code="operating_equipment",
        )
    if ACTIVE_DRIVING.search(payload.pain_text):
        return SafetyHoldResponse(
            safety=SafetyAssessment(level="urgent", reason="currently_driving"),
            reason_code="driving_hold",
        )
    try:
        result = await request.app.state.llm_provider.check_safety(payload.pain_text)
    except Exception:
        return SafetyHoldResponse(
            safety=SafetyAssessment(level="concern", reason="unknown_immediate_danger"),
            reason_code="safety_service_unavailable",
        )
    if not hasattr(result, "concern"):
        return SafetyHoldResponse(
            safety=SafetyAssessment(level="concern", reason="unknown_immediate_danger"),
            reason_code="safety_response_invalid",
        )
    if result.concern:
        reason = result.route if result.route != "normal" else "higher_support_required"
        return SafetyHoldResponse(
            safety=SafetyAssessment(level="concern", reason="unknown_immediate_danger"),
            reason_code=reason,
        )
    return ClearSafetyResponse()


@router.post("/safety-check", response_model=SafetyCheckResponse)
async def sable_safety_check(
    payload: SafetyCheckRequest,
    request: Request,
    session: Annotated[AuthenticatedSession, Depends(adult_onboarded_session)],
) -> SafetyCheckResponse:
    await request.app.state.rate_limiter.check(f"sable-safety:{session.profile.id}", limit=20)
    return await safety_result(payload, request)


@router.post("/extract-context", response_model=ExtractedSessionContext)
async def sable_extract_context(
    payload: GenerateSequenceRequest,
    request: Request,
    session: Annotated[AuthenticatedSession, Depends(adult_onboarded_session)],
) -> ExtractedSessionContext:
    await request.app.state.rate_limiter.check(f"sable-context:{session.profile.id}", limit=30)
    return extract_session_context(payload)


@router.post("/generate-sequence", response_model=GenerateSequenceResponse)
async def sable_generate_sequence(
    payload: GenerateSequenceRequest,
    request: Request,
    session: Annotated[AuthenticatedSession, Depends(adult_onboarded_session)],
) -> GenerateSequenceResponse:
    await request.app.state.rate_limiter.check(f"sable-sequence:{session.profile.id}", limit=20)
    if payload.location_id in {"driving", "driver"} or ACTIVE_DRIVING.search(
        payload.pain_text
    ):
        driving_safety = SafetyAssessment(level="urgent", reason="currently_driving")
        await request.app.state.interaction_repository.record(
            session.profile.id,
            "sable_safety_hold_v1",
            _safety_session_payload(payload, driving_safety, "driving_hold"),
        )
        print(
            "[Sable generation] "
            + json.dumps(
                {
                    "request_id": uuid4().hex,
                    "llm_mode": request.app.state.settings.llm_mode,
                    "generation_source": "direct_openai",
                    "prompt_version": DIRECT_PROMPT_VERSION,
                    "model": str(
                        getattr(request.app.state.llm_provider, "model", "not_called")
                    ),
                    "provider_call_count": 0,
                    "openai_calls_per_request": 0,
                    "generation_status": "safety_hold",
                    "response_status": "safety_hold",
                    "validation_codes": ["explicit_driving_conflict"],
                    "generated_task_stages": [],
                    "generated_instruction_hashes": [],
                    "provider_latency_ms": 0,
                    "provider_input_tokens": None,
                    "provider_output_tokens": None,
                    "catalog_fallback": False,
                    "retry_count": 0,
                },
                sort_keys=True,
            ),
            flush=True,
        )
        return SafetyHoldResponse(
            safety=driving_safety,
            reason_code="driving_hold",
        )
    if payload.client_request_id:
        existing = await request.app.state.interaction_repository.get_sable_sequence_by_request(
            session.profile.id, payload.client_request_id
        )
        if existing is not None:
            return await _stored_sequence_response(existing, request, session.profile.id)
    response = await generate_sequence(
        payload,
        request.app.state.llm_provider,
        request.app.state.settings.llm_mode,
        request.app.state.settings.sable_log_generated_task_text,
    )
    if isinstance(response, TasksResponse):
        try:
            current = await request.app.state.interaction_repository.get_current_sable_sequence(
                session.profile.id
            )
            response = await _persist_generated_sequence(
                response,
                request,
                session.profile.id,
                build_context(payload),
                payload.client_request_id,
            )
            if current is not None and str(current["sequence_id"]) != response.sequence_id:
                await request.app.state.interaction_repository.mark_sable_sequence_status(
                    session.profile.id, str(current["sequence_id"]), "superseded"
                )
        except Exception as exc:
            print(
                "[Sable persistence] "
                + json.dumps(
                    {
                        "request_id": payload.client_request_id,
                        "status": "failure",
                        "error_type": type(exc).__name__,
                    },
                    sort_keys=True,
                ),
                flush=True,
            )
            return FailureResponse(
                safety=response.safety,
                reason_code="persistence_failure",
                message="The generated plan could not be saved safely.",
            )
    elif isinstance(response, SafetyHoldResponse):
        await request.app.state.interaction_repository.record(
            session.profile.id,
            "sable_safety_hold_v1",
            _safety_session_payload(payload, response.safety, response.reason_code),
        )
    return response


@router.get("/sequences/current", response_model=TasksResponse | None)
async def sable_current_sequence(
    request: Request,
    session: Annotated[AuthenticatedSession, Depends(adult_onboarded_read_session)],
) -> TasksResponse | None:
    document = await request.app.state.interaction_repository.get_current_sable_sequence(
        session.profile.id
    )
    if document is None:
        return None
    return await _stored_sequence_response(document, request, session.profile.id)


@router.get("/sequences/{sequence_id}", response_model=TasksResponse)
async def sable_sequence_by_id(
    sequence_id: str,
    request: Request,
    session: Annotated[AuthenticatedSession, Depends(adult_onboarded_read_session)],
) -> TasksResponse:
    await request.app.state.interaction_repository.expire_untouched_sable_sequences(
        session.profile.id
    )
    document = await request.app.state.interaction_repository.get_sable_sequence(
        session.profile.id, sequence_id
    )
    if document is None:
        raise HTTPException(status_code=404, detail="Sequence not found")
    return await _stored_sequence_response(
        document, request, session.profile.id, touch_opened=True
    )


@router.post(
    "/sequences/{sequence_id}/actions/{action_id}/complete",
    response_model=TasksResponse,
)
async def sable_complete_action(
    sequence_id: str,
    action_id: str,
    request: Request,
    session: Annotated[AuthenticatedSession, Depends(adult_onboarded_session)],
) -> TasksResponse:
    current = await request.app.state.interaction_repository.get_sable_sequence(
        session.profile.id, sequence_id
    )
    if current is None:
        raise HTTPException(status_code=404, detail="Sequence not found")
    if current.get("status") not in {"generated", "active", "saved"}:
        raise HTTPException(status_code=409, detail="Sequence is no longer actionable")
    updated = await request.app.state.interaction_repository.update_sable_task_status(
        session.profile.id, sequence_id, action_id, "completed"
    )
    if updated is None:
        raise HTTPException(status_code=409, detail="Action cannot be completed")
    document = await request.app.state.interaction_repository.get_sable_sequence(
        session.profile.id, sequence_id
    )
    if document is None:
        raise HTTPException(status_code=404, detail="Sequence not found")
    return await _stored_sequence_response(document, request, session.profile.id)


@router.post(
    "/sequences/{sequence_id}/actions/{action_id}/uncomplete",
    response_model=TasksResponse,
)
async def sable_uncomplete_action(
    sequence_id: str,
    action_id: str,
    request: Request,
    session: Annotated[AuthenticatedSession, Depends(adult_onboarded_session)],
) -> TasksResponse:
    current = await request.app.state.interaction_repository.get_sable_sequence(
        session.profile.id, sequence_id
    )
    if current is None:
        raise HTTPException(status_code=404, detail="Sequence not found")
    if current.get("status") not in {"generated", "active", "saved"}:
        raise HTTPException(status_code=409, detail="Sequence is no longer actionable")
    updated = await request.app.state.interaction_repository.update_sable_task_status(
        session.profile.id, sequence_id, action_id, "pending"
    )
    if updated is None:
        raise HTTPException(status_code=409, detail="Action cannot be uncompleted")
    document = await request.app.state.interaction_repository.get_sable_sequence(
        session.profile.id, sequence_id
    )
    if document is None:
        raise HTTPException(status_code=404, detail="Sequence not found")
    return await _stored_sequence_response(document, request, session.profile.id)


@router.post(
    "/sequences/{sequence_id}/actions/{action_id}/reject",
    response_model=TasksResponse,
)
async def sable_reject_action(
    sequence_id: str,
    action_id: str,
    request: Request,
    session: Annotated[AuthenticatedSession, Depends(adult_onboarded_session)],
) -> TasksResponse:
    current = await request.app.state.interaction_repository.get_sable_sequence(
        session.profile.id, sequence_id
    )
    if current is None:
        raise HTTPException(status_code=404, detail="Sequence not found")
    if current.get("status") not in {"generated", "active", "saved"}:
        raise HTTPException(status_code=409, detail="Sequence is no longer actionable")
    updated = await request.app.state.interaction_repository.update_sable_task_status(
        session.profile.id, sequence_id, action_id, "rejected"
    )
    if updated is None:
        raise HTTPException(status_code=409, detail="Action cannot be rejected")
    document = await request.app.state.interaction_repository.get_sable_sequence(
        session.profile.id, sequence_id
    )
    if document is None:
        raise HTTPException(status_code=404, detail="Sequence not found")
    return await _stored_sequence_response(document, request, session.profile.id)


async def _change_sequence_status(
    status_value: str,
    sequence_id: str,
    request: Request,
    profile_id: str,
) -> TasksResponse:
    document = await request.app.state.interaction_repository.mark_sable_sequence_status(
        profile_id, sequence_id, status_value
    )
    if document is None:
        raise HTTPException(status_code=409, detail=f"Sequence cannot be marked {status_value}")
    return await _stored_sequence_response(document, request, profile_id)


@router.post("/sequences/{sequence_id}/save", response_model=TasksResponse)
async def sable_save_sequence(
    sequence_id: str,
    request: Request,
    session: Annotated[AuthenticatedSession, Depends(adult_onboarded_session)],
) -> TasksResponse:
    return await _change_sequence_status("saved", sequence_id, request, session.profile.id)


@router.post("/sequences/{sequence_id}/close", response_model=TasksResponse)
async def sable_close_sequence(
    sequence_id: str,
    request: Request,
    session: Annotated[AuthenticatedSession, Depends(adult_onboarded_session)],
) -> TasksResponse:
    return await _change_sequence_status("closed", sequence_id, request, session.profile.id)


@router.post("/sequences/{sequence_id}/supersede", response_model=TasksResponse)
async def sable_supersede_sequence(
    sequence_id: str,
    request: Request,
    session: Annotated[AuthenticatedSession, Depends(adult_onboarded_session)],
) -> TasksResponse:
    return await _change_sequence_status("superseded", sequence_id, request, session.profile.id)


@router.post(
    "/sequences/{sequence_id}/actions/{action_id}/writing",
    response_model=SableVaultWriteResponse,
)
async def sable_save_task_writing(
    sequence_id: str,
    action_id: str,
    payload: SableTaskWritingRequest,
    request: Request,
    session: Annotated[AuthenticatedSession, Depends(adult_onboarded_session)],
) -> SableVaultWriteResponse:
    result = await request.app.state.interaction_repository.save_sable_vault_entry(
        session.profile.id, sequence_id, action_id, payload.content
    )
    if result is None:
        raise HTTPException(status_code=404, detail="Sequence action not found")
    return SableVaultWriteResponse(
        vault_entry_id=str(result["vault_entry_id"]),
        saved_at=_iso(result["saved_at"]) or datetime.now(UTC).isoformat(),
    )


@router.get(
    "/preferences/effectiveness",
    response_model=list[PreferenceEffectivenessItem],
)
async def sable_preference_effectiveness(
    request: Request,
    session: Annotated[AuthenticatedSession, Depends(adult_onboarded_read_session)],
) -> list[PreferenceEffectivenessItem]:
    values = await request.app.state.interaction_repository.preference_effectiveness(
        session.profile.id
    )
    return [PreferenceEffectivenessItem.model_validate(value) for value in values]


@router.delete(
    "/sequences/{sequence_id}/actions/{action_id}/writing",
    status_code=204,
)
async def sable_delete_task_writing(
    sequence_id: str,
    action_id: str,
    request: Request,
    session: Annotated[AuthenticatedSession, Depends(adult_onboarded_session)],
) -> None:
    deleted = await request.app.state.interaction_repository.delete_sable_vault_entry(
        session.profile.id, sequence_id, action_id
    )
    if not deleted:
        raise HTTPException(status_code=404, detail="Vault entry not found")


@router.delete("/vault", status_code=204)
async def sable_delete_vault(
    request: Request,
    session: Annotated[AuthenticatedSession, Depends(adult_onboarded_session)],
) -> None:
    await request.app.state.interaction_repository.delete_sable_vault(
        session.profile.id
    )


@router.delete("/sequences/{sequence_id}", status_code=204)
async def sable_delete_sequence(
    sequence_id: str,
    request: Request,
    session: Annotated[AuthenticatedSession, Depends(adult_onboarded_session)],
) -> None:
    deleted = await request.app.state.interaction_repository.delete_sable_sequence(
        session.profile.id, sequence_id
    )
    if not deleted:
        raise HTTPException(status_code=404, detail="Sequence not found")


@router.delete("/data", status_code=204)
async def sable_delete_all_data(
    request: Request,
    session: Annotated[AuthenticatedSession, Depends(adult_onboarded_session)],
) -> None:
    await request.app.state.interaction_repository.delete_sable_data(session.profile.id)


@router.post("/regenerate-sequence", response_model=GenerateSequenceResponse)
async def sable_regenerate_sequence(
    payload: RegenerateSequenceRequest,
    request: Request,
    session: Annotated[AuthenticatedSession, Depends(adult_onboarded_session)],
) -> GenerateSequenceResponse:
    await request.app.state.rate_limiter.check(f"sable-regenerate:{session.profile.id}", limit=30)
    signed = request.app.state.sable_regeneration_signer.unsign(payload.regeneration_token)
    if (
        signed is None
        or signed.profile_id != session.profile.id
        or payload.rejected_action_id not in signed.action_ids
    ):
        raise HTTPException(status_code=400, detail="Invalid sequence regeneration context")
    existing_replacement = await request.app.state.interaction_repository.get_sable_replacement(
        session.profile.id, signed.sequence_id, payload.rejected_action_id
    )
    if existing_replacement is not None:
        return await _stored_sequence_response(
            existing_replacement, request, session.profile.id
        )
    original_tasks = await request.app.state.interaction_repository.list_sable_tasks(
        session.profile.id, signed.sequence_id
    )
    original_sequence = await request.app.state.interaction_repository.get_sable_sequence(
        session.profile.id, signed.sequence_id
    )
    if original_sequence is None:
        raise HTTPException(status_code=404, detail="Sequence not found")
    if original_sequence.get("status") not in {"generated", "active", "saved"}:
        raise HTTPException(status_code=409, detail="Sequence is no longer actionable")
    original_task = next(
        (item for item in original_tasks if item.get("action_id") == payload.rejected_action_id),
        None,
    )
    rejected = await request.app.state.interaction_repository.update_sable_task_status(
        session.profile.id,
        signed.sequence_id,
        payload.rejected_action_id,
        "rejected",
    )
    if rejected is None:
        raise HTTPException(status_code=409, detail="Action cannot be rejected")
    history = signed.context.history.model_copy(
        update={
            "disliked_action_ids": [
                *signed.context.history.disliked_action_ids,
                payload.rejected_action_id,
            ][-200:]
        }
    )
    context = signed.context.model_copy(update={"history": history})
    if request.app.state.settings.llm_mode == "openai":
        response = await generate_direct_sequence(
            context,
            request.app.state.llm_provider,
            tuple(signed.previous_tasks),
            request.app.state.settings.sable_log_generated_task_text,
        )
    elif request.app.state.settings.llm_mode == "mock":
        eligible, candidates = candidate_pool_from_context(context)
        if candidates:
            response = tasks_response(
                candidates[0],
                generation_source=(
                    "mock"
                    if request.app.state.settings.llm_mode == "mock"
                    else "offline"
                ),
                crisis_type_id=context.session.crisis_type_id,
                model_version=str(
                    getattr(request.app.state.llm_provider, "model", "not_configured")
                ),
                context=context,
            )
        else:
            response = catalog_failure_response(context, eligible, candidates)
    else:
        response = FailureResponse(reason_code="provider_failure")
    await request.app.state.interaction_repository.record(
        session.profile.id,
        "sable_task_feedback",
        {
            "sequence_id": signed.sequence_id,
            "rejected_action_id": payload.rejected_action_id,
            "reason": payload.reason,
        },
    )
    if isinstance(response, TasksResponse):
        try:
            response = await _persist_generated_sequence(
                response,
                request,
                session.profile.id,
                context,
                f"replacement:{signed.sequence_id}:{payload.rejected_action_id}",
                replacement_for_sequence_id=signed.sequence_id,
                replacement_for_action_id=payload.rejected_action_id,
                replacement_stage=(str(original_task.get("stage")) if original_task else None),
            )
            await request.app.state.interaction_repository.mark_sable_sequence_status(
                session.profile.id, signed.sequence_id, "superseded"
            )
        except Exception as exc:
            print(
                "[Sable persistence] "
                + json.dumps(
                    {
                        "request_id": f"replacement:{signed.sequence_id}",
                        "status": "failure",
                        "error_type": type(exc).__name__,
                    },
                    sort_keys=True,
                ),
                flush=True,
            )
            return FailureResponse(
                safety=response.safety,
                reason_code="persistence_failure",
                message="The replacement plan could not be saved safely.",
            )
    return response
