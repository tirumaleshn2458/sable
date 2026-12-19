"""Questionnaire v2 contract: resolved context in, connected slots out."""

from app.sable.direct_validation import render_direct_tasks, validate_resolved_context
from app.sable.models import (
    GeneratedTaskDraft,
    GeneratedTasksDraft,
    GenerateSequenceRequest,
    PlanSlot,
    RenderedTask,
    SafetyAssessment,
    Stage,
    WritingMetadata,
)
from app.sable.prompt_context import build_prompt_context
from app.sable.service import build_context

RESOLVED_CONTEXT = {
    "location": "home",
    "peopleAround": ["alone"],
    "nextResponsibility": "study",
    "hardConstraints": {
        "noCalls": True,
        "noMessages": True,
        "noSocialContact": False,
        "taskMustBePrivate": True,
        "noMovement": False,
        "travelSafeOnly": False,
    },
    "allowedMovement": ["sitting", "standing"],
    "preferredHobbies": ["music"],
    "preferredTaskStyles": ["self_care", "organizing"],
    "boredomAvoidance": ["passive_tasks"],
    "allowedTaskCapabilities": ["private_self_care", "familiar_music", "organizing"],
    "blockedTaskCapabilities": ["phone_call", "message"],
}


def request_payload(**updates: object) -> GenerateSequenceRequest:
    payload: dict[str, object] = {
        "crisisTypeId": "miss_them",
        "painText": "A memory came up and I feel distracted.",
        "locationId": "home",
        "socialSettingId": "alone",
        "privacy": "private",
        "transportState": "none",
        "resolvedContext": RESOLVED_CONTEXT,
        "confirmedAffordanceIds": [],
        "runtimeFactIds": [],
        "compiledProfile": {
            "version": 1,
            "authorizedMechanismIds": [],
            "blockedIds": [],
            "rankingPreferenceIds": [],
            "personalWritingAuthorizationIds": [],
            "personalWritingBlocked": False,
            "responsibilityWritingAllowed": True,
            "preferredWritingSurface": "either",
            "preferredDuration": {"minimumSeconds": 0, "maximumSeconds": 300},
        },
        "boundedHistory": {},
    }
    payload.update(updates)
    return GenerateSequenceRequest.model_validate(payload)


def draft(*instructions: str) -> GeneratedTasksDraft:
    stages = (Stage.RESET, Stage.SHIFT, Stage.FORWARD)
    return GeneratedTasksDraft(
        status="tasks",
        safety=SafetyAssessment(level="clear", reason=None),
        tasks=[
            GeneratedTaskDraft(
                stage=stage,
                instruction=instruction,
                done_when="The step is finished.",
                estimated_seconds=90,
                matched_preference_ids=[],
            )
            for stage, instruction in zip(stages, instructions, strict=True)
        ]
    )


def test_resolved_context_is_optional_and_backwards_compatible() -> None:
    legacy = request_payload(resolvedContext=None)
    assert legacy.resolved_context is None
    assert build_context(legacy).resolved_context is None


def test_resolved_context_reaches_the_model_as_ids_only() -> None:
    context = build_context(request_payload())
    model_input = build_prompt_context(context).as_model_input()
    resolved = model_input["RESOLVED CONTEXT"]

    assert resolved is not None
    assert resolved["location"] == "home"
    assert resolved["next_responsibility"] == "study"
    assert resolved["hard_constraints"]["task_must_be_private"] is True
    # No display labels and no emojis are carried into the payload.
    assert "Home" not in str(resolved)


def test_every_rendered_task_carries_its_slot() -> None:
    context = build_context(request_payload())
    tasks = render_direct_tasks(
        draft(
            "Drink some water slowly.",
            "Clear one small area of the desk.",
            "Open your study material and finish one section.",
        ),
        context,
    )
    assert [task.slot for task in tasks] == [
        PlanSlot.SETTLE_NOW,
        PlanSlot.REDIRECT_ATTENTION,
        PlanSlot.RETURN_TO_LIFE,
    ]
    assert tasks[0].matched_context_ids == ["location.home"]
    assert tasks[2].matched_context_ids == [
        "location.home",
        "next_responsibility.study",
    ]
    assert tasks[1].avoided_preference_ids == ["boredom.passive_tasks"]
    assert tasks[2].supports_next_responsibility is True
    assert tasks[0].supports_next_responsibility is False


def test_slot_defaults_from_stage_for_catalog_tasks() -> None:
    task = RenderedTask(
        action_id="reset_water",
        stage=Stage.RESET,
        instruction="Drink some water.",
        done_when="The water is finished.",
        task_family_id="basic_care_reminder",
        estimated_duration_seconds=60,
        writing=WritingMetadata(),
    )
    assert task.slot == PlanSlot.SETTLE_NOW


def test_hard_constraints_reject_calls_messages_and_visible_tasks() -> None:
    context = build_context(request_payload())
    reasons = validate_resolved_context(
        draft(
            "Call a friend and talk it through.",
            "Text your sister a quick hello.",
            "Read it aloud to the room.",
        ).tasks,
        context.resolved_context,
    )
    assert "call_blocked" in reasons
    assert "message_blocked" in reasons
    assert "privacy_violation" in reasons


def test_travel_rejects_typing_reading_and_closed_eyes() -> None:
    travel = dict(RESOLVED_CONTEXT)
    travel["location"] = "travel"
    travel["hardConstraints"] = {
        **RESOLVED_CONTEXT["hardConstraints"],
        "travelSafeOnly": True,
    }
    context = build_context(request_payload(resolvedContext=travel))
    for instruction in (
        "Type one sentence about how you feel.",
        "Read the note you saved earlier.",
        "Close your eyes and count to ten.",
    ):
        reasons = validate_resolved_context(
            draft(
                "Keep your eyes on the road.",
                instruction,
                "Continue the journey safely.",
            ).tasks,
            context.resolved_context,
        )
        assert "travel_unsafe" in reasons


def test_no_movement_rejects_movement_instructions() -> None:
    seated = dict(RESOLVED_CONTEXT)
    seated["hardConstraints"] = {
        **RESOLVED_CONTEXT["hardConstraints"],
        "noMovement": True,
    }
    context = build_context(request_payload(resolvedContext=seated))
    reasons = validate_resolved_context(
        draft(
            "Stand up and roll your shoulders.",
            "Clear one small area of the desk.",
            "Open your study material.",
        ).tasks,
        context.resolved_context,
    )
    assert "movement_violation" in reasons


def test_clean_plan_passes_every_hard_constraint() -> None:
    context = build_context(request_payload())
    reasons = validate_resolved_context(
        draft(
            "Drink some water slowly.",
            "Clear one small area of the desk.",
            "Open your study material and finish one section.",
        ).tasks,
        context.resolved_context,
    )
    assert reasons == ()
