import json

from app.ai.context import ContextBuilder
from app.ai.generator import ResponseGenerator
from app.ai.labels import infer_labels
from app.ai.models import EnhancedInterventionDraft, GeneratedTask, TaskInputSchema
from app.ai.task_plan import build_task_plan
from app.ai.validation import validate_generated_response
from app.llm.base import ProviderError
from app.llm.planned_parsing import parse_planned_intervention_json
from app.models.profile import Profile
from app.protocols.taxonomy import Constraint, ImmediateObjective, SituationMode, TaskType, Urgency
from tests.conftest import FakeInteractionRepository, FakeSessionMetadataRepository


def test_label_engine_uses_controlled_taxonomy() -> None:
    labels = infer_labels(
        mode=SituationMode.WANT_TO_TEXT,
        text="I am about to text them right now because I feel lonely",
        time_bucket="late_night",
        constraints={Constraint.DIGITAL_ONLY},
        recent_modes=["want_to_text"],
        recent_protocol_ids=["stimulus_control"],
    )

    assert labels.objective == ImmediateObjective.PREVENT_CONTACT
    assert labels.urgency == Urgency.HIGH
    assert Constraint.DIGITAL_ONLY in labels.constraints
    assert "late_night" in [item.value for item in labels.triggers]
    assert "repeated_contact_urge" in [item.value for item in labels.history_patterns]


async def test_context_builder_uses_bounded_history() -> None:
    metadata = FakeSessionMetadataRepository()
    interactions = FakeInteractionRepository()
    profile = Profile.new("profile-id", "digest")
    for _index in range(12):
        await metadata.create(profile.id, "want_to_text", 1, 2)
        await interactions.record(
            profile.id,
            "intervention",
            {"protocol_ids": ["stimulus_control", "unsent_expression"]},
        )

    context = await ContextBuilder(metadata, interactions).build(
        profile=profile,
        mode=SituationMode.WANT_TO_TEXT,
        text="I miss them late at night",
        time_bucket="late_night",
        constraints={Constraint.DIGITAL_ONLY},
    )

    assert context.summary.bounded_history_count == 20
    assert len(context.summary.recent_modes) == 10
    assert len(context.summary.recent_protocol_ids) == 10
    assert context.summary.completed_task_count == 10
    assert context.summary.skipped_task_count == 20


async def test_reviewed_fallback_response_validates() -> None:
    profile = Profile.new("profile-id", "digest")
    context = await ContextBuilder(
        FakeSessionMetadataRepository(), FakeInteractionRepository()
    ).build(
        profile=profile,
        mode=SituationMode.WANT_TO_TEXT,
        text="I want to text them",
        time_bucket="evening",
    )
    response = ResponseGenerator().generate_reviewed_fallback(context)

    assert validate_generated_response(response).valid is True
    assert len(response.tasks) == 3
    assert {task.protocol_id for task in response.tasks}.issubset(set(response.protocol_ids))


async def test_task_plan_preserves_expected_wants_to_text_protocols() -> None:
    profile = Profile.new("profile-id", "digest")
    context = await ContextBuilder(
        FakeSessionMetadataRepository(), FakeInteractionRepository()
    ).build(
        profile=profile,
        mode=SituationMode.WANT_TO_TEXT,
        text="I want to tell her I still love her.",
        time_bucket="evening",
        constraints={Constraint.DIGITAL_ONLY},
    )
    plan = build_task_plan(context, "I want to tell her I still love her.")

    assert [item.protocol_id for item in plan.items] == [
        "unsent_expression",
        "needs_identification",
        "decision_delay",
    ]
    assert [item.task_type for item in plan.items] == [
        TaskType.UNSENT_MESSAGE,
        TaskType.SINGLE_SELECT,
        TaskType.RECONSIDER_TIME,
    ]


async def test_task_plan_handles_fact_assumption_example() -> None:
    profile = Profile.new("profile-id", "digest")
    context = await ContextBuilder(
        FakeSessionMetadataRepository(), FakeInteractionRepository()
    ).build(
        profile=profile,
        mode=SituationMode.SAW_SOMETHING,
        text="I saw him with another girl and I am losing control.",
        time_bucket="late_night",
    )
    plan = build_task_plan(context, "I saw him with another girl and I am losing control.")

    assert context.labels.objective == ImmediateObjective.SEPARATE_FACT_FROM_ASSUMPTION
    assert [item.task_type for item in plan.items] == [
        TaskType.ACTION,
        TaskType.LIST_BUILDER,
        TaskType.SINGLE_SELECT,
    ]


async def test_task_plan_does_not_reintroduce_driving_incompatible_protocols() -> None:
    profile = Profile.new("profile-id", "digest")
    context = await ContextBuilder(
        FakeSessionMetadataRepository(), FakeInteractionRepository()
    ).build(
        profile=profile,
        mode=SituationMode.WANT_TO_TEXT,
        text="I need to drive and I want to text them.",
        time_bucket="evening",
        constraints={Constraint.CURRENTLY_DRIVING},
    )
    plan = build_task_plan(context, "I need to drive and I want to text them.")

    assert "stimulus_control" not in [item.protocol_id for item in plan.items]


