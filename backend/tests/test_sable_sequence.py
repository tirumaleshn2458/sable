import json

import pytest
from fastapi.testclient import TestClient

from app.sable.action_catalog import approved_actions
from app.sable.context import extract_session_context
from app.sable.filtering import action_rejection_reasons
from app.sable.models import (
    GenerateSequenceRequest,
    MeaningfulOutcomeType,
    Responsibility,
    Stage,
)
from app.sable.quality import (
    INTERFACE_PATTERN,
    PLACEHOLDER_PATTERN,
    semantic_action_rejection_reasons,
    semantic_sequence_rejection_reasons,
)
from app.sable.responsibilities import (
    RESPONSIBILITY_ACTION_TEMPLATES,
    render_responsibility_actions,
)
from app.sable.sequences import connected
from app.sable.service import candidate_pool, generate_sequence


def request_payload(**updates: object) -> GenerateSequenceRequest:
    payload: dict[str, object] = {
        "crisisTypeId": "miss_them",
        "painText": "A memory came up and I feel distracted.",
        "locationId": "home",
        "socialSettingId": "alone",
        "privacy": "private",
        "transportState": "none",
        "nextResponsibility": {"id": "work", "label": "Weekly report"},
        "confirmedAffordanceIds": [],
        "runtimeFactIds": [],
        "compiledProfile": {
            "version": 1,
            "authorizedMechanismIds": [
                "movement_stretching",
                "music_familiar",
                "reading_short",
                "coding_problem_solving",
            ],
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


def direct_generated_tasks(*, disconnected_shift: bool = False) -> list[dict[str, object]]:
    return [
        {
            "stage": "reset",
            "instruction": "Unclench your jaw and lower your shoulders once.",
            "done_when": "Your jaw is unclenched and your shoulders are lowered.",
            "estimated_seconds": 20,
            "matched_preference_ids": [],
        },
        {
            "stage": "reset" if disconnected_shift else "shift",
            "instruction": "Move to a different spot nearby.",
            "done_when": "You are in a different nearby spot.",
            "estimated_seconds": 20,
            "matched_preference_ids": [],
        },
        {
            "stage": "forward",
            "instruction": "Open Weekly report and complete its next unfinished paragraph.",
            "done_when": "One paragraph in Weekly report is completed.",
            "estimated_seconds": 60,
            "matched_preference_ids": [],
        },
    ]


@pytest.mark.parametrize("location", ["home", "campus", "bus", "train"])
def test_location_does_not_invent_affordances(location: str) -> None:
    context = extract_session_context(request_payload(locationId=location))
    assert context.explicit_affordance_ids == []


def test_metaphor_does_not_become_a_physical_fact() -> None:
    context = extract_session_context(
        request_payload(painText="It felt like I was hit by a train of memories.")
    )
    assert context.trigger_channel == "unknown"
    assert "train" not in context.runtime_fact_ids
    assert context.explicit_affordance_ids == []


@pytest.mark.parametrize(
    ("pain_text", "action_id"),
    [
        ("Their new profile story upset me.", "shift_one_sentence_note"),
        ("Their message upset me.", "shift_one_sentence_note"),
        ("That familiar song upset me.", "shift_start_familiar_music"),
    ],
)
def test_trigger_conflicts_block_matching_actions(pain_text: str, action_id: str) -> None:
    payload = request_payload(painText=pain_text)
    context, _eligible, _candidates = candidate_pool(payload)
    action = next(item for item in approved_actions() if item.action_id == action_id)
    assert "trigger_conflict" in action_rejection_reasons(action, context)


def test_catalog_keeps_the_sable_phone_available() -> None:
    active_text = " ".join(
        f"{item.instruction} {item.done_when}" for item in approved_actions()
    ).casefold()
    assert "put the phone away" not in active_text
    assert "switch the phone off" not in active_text
    assert "return to sable" not in active_text


def test_every_approved_action_has_semantic_quality_metadata() -> None:
    responsibility_actions = render_responsibility_actions(
        Responsibility(id="study", label="Chemistry lab report")
    )
    for action in approved_actions(responsibility_actions):
        assert action.self_referential is False
        assert action.contains_placeholder is False
        assert isinstance(action.meaningful_outcome_type, MeaningfulOutcomeType)


@pytest.mark.parametrize(
    ("instruction", "done_when", "expected_reason"),
    [
        (
            "Rest both hands open while keeping this plan visible.",
            "Both hands are resting open.",
            "app_centered_instruction",
        ),
        (
            "Read the Reset, Shift, and Forward labels once while keeping this plan visible.",
            "All three stage labels have been read once.",
            "app_centered_instruction",
        ),
        (
            "Complete the first concrete part of the confirmed next responsibility.",
            "One concrete part of the next responsibility is complete.",
            "generic_placeholder",
        ),
        (
            "Rest both hands open.",
            "Both hands are resting open.",
            "meaningless_posture",
        ),
        (
            "Look at the first task card.",
            "The task card has been viewed.",
            "pure_observation",
        ),
        (
            "Wait for thirty seconds.",
            "Thirty seconds have passed.",
            "passive_counting_or_waiting",
        ),
    ],
)
def test_exact_bad_tasks_fail_semantic_validation(
    instruction: str,
    done_when: str,
    expected_reason: str,
) -> None:
    base = approved_actions()[0]
    bad = base.model_copy(update={"instruction": instruction, "done_when": done_when})
    reasons = semantic_action_rejection_reasons(bad)
    assert expected_reason in reasons


def test_device_setting_completion_is_a_useful_practical_result() -> None:
    base = next(
        action
        for action in approved_actions()
        if action.action_id == "shift_enable_brief_focus_mode"
    )
    generated = base.model_copy(
        update={
            "instruction": "Turn on Do Not Disturb for ten minutes to block new alerts.",
            "done_when": "Do Not Disturb is set for ten minutes.",
        }
    )
    assert semantic_action_rejection_reasons(generated) == ()


def test_catalog_and_rendered_actions_never_reference_sable_interface() -> None:
    rendered = render_responsibility_actions(
        Responsibility(id="study", label="Chemistry lab report")
    )
    for action in approved_actions(rendered):
        text = f"{action.instruction} {action.done_when}"
        assert INTERFACE_PATTERN.search(text) is None
        assert PLACEHOLDER_PATTERN.search(text) is None
        assert semantic_action_rejection_reasons(action) == ()


def test_responsibility_templates_define_bounded_structured_contracts() -> None:
    assert {item.allowed_responsibility_types[0] for item in RESPONSIBILITY_ACTION_TEMPLATES} == {
        "report_or_assignment",
        "studying",
        "work_document",
        "shift_or_job_duty",
        "shopping",
        "workout",
        "appointment_preparation",
        "travel_continuation",
        "household_task",
    }
    for template in RESPONSIBILITY_ACTION_TEMPLATES:
        assert template.required_structured_fields
        assert template.bounded_template_variables
        assert all(item.maximum_characters <= 80 for item in template.bounded_template_variables)
        assert template.done_when_template


@pytest.mark.parametrize(
    ("responsibility_type", "label", "actionable_part"),
    [
        ("report_or_assignment", "Chemistry lab report", None),
        ("studying", "Chemistry exam", "acid-base equilibrium"),
        ("work_document", "Quarterly proposal", None),
        ("shift_or_job_duty", "Night shift", "close the open inventory ticket"),
        ("shopping", "Grocery run", "oat milk"),
        ("workout", "Leg workout", "bodyweight squats"),
        ("appointment_preparation", "Dentist appointment", "insurance card"),
        ("travel_continuation", "Train trip home", "board the northbound train"),
        ("household_task", "Kitchen cleanup", "load the dishwasher"),
    ],
)
def test_each_responsibility_type_renders_label_bound_observable_actions(
    responsibility_type: str,
    label: str,
    actionable_part: str | None,
) -> None:
    actions = render_responsibility_actions(
        Responsibility.model_validate(
            {
                "id": responsibility_type,
                "label": label,
                "responsibilityType": responsibility_type,
                "actionablePart": actionable_part,
            }
        )
    )
    assert len(actions) >= 2
    for action in actions:
        assert label.casefold() in f"{action.instruction} {action.done_when}".casefold()
        assert action.observable_completion
        assert semantic_action_rejection_reasons(action) == ()


def test_candidate_sequence_is_exact_connected_and_distinct() -> None:
    context, _eligible, candidates = candidate_pool(request_payload())
    assert candidates
    candidate = candidates[0]
    assert len(candidate.actions) == 3
    assert connected(candidate.reset, candidate.shift)
    assert connected(candidate.shift, candidate.forward)
    assert len({item.mechanism_id for item in candidate.actions}) == 3
    assert len({item.task_family_id for item in candidate.actions}) == 3
    assert candidate.total_duration_seconds <= context.profile.preferred_duration.maximum_seconds
    assert semantic_sequence_rejection_reasons(candidate.actions) == ()
    assert candidate.reset.meaningful_outcome_type in {
        MeaningfulOutcomeType.PHYSICAL_COMFORT,
        MeaningfulOutcomeType.LOCATION_CHANGE,
        MeaningfulOutcomeType.PRACTICAL_RESULT,
    }
    assert candidate.shift.creates_state_ids
    assert (
        candidate.forward.meaningful_outcome_type == MeaningfulOutcomeType.RESPONSIBILITY_PROGRESS
    )


async def test_generation_returns_no_partial_sequence() -> None:
    response = await generate_sequence(request_payload(), object(), "mock")
    assert response.status == "tasks"
    assert len(response.tasks) == 3
    assert [item.stage for item in response.tasks] == [Stage.RESET, Stage.SHIFT, Stage.FORWARD]
    forward = response.tasks[-1]
    assert "weekly report" in forward.instruction.casefold()
    assert PLACEHOLDER_PATTERN.search(forward.instruction) is None


async def test_report_responsibility_renders_specific_label() -> None:
    response = await generate_sequence(
        request_payload(nextResponsibility={"id": "study", "label": "Chemistry lab report"}),
        object(),
        "mock",
    )
    assert response.status == "tasks"
    assert (
        response.tasks[-1].instruction
        == "Open your chemistry lab report and complete the next unfinished paragraph."
    )


async def test_responsibility_without_specific_part_never_returns_a_question() -> None:
    response = await generate_sequence(
        request_payload(nextResponsibility={"id": "study", "label": "Chemistry exam"}),
        object(),
        "mock",
    )
    assert response.status == "failure"


async def test_unknown_responsibility_never_returns_a_question() -> None:
    response = await generate_sequence(
        request_payload(nextResponsibility={"id": "other", "label": "File taxes"}),
        object(),
        "mock",
    )
    assert response.status == "failure"


async def test_structured_responsibility_part_reaches_forward_instruction() -> None:
    response = await generate_sequence(
        request_payload(
            nextResponsibility={
                "id": "study",
                "label": "Chemistry exam",
                "actionablePart": "acid-base equilibrium",
            }
        ),
        object(),
        "mock",
    )
    assert response.status == "tasks"
    instruction = response.tasks[-1].instruction.casefold()
    assert "chemistry exam" in instruction
    assert "acid-base equilibrium" in instruction
    assert PLACEHOLDER_PATTERN.search(instruction) is None


@pytest.mark.asyncio
async def test_no_optional_context_still_builds_a_complete_sequence() -> None:
    payload = request_payload(
        nextResponsibility=None,
        runtimeFactIds=[],
        compiledProfile={
            "version": 1,
            "authorizedMechanismIds": ["reading_short"],
            "blockedIds": [],
            "rankingPreferenceIds": [],
            "personalWritingAuthorizationIds": [],
            "personalWritingBlocked": False,
            "responsibilityWritingAllowed": True,
            "preferredWritingSurface": "none",
            "preferredDuration": {"minimumSeconds": 0, "maximumSeconds": 300},
        },
    )
    response = await generate_sequence(payload, object(), "mock")
    assert response.status == "tasks"
    assert len(response.tasks) == 3
    assert response.tasks[-1].action_id == "forward_set_memory_boundary"


@pytest.mark.parametrize(
    ("crisis_type", "pain_text", "expected_forward"),
    [
        (
            "want_to_contact",
            "I want to send them another message.",
            "forward_set_contact_pause_reminder",
        ),
        (
            "saw_something",
            "I saw a photo and keep wanting to check it again.",
            "forward_set_recheck_boundary",
        ),
        (
            "reminded",
            "A memory came up and pulled me away from today.",
            "forward_set_memory_boundary",
        ),
        (
            "feel_alone",
            "I feel alone right now.",
            "forward_set_connection_reminder",
        ),
    ],
)
def test_forward_candidate_is_bound_to_the_submitted_moment(
    crisis_type: str,
    pain_text: str,
    expected_forward: str,
) -> None:
    _context, eligible, candidates = candidate_pool(
        request_payload(
            crisisTypeId=crisis_type,
            painText=pain_text,
            nextResponsibility=None,
        )
    )
    assert candidates
    assert candidates[0].forward.action_id == expected_forward
    assert expected_forward in {action.action_id for action in eligible[Stage.FORWARD]}
    assert "forward_schedule_water_reminder" not in {
        action.action_id for action in eligible[Stage.FORWARD]
    }


def test_materially_different_moments_do_not_share_one_sequence() -> None:
    moments = (
        ("want_to_contact", "I want to send another message."),
        ("saw_something", "I saw their photo."),
        ("reminded", "A memory came up."),
        ("feel_alone", "I feel alone."),
    )
    sequences = {
        tuple(
            action.action_id
            for action in candidate_pool(
                request_payload(
                    crisisTypeId=crisis_type,
                    painText=pain_text,
                    nextResponsibility=None,
                )
            )[2][0].actions
        )
        for crisis_type, pain_text in moments
    }
    assert len(sequences) == len(moments)


async def test_under_minute_preference_builds_a_complete_sequence() -> None:
    payload = request_payload(
        nextResponsibility=None,
        compiledProfile={
            "version": 1,
            "authorizedMechanismIds": [],
            "blockedIds": [],
            "rankingPreferenceIds": [],
            "personalWritingAuthorizationIds": [],
            "personalWritingBlocked": False,
            "responsibilityWritingAllowed": True,
            "preferredWritingSurface": "none",
            "preferredDuration": {"minimumSeconds": 20, "maximumSeconds": 60},
        },
    )
    response = await generate_sequence(payload, object(), "mock")
    assert response.status == "tasks"
    assert len(response.tasks) == 3
    assert sum(item.estimated_duration_seconds for item in response.tasks) <= 60


async def test_under_minute_preference_binds_the_actual_responsibility() -> None:
    payload = request_payload(
        nextResponsibility={
            "id": "study",
            "label": "Chemistry lab report",
            "actionablePart": "results paragraph",
        },
        compiledProfile={
            "version": 1,
            "authorizedMechanismIds": [],
            "blockedIds": [],
            "rankingPreferenceIds": [],
            "personalWritingAuthorizationIds": [],
            "personalWritingBlocked": False,
            "responsibilityWritingAllowed": True,
            "preferredWritingSurface": "none",
            "preferredDuration": {"minimumSeconds": 20, "maximumSeconds": 60},
        },
    )
    response = await generate_sequence(payload, object(), "mock")
    assert response.status == "tasks"
    assert len(response.tasks) == 3
    assert sum(item.estimated_duration_seconds for item in response.tasks) <= 60
    assert "chemistry lab report" in response.tasks[-1].instruction.casefold()


async def test_recent_history_is_a_ranking_signal_not_a_generation_dead_end() -> None:
    payload = request_payload(nextResponsibility=None)
    initial = await generate_sequence(payload, object(), "mock")
    assert initial.status == "tasks"
    repeated = request_payload(
        nextResponsibility=None,
        boundedHistory={
            "recentActionIds": [item.action_id for item in initial.tasks],
            "recentMechanismIds": [
                item.mechanism_id for item in initial.tasks if item.mechanism_id
            ],
            "recentTaskFamilyIds": [item.task_family_id for item in initial.tasks],
            "recentSequenceSignatures": [initial.sequence_signature],
        },
    )
    response = await generate_sequence(repeated, object(), "mock")
    assert response.status == "tasks"
    assert len(response.tasks) == 3


async def test_mock_mode_uses_the_explicit_compatibility_catalog() -> None:
    response = await generate_sequence(request_payload(), object(), "mock")
    assert response.status == "tasks"
    assert len(response.tasks) == 3


async def test_openai_provider_failure_never_returns_a_default_sequence(
    capsys: pytest.CaptureFixture[str],
) -> None:
    class FailingProvider:
        async def generate_sable_sequence(
            self, _instructions: str, _content: str, _schema: dict[str, object]
        ) -> str:
            raise RuntimeError("provider unavailable")

    response = await generate_sequence(request_payload(), FailingProvider(), "openai")
    assert response.status == "failure"
    assert response.reason_code == "provider_failure"
    log = capsys.readouterr().out
    assert '"generation_source": "direct_openai"' in log
    assert '"provider_call_count": 1' in log
    assert '"catalog_fallback": false' in log


async def test_openai_generates_visible_tasks_without_receiving_the_catalog(
    capsys: pytest.CaptureFixture[str],
) -> None:
    class Provider:
        content: dict[str, object] | None = None

        async def generate_sable_sequence(
            self, _instructions: str, _content: str, _schema: dict[str, object]
        ) -> str:
            self.content = json.loads(_content)
            return json.dumps(
                {
                    "status": "tasks",
                    "safety": {"level": "clear", "reason": None},
                    "tasks": direct_generated_tasks(),
                    "question": None,
                    "message": None,
                }
            )

    provider = Provider()
    response = await generate_sequence(request_payload(), provider, "openai")
    assert response.status == "tasks"
    assert response.tasks[0].instruction == direct_generated_tasks()[0]["instruction"]
    assert response.tasks[0].action_id.startswith("ai_reset_")
    assert provider.content is not None
    assert "approved_actions" not in provider.content
    assert provider.content["WHAT HAPPENED"] == "A memory came up and I feel distracted."
    serialized = json.dumps(provider.content)
    for forbidden in (
        "authorized_mechanism_ids",
        "blocked_ids",
        "action_id",
        "mechanism_id",
        "task_family_id",
        "state_transition",
        "meaningful_outcome_type",
    ):
        assert forbidden not in serialized
    log = capsys.readouterr().out
    assert '"llm_mode": "openai"' in log
    assert '"generation_source": "direct_openai"' in log
    assert '"response_status": "tasks"' in log


async def test_openai_mode_rejects_wrong_stage_order() -> None:
    class Provider:
        async def generate_sable_sequence(
            self, _instructions: str, _content: str, _schema: dict[str, object]
        ) -> str:
            return json.dumps(
                {
                    "status": "tasks",
                    "safety": {"level": "clear", "reason": None},
                    "tasks": direct_generated_tasks(disconnected_shift=True),
                    "question": None,
                    "message": None,
                }
            )

    response = await generate_sequence(request_payload(), Provider(), "openai")
    assert response.status == "failure"
    assert response.reason_code == "wrong_stage_order"


async def test_sequence_source_log_includes_llm_mode(
    capsys: pytest.CaptureFixture[str],
) -> None:
    response = await generate_sequence(request_payload(), object(), "openai")
    assert response.status == "failure"
    log = capsys.readouterr().out
    assert '"llm_mode": "openai"' in log
    assert '"generation_source": "direct_openai"' in log
    assert '"provider_call_count": 0' in log
    assert '"response_status": "failure"' in log


def test_no_responsibility_never_requests_an_actionable_part() -> None:
    payload = request_payload(
        nextResponsibility=None,
        runtimeFactIds=[],
        compiledProfile={
            "version": 1,
            "authorizedMechanismIds": ["movement_stretching"],
            "blockedIds": ["extra_screens"],
            "rankingPreferenceIds": [],
            "personalWritingAuthorizationIds": [],
            "personalWritingBlocked": False,
            "responsibilityWritingAllowed": True,
            "preferredWritingSurface": "none",
            "preferredDuration": {"minimumSeconds": 0, "maximumSeconds": 300},
        },
    )
    context, eligible, candidates = candidate_pool(payload)
    from app.sable.service import catalog_failure_response

    response = catalog_failure_response(context, eligible, candidates)
    assert response.status == "failure"
    assert response.reason_code == "no_forward_action"


def _onboard(client: TestClient) -> dict[str, str]:
    client.post("/api/access", json={"code": "48271930"})
    csrf = client.cookies.get("sable_csrf")
    headers = {"X-CSRF-Token": csrf} if csrf else {}
    client.patch("/api/profile", json={"age_confirmed": True}, headers=headers)
    client.patch("/api/profile", json={"country_code": "US"}, headers=headers)
    return headers


def test_under_minute_plan_is_accepted_by_http_route(client: TestClient) -> None:
    headers = _onboard(client)
    body = request_payload(
        nextResponsibility={
            "id": "study",
            "label": "Chemistry lab report",
            "actionablePart": "results paragraph",
        },
        compiledProfile={
            "version": 1,
            "authorizedMechanismIds": [],
            "blockedIds": [],
            "rankingPreferenceIds": [],
            "personalWritingAuthorizationIds": [],
            "personalWritingBlocked": False,
            "responsibilityWritingAllowed": True,
            "preferredWritingSurface": "none",
            "preferredDuration": {"minimumSeconds": 20, "maximumSeconds": 60},
        },
    ).model_dump(mode="json", by_alias=True)
    response = client.post("/api/sable/generate-sequence", json=body, headers=headers)
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["status"] == "tasks"
    assert len(result["tasks"]) == 3
    assert "chemistry lab report" in result["tasks"][-1]["instruction"].casefold()


def test_not_for_me_rebuilds_a_complete_valid_sequence(client: TestClient) -> None:
    headers = _onboard(client)
    initial = client.post(
        "/api/sable/generate-sequence",
        json=request_payload().model_dump(mode="json", by_alias=True),
        headers=headers,
    )
    assert initial.status_code == 200
    first = initial.json()
    assert first["status"] == "tasks"
    rejected = first["tasks"][0]["actionId"]
    rebuilt = client.post(
        "/api/sable/regenerate-sequence",
        json={
            "regenerationToken": first["regenerationToken"],
            "rejectedActionId": rejected,
            "reason": "not_useful",
        },
        headers=headers,
    )
    assert rebuilt.status_code == 200
    second = rebuilt.json()
    assert second["status"] == "tasks"
    assert second["sequenceId"] != first["sequenceId"]
    assert len(second["tasks"]) == 3
    assert rejected not in {item["actionId"] for item in second["tasks"]}


def test_missing_responsibility_detail_never_returns_question_http(
    client: TestClient,
) -> None:
    headers = _onboard(client)
    original = request_payload(
        nextResponsibility={"id": "study", "label": "Chemistry exam"}
    ).model_dump(mode="json", by_alias=True)
    initial = client.post(
        "/api/sable/generate-sequence",
        json=original,
        headers=headers,
    )
    assert initial.status_code == 200
    assert initial.json()["status"] == "failure"
    assert "question" not in initial.json()
    assert "questionId" not in initial.json()

    retry = {
        **original,
        "nextResponsibility": {
            **original["nextResponsibility"],
            "actionablePart": "acid-base equilibrium",
        },
    }
    response = client.post(
        "/api/sable/generate-sequence",
        json=retry,
        headers=headers,
    )
    assert response.status_code == 200, response.text
    assert response.json()["status"] == "tasks"


def test_unknown_responsibility_never_returns_question_http(client: TestClient) -> None:
    headers = _onboard(client)
    original = request_payload(
        nextResponsibility={"id": "other", "label": "File taxes"}
    ).model_dump(mode="json", by_alias=True)
    initial = client.post(
        "/api/sable/generate-sequence",
        json=original,
        headers=headers,
    )
    assert initial.status_code == 200
    assert initial.json()["status"] == "failure"
    assert "question" not in initial.json()
    assert "questionId" not in initial.json()

    retry = {
        **original,
        "nextResponsibility": {
            **original["nextResponsibility"],
            "responsibilityType": "shift_or_job_duty",
            "actionablePart": "finish the open inventory ticket",
        },
    }
    response = client.post(
        "/api/sable/generate-sequence",
        json=retry,
        headers=headers,
    )
    assert response.status_code == 200, response.text
    assert response.json()["status"] == "tasks"


def test_required_free_text_rejects_null_at_http_route(client: TestClient) -> None:
    headers = _onboard(client)
    body = request_payload(
        painText="required before serialization",
        nextResponsibility={
            "type": "study",
            "description": "Chemistry chapter",
        },
    ).model_dump(mode="json", by_alias=True)
    body["painText"] = None
    response = client.post(
        "/api/sable/generate-sequence",
        json=body,
        headers=headers,
    )
    assert response.status_code == 422, response.text