async def test_reviewed_fallback_validates_for_every_mode() -> None:
    for mode in SituationMode:
        profile = Profile.new(f"profile-{mode.value}", f"digest-{mode.value}")
        context = await ContextBuilder(
            FakeSessionMetadataRepository(), FakeInteractionRepository()
        ).build(
            profile=profile,
            mode=mode,
            text="I need a pause before doing anything.",
            time_bucket="evening",
        )
        response = ResponseGenerator().generate_reviewed_fallback(context)

        assert validate_generated_response(response).valid is True
        assert len(response.tasks) == 3


async def test_validator_rejects_disallowed_task_schema_and_human_requirement() -> None:
    profile = Profile.new("profile-id", "digest")
    context = await ContextBuilder(
        FakeSessionMetadataRepository(), FakeInteractionRepository()
    ).build(
        profile=profile,
        mode=SituationMode.WANT_TO_TEXT,
        text="I want to text them",
        time_bucket="evening",
        constraints={Constraint.DIGITAL_ONLY},
    )
    response = ResponseGenerator().generate_reviewed_fallback(context)
    response.tasks[0] = GeneratedTask(
        task_id="bad-task",
        protocol_id="social_support",
        type=TaskType.HUMAN_OR_DIGITAL_CHOICE,
        title="Message a friend",
        instruction="Message someone and ask someone to sit with you.",
        estimated_minutes=3,
        input_schema=TaskInputSchema(
            component="human_or_digital_choice",
            options=["Message a friend"],
        ),
    )
    response.protocol_ids = [task.protocol_id for task in response.tasks]

    result = validate_generated_response(response)

    assert result.valid is False
    assert "human_support_not_allowed" in result.reason_codes
    assert "digital_alternative_missing" in result.reason_codes


async def test_validator_rejects_generic_and_body_part_wording() -> None:
    profile = Profile.new("profile-id", "digest")
    context = await ContextBuilder(
        FakeSessionMetadataRepository(), FakeInteractionRepository()
    ).build(
        profile=profile,
        mode=SituationMode.WANT_TO_TEXT,
        text="I want to text them",
        time_bucket="evening",
    )
    response = ResponseGenerator().generate_reviewed_fallback(context)
    response.tasks[0] = response.tasks[0].model_copy(
        update={
            "title": "Take a deep breath",
            "instruction": "Put both feet on the floor and try to relax.",
        }
    )

    result = validate_generated_response(response)

    assert "generic_task" in result.reason_codes
    assert "body_part_wording" in result.reason_codes


async def test_generator_repairs_invalid_llm_without_replacing_plan() -> None:
    profile = Profile.new("profile-id", "digest")
    context = await ContextBuilder(
        FakeSessionMetadataRepository(), FakeInteractionRepository()
    ).build(
        profile=profile,
        mode=SituationMode.WANT_TO_TEXT,
        text="I want to tell her I still love her.",
        time_bucket="evening",
    )

    class RepairingProvider:
        async def generate_planned_intervention(self, payload):
            tasks = ResponseGenerator().generate_reviewed_fallback(context, payload.task_plan).tasks
            return EnhancedInterventionDraft(
                route="normal",
                recognition="Take a deep breath and everything will be okay.",
                objective=context.labels.objective,
                tasks=tasks,
                protocol_ids=[item.protocol_id for item in payload.task_plan.items],
            )

        async def repair_planned_intervention(self, payload, invalid_response, reason_codes):
            tasks = ResponseGenerator().generate_reviewed_fallback(context, payload.task_plan).tasks
            return EnhancedInterventionDraft(
                route="normal",
                recognition=(
                    "You want relief from saying it, but sending it creates a new situation."
                ),
                objective=context.labels.objective,
                tasks=tasks,
                protocol_ids=[item.protocol_id for item in payload.task_plan.items],
            )

    response, metadata = await ResponseGenerator().generate(
        RepairingProvider(),
        context,
        "I want to tell her I still love her.",
        {
            "mode": "want_to_text",
            "query": "I want to tell her I still love her.",
            "client_time": "2026-07-18T23:48:00-05:00",
            "optional_context": {},
        },
    )

    assert validate_generated_response(response).valid is True
    assert metadata["regeneration_count"] == 1
    assert metadata["fallback_used"] is False
    assert response.protocol_ids == [
        "unsent_expression",
        "needs_identification",
        "decision_delay",
    ]


async def test_generator_preserves_terminal_login_failure_reason() -> None:
    profile = Profile.new("profile-id", "digest")
    context = await ContextBuilder(
        FakeSessionMetadataRepository(), FakeInteractionRepository()
    ).build(
        profile=profile,
        mode=SituationMode.WANT_TO_TEXT,
        text="I want to text them.",
        time_bucket="evening",
    )

    class LoggedOutProvider:
        async def generate_planned_intervention(self, _payload):
            raise ProviderError("Not logged in · Please run /login")

    _response, metadata = await ResponseGenerator().generate(
        LoggedOutProvider(),
        context,
        "I want to text them.",
        {"mode": "want_to_text", "query": "I want to text them."},
    )

    assert metadata["validator_reason_codes"] == ["claude_not_logged_in"]


async def test_planned_parser_normalizes_provider_task_plan_shape() -> None:
    profile = Profile.new("profile-id", "digest")
    context = await ContextBuilder(
        FakeSessionMetadataRepository(), FakeInteractionRepository()
    ).build(
        profile=profile,
        mode=SituationMode.WANT_TO_TEXT,
        text="I want to text them but need a pause first.",
        time_bucket="evening",
    )
    plan = build_task_plan(context, "I want to text them but need a pause first.")
    generation_input = ResponseGenerator._generation_input(
        context,
        {"mode": "want_to_text", "query": "I want to text them but need a pause first."},
        plan,
    )
    raw_provider_output = """
    {
      "recognition": "You want to reach them and you also want a pause first.",
      "tasks": [
        {
          "protocol_id": "unsent_expression",
          "task_type": "unsent_message",
          "title": "Write it without sending",
          "instruction": "Write the message here. This stays here and is not sent.",
          "estimated_minutes": 3,
          "input_schema": {
            "component": "long_text",
            "placeholder": "Write the message exactly as you would have sent it…",
            "maximum_length": 3000,
            "autosave": true
          }
        },
        {
          "protocol_id": "needs_identification",
          "task_type": "single_select",
          "title": "Name what you expect back",
          "instruction": "Choose the response you are hoping for.",
          "estimated_minutes": 1,
          "input_schema": {
            "component": "single_select",
            "options": [{"id": "unknown", "label": "I do not know"}]
          }
        },
        {
          "protocol_id": "decision_delay",
          "task_type": "reconsider_time",
          "title": "Set when you will look again",
          "instruction": "Choose when to return to this message.",
          "estimated_minutes": 1,
          "input_schema": {
            "component": "single_select_with_custom_datetime",
            "options": [{"id": "tomorrow_morning", "label": "Tomorrow morning"}]
          }
        }
      ]
    }
    """

    draft = parse_planned_intervention_json(raw_provider_output, generation_input)

    assert draft.objective == context.labels.objective
    assert draft.protocol_ids == ["unsent_expression", "needs_identification", "decision_delay"]
    assert [(task.task_id, task.type) for task in draft.tasks] == [
        ("unsent_message", TaskType.UNSENT_MESSAGE),
        ("expected_outcome", TaskType.SINGLE_SELECT),
        ("reconsider_time", TaskType.RECONSIDER_TIME),
    ]
    assert validate_generated_response(draft, plan).valid is True


async def test_planned_parser_maps_single_activity_to_tracked_steps() -> None:
    profile = Profile.new("profile-id", "digest")
    context = await ContextBuilder(
        FakeSessionMetadataRepository(), FakeInteractionRepository()
    ).build(
        profile=profile,
        mode=SituationMode.WANT_TO_TEXT,
        text="I am in bed and want to send the message now.",
        time_bucket="late_night",
    )
    plan = build_task_plan(context, "I am in bed and want to send the message now.")
    generation_input = ResponseGenerator._generation_input(
        context,
        {
            "mode": "want_to_text",
            "query": "I am in bed and want to send the message now.",
            "optional_context": {"location": "home", "current_position": "bed"},
        },
        plan,
    )
    raw_provider_output = json.dumps(
        {
            "status": "ok",
            "route": "normal",
            "help_line": (
                "This hurts because sending the message feels like the quickest way to "
                "change the silence. You do not need to settle the relationship tonight. "
                "These next three small steps can hold the words safely while giving the "
                "strongest part of the urge time to ease."
            ),
            "task": {
                "activity_name": "Park The Message",
                "estimated_minutes": 3,
                "steps": [
                    (
                        "Open a private note and type the exact message without opening "
                        "their conversation."
                    ),
                    "Add one final line naming what you hope the message would change tonight.",
                    "Close the note and place the phone face down beside the bed for one minute.",
                ],
                "completion_condition": (
                    "The note is closed and the phone is face down beside the bed."
                ),
            },
            "peace_line": (
                "The note is closed and the phone is face down. Keep that boundary "
                "in place until morning."
            ),
        }
    )

    draft = parse_planned_intervention_json(raw_provider_output, generation_input)

    assert draft.activity == "Park The Message"
    assert draft.time_minutes == 3
    assert draft.completion_condition is not None
    assert draft.tasks[0].title == "Park The Message"
    assert draft.tasks[2].instruction.endswith("for one minute.")
    assert validate_generated_response(draft, plan).valid is True
