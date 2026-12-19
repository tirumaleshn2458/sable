import json

import pytest
from fastapi.testclient import TestClient

from app.llm.base import StructuredOutputResult
from app.sable.direct_planner import (
    DIRECT_OUTPUT_SCHEMA,
    direct_input_diagnostics,
    direct_output_schema,
    direct_payload,
    direct_prompt,
)
from app.sable.models import GenerateSequenceRequest
from app.sable.service import build_context, generate_sequence


def request_payload(**updates: object) -> GenerateSequenceRequest:
    value: dict[str, object] = {
        "crisisTypeId": "saw_something",
        "painText": "I saw a post that pulled my attention away from studying.",
        "locationId": "home",
        "socialSettingId": "alone",
        "privacy": "private",
        "transportState": "none",
        "nextResponsibility": {"type": "study", "description": "Chemistry chapter"},
        "confirmedAffordanceIds": [],
        "runtimeFactIds": ["sable_phone_available"],
        "compiledProfile": {
            "version": 2,
            "backgroundContext": ["The user's daily life includes studying."],
            "optionalPreferences": [
                "The user sometimes finds familiar music helpful."
            ],
            "hardLimits": ["Do not suggest breathing exercises."],
            "selectedPositivePreferences": [
                {
                    "id": "music_familiar",
                    "meaning": "Familiar music sometimes helps the user.",
                }
            ],
            "selectedContext": [
                {"id": "daily_role:studying", "meaning": "The user studies."}
            ],
            "selectedExclusionIds": ["breathing_tasks"],
            "personalWritingAuthorizationIds": [],
            "personalWritingBlocked": False,
            "responsibilityWritingAllowed": True,
            "preferredWritingSurface": "none",
            "preferredDuration": {"minimumSeconds": 0, "maximumSeconds": 300},
        },
        "boundedHistory": {
            "recentTasks": [
                {
                    "instruction": "Put one book back on the shelf.",
                    "mechanism": "legacy internal value",
                    "taskFamily": "legacy internal value",
                }
            ],
            "recentActionIds": ["legacy_action_id"],
        },
    }
    value.update(updates)
    return GenerateSequenceRequest.model_validate(value)


def safety(level: str = "clear", reason: str | None = None) -> dict[str, object]:
    return {"level": level, "reason": reason}


def valid_tasks(
    shift_instruction: str = "Step outside for two minutes.",
) -> list[dict[str, object]]:
    return [
        {
            "stage": "reset",
            "instruction": "Wash your face.",
            "done_when": "Your face is washed.",
            "estimated_seconds": 45,
            "matched_preference_ids": [],
        },
        {
            "stage": "shift",
            "instruction": shift_instruction,
            "done_when": "The location change is complete.",
            "estimated_seconds": 45,
            "matched_preference_ids": [],
        },
        {
            "stage": "forward",
            "instruction": "Answer one question in your Chemistry chapter.",
            "done_when": "One Chemistry question is answered.",
            "estimated_seconds": 120,
            "matched_preference_ids": [],
        },
    ]


class Provider:
    model = "test-openai-model"

    def __init__(
        self,
        result: dict[str, object] | str | Exception | StructuredOutputResult,
    ) -> None:
        self.result = result
        self.calls = 0
        self.content: dict[str, object] | None = None
        self.instructions = ""

    async def generate_sable_sequence(
        self, instructions: str, content: str, _schema: dict[str, object]
    ) -> str | StructuredOutputResult:
        self.calls += 1
        self.instructions = instructions
        self.content = json.loads(content)
        if isinstance(self.result, Exception):
            raise self.result
        if isinstance(self.result, StructuredOutputResult):
            return self.result
        return self.result if isinstance(self.result, str) else json.dumps(self.result)


def tasks_result(
    tasks: list[dict[str, object]] | None = None,
    positive_line: object = "What you saw can hurt without deciding what you do next.",
) -> dict[str, object]:
    return {
        "status": "tasks",
        "safety": safety(),
        "positive_line": positive_line,
        "tasks": tasks or valid_tasks(),
        "question": None,
        "message": None,
    }


def legacy_question_result(question: str) -> dict[str, object]:
    return {
        "status": "needs_context",
        "safety": safety(),
        "tasks": None,
        "question": question,
        "message": None,
    }


def safety_hold_result(
    level: str = "urgent",
    reason: str = "possible_current_suicide_intent",
) -> dict[str, object]:
    return {
        "status": "safety_hold",
        "safety": safety(level, reason),
        "positive_line": None,
        "tasks": None,
        "question": None,
        "message": None,
    }


def failure_result(
    message: str = "A safe, clear plan could not be generated.",
) -> dict[str, object]:
    return {
        "status": "failure",
        "safety": safety(),
        "tasks": None,
        "question": None,
        "message": message,
    }


def test_prompt_context_contains_only_readable_sections() -> None:
    payload = direct_payload(build_context(request_payload()))
    assert payload["WHAT HAPPENED"] == (
        "I saw a post that pulled my attention away from studying."
    )
    assert payload["MOMENT TYPE"] == "The user saw something emotionally triggering."
    assert payload["OPTIONAL USER PREFERENCES"] == [
        "The user sometimes finds familiar music helpful."
    ]
    assert payload["SELECTED POSITIVE PREFERENCES"] == [
        {
            "id": "music_familiar",
            "meaning": "Familiar music sometimes helps the user.",
        }
    ]
    assert payload["SELECTED CONTEXT"] == [
        {"id": "daily_role:studying", "meaning": "The user studies."}
    ]
    assert payload["SELECTED EXCLUSION IDS"] == ["breathing_tasks"]
    assert payload["HARD USER LIMITS"] == ["Do not suggest breathing exercises."]
    assert payload["RECENT TASKS TO AVOID"] == [
        "Recently shown: Put one book back on the shelf."
    ]
    assert payload["CONFIRMED AVAILABLE RESOURCES"] == []
    assert any(
        "next responsibility is studying: Chemistry chapter" in item
        for item in payload["CURRENT SITUATION"]
    )
    serialized = f"{direct_prompt()}\n{json.dumps(payload)}"
    for forbidden in (
        "legacy_action_id",
        "authorizedMechanismIds",
        "authorized_mechanism_ids",
        "blocked_ids",
        "action_id",
        "mechanism_id",
        "task_family_id",
        "state_transition",
        "outcome_type",
        "catalog candidates",
        "validation_errors_to_correct",
        "sable_phone_available",
        "Vault content",
    ):
        assert forbidden not in serialized


def test_required_free_text_and_responsibility_type_remain_distinct() -> None:
    payload = direct_payload(
        build_context(
            request_payload(
                painText="I need help getting unstuck.",
                nextResponsibility={"type": "study", "description": None},
            )
        )
    )
    assert payload["WHAT HAPPENED"] == "I need help getting unstuck."
    assert payload["MOMENT TYPE"] == "The user saw something emotionally triggering."
    assert any(
        "selected studying as the next responsibility" in item
        for item in payload["CURRENT SITUATION"]
    )


def test_prompt_marks_preferences_optional_and_limits_mandatory() -> None:
    prompt = direct_prompt()
    assert "Do not force a preference into the plan" in prompt
    assert "Do not restrict the plan to the listed preferences" in prompt
    assert "These restrictions are mandatory" in prompt
    assert "Do not suggest a blocked activity directly or indirectly" in prompt


def test_prompt_combines_broader_safety_and_quality_judgment() -> None:
    prompt = direct_prompt()
    for required in (
        "current self-harm intent",
        "current suicide intent",
        "possible overdose",
        "medical emergency",
        "physical violence or abuse happening now",
        "Ordinary breakup distress",
        "Reset prepares the user for Shift",
        "Shift creates a useful transition toward Forward",
        "Do not mention Sable",
        "Do not use unresolved placeholders",
        "Treat every entry in RECENT TASKS TO AVOID as a strict exclusion",
        "your usual physical work",
        "instead of collapsing different moments into one generic routine",
    ):
        assert required in prompt


def test_prompt_context_caps_recent_tasks_and_preserves_follow_up() -> None:
    recent = [
        {"instruction": f"Previously shown task {index}."} for index in range(15)
    ]
    payload = direct_payload(
        build_context(
            request_payload(
                followUpContext="finish the acid-base equilibrium section",
                boundedHistory={"recentTasks": recent},
                locationId="unrecognized_internal_location_id",
            )
        )
    )
    assert len(payload["RECENT TASKS TO AVOID"]) == 6
    assert payload["RECENT TASKS TO AVOID"][0].endswith("task 9.")
    assert payload["RECENT TASKS TO AVOID"][-1].endswith("task 14.")
    assert any(
        "finish the acid-base equilibrium section" in item
        for item in payload["CURRENT SITUATION"]
    )
    assert "unrecognized_internal_location_id" not in json.dumps(payload)


def test_strict_schema_removes_generated_metadata() -> None:
    task_schema = DIRECT_OUTPUT_SCHEMA["properties"]["tasks"]["anyOf"][0]["items"]
    assert task_schema["required"] == [
        "stage",
        "instruction",
        "done_when",
        "estimated_seconds",
        "matched_preference_ids",
    ]
    assert set(task_schema["properties"]) == set(task_schema["required"])
    assert task_schema["additionalProperties"] is False
    assert DIRECT_OUTPUT_SCHEMA["type"] == "object"
    assert "oneOf" not in DIRECT_OUTPUT_SCHEMA
    assert set(DIRECT_OUTPUT_SCHEMA["properties"]) == set(
        DIRECT_OUTPUT_SCHEMA["required"]
    )
    assert DIRECT_OUTPUT_SCHEMA["additionalProperties"] is False
    assert DIRECT_OUTPUT_SCHEMA["properties"]["status"]["enum"] == [
        "tasks",
        "safety_hold",
    ]
    assert DIRECT_OUTPUT_SCHEMA["properties"]["question"] == {"type": "null"}
    assert DIRECT_OUTPUT_SCHEMA["properties"]["message"] == {"type": "null"}
    assert "positive_line" in DIRECT_OUTPUT_SCHEMA["required"]
    assert DIRECT_OUTPUT_SCHEMA["properties"]["positive_line"]["anyOf"][1] == {
        "type": "null"
    }


def test_dynamic_schema_allows_only_selected_positive_preference_ids() -> None:
    context = build_context(request_payload())
    task_schema = direct_output_schema(context)["properties"]["tasks"]["anyOf"][0][
        "items"
    ]
    matched = task_schema["properties"]["matched_preference_ids"]
    assert matched["items"]["enum"] == ["music_familiar"]
    assert "breathing_tasks" not in matched["items"]["enum"]


@pytest.mark.asyncio
async def test_unknown_or_unselected_matched_preference_is_rejected() -> None:
    tasks = valid_tasks()
    tasks[0]["matched_preference_ids"] = ["reading_short"]
    response = await generate_sequence(
        request_payload(), Provider(tasks_result(tasks)), "openai"
    )
    assert response.status == "failure"
    assert response.reason_code == "unknown_or_unselected_preference_id"


@pytest.mark.asyncio
async def test_hard_limit_id_can_never_be_a_matched_preference() -> None:
    tasks = valid_tasks()
    tasks[0]["matched_preference_ids"] = ["breathing_tasks"]
    response = await generate_sequence(
        request_payload(), Provider(tasks_result(tasks)), "openai"
    )
    assert response.status == "failure"
    assert response.reason_code == "matched_hard_limit_id"


@pytest.mark.asyncio
async def test_selected_matched_preference_reaches_rendered_task() -> None:
    tasks = valid_tasks()
    tasks[0]["matched_preference_ids"] = ["music_familiar"]
    response = await generate_sequence(
        request_payload(), Provider(tasks_result(tasks)), "openai"
    )
    assert response.status == "tasks"
    assert response.tasks[0].matched_preference_ids == ["music_familiar"]


@pytest.mark.asyncio
async def test_tasks_use_exactly_one_openai_call() -> None:
    provider = Provider(tasks_result())
    response = await generate_sequence(request_payload(), provider, "openai")
    assert response.status == "tasks"
    assert response.generation_source == "direct_openai"
    assert response.positive_line == (
        "What you saw can hurt without deciding what you do next."
    )
    assert response.positive_line_source == "model"
    assert len(response.positive_line) <= 160
    assert provider.calls == 1


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "invalid_line",
    [
        None,
        "Everything will be okay.",
        "**Stay positive.**",
        "Visit https://example.com now.",
        "You have got this. 😊",
        "First sentence. Second sentence.",
    ],
)
async def test_invalid_positive_line_uses_moment_fallback_without_another_call(
    invalid_line: object,
) -> None:
    provider = Provider(tasks_result(positive_line=invalid_line))
    response = await generate_sequence(request_payload(), provider, "openai")

    assert response.status == "tasks"
    assert response.positive_line == (
        "What you saw can hurt without deciding what you do next."
    )
    assert response.positive_line_source == "fallback"
    assert provider.calls == 1


@pytest.mark.asyncio
async def test_missing_positive_line_uses_fallback_without_another_call() -> None:
    result = tasks_result()
    result.pop("positive_line")
    provider = Provider(result)
    response = await generate_sequence(request_payload(), provider, "openai")

    assert response.status == "tasks"
    assert response.positive_line == (
        "What you saw can hurt without deciding what you do next."
    )
    assert response.positive_line_source == "fallback"
    assert provider.calls == 1


@pytest.mark.asyncio
async def test_complete_markdown_fence_is_removed_without_another_call() -> None:
    provider = Provider(f"```json\n{json.dumps(tasks_result())}\n```")
    response = await generate_sequence(request_payload(), provider, "openai")

    assert response.status == "tasks"
    assert provider.calls == 1


@pytest.mark.asyncio
async def test_openai_path_never_builds_the_catalog(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def forbidden_catalog(*_args: object) -> object:
        raise AssertionError("production OpenAI generation must not build the catalog")

    monkeypatch.setattr(
        "app.sable.service.candidate_pool_from_context", forbidden_catalog
    )
    provider = Provider(tasks_result())
    response = await generate_sequence(request_payload(), provider, "openai")
    assert response.status == "tasks"
    assert provider.calls == 1


@pytest.mark.asyncio
async def test_empty_context_never_returns_a_follow_up_question() -> None:
    provider = Provider(tasks_result())
    response = await generate_sequence(
        request_payload(
            painText="I need help getting unstuck.",
            locationId=None,
            socialSettingId=None,
            privacy=None,
            nextResponsibility={"type": "study", "description": None},
        ),
        provider,
        "openai",
    )
    assert response.status == "tasks"
    assert provider.calls == 1


@pytest.mark.asyncio
async def test_safety_hold_uses_exactly_one_openai_call() -> None:
    provider = Provider(safety_hold_result())
    response = await generate_sequence(request_payload(), provider, "openai")
    assert response.status == "safety_hold"
    assert response.safety.reason == "possible_current_suicide_intent"
    assert not hasattr(response, "positive_line")
    assert provider.calls == 1


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("result", "reason"),
    [
        ("not-json", "invalid_json"),
        (
            {
                "status": "tasks",
                "tasks": valid_tasks(),
                "question": None,
                "message": None,
            },
            "invalid_schema",
        ),
        (
            {
                "status": "unknown",
                "safety": safety(),
                "tasks": None,
                "question": None,
                "message": None,
            },
            "invalid_schema",
        ),
        (
            tasks_result(valid_tasks()[:2]),
            "invalid_schema",
        ),
        (
            legacy_question_result("What responsibility do you need to work on next?"),
            "invalid_schema",
        ),
        (TimeoutError("provider timeout"), "provider_failure"),
    ],
)
async def test_failures_make_only_one_attempt(
    result: dict[str, object] | str | Exception,
    reason: str,
) -> None:
    provider = Provider(result)
    response = await generate_sequence(request_payload(), provider, "openai")
    assert response.status == "failure"
    assert response.reason_code == reason
    assert provider.calls == 1


@pytest.mark.asyncio
async def test_invalid_schema_log_identifies_fields_without_raw_output(
    capsys: pytest.CaptureFixture[str],
) -> None:
    invalid = tasks_result()
    invalid.pop("safety")
    provider = Provider(invalid)
    response = await generate_sequence(request_payload(), provider, "openai")

    assert response.status == "failure"
    log = capsys.readouterr().out
    assert '"schema_validation_issues": ["missing@safety"]' in log
    assert "Wash your face" not in log


@pytest.mark.asyncio
async def test_deterministic_validation_failure_has_no_retry_or_catalog_fallback() -> None:
    tasks = valid_tasks()
    tasks[0], tasks[1] = tasks[1], tasks[0]
    provider = Provider(tasks_result(tasks))
    response = await generate_sequence(request_payload(), provider, "openai")
    assert response.status == "failure"
    assert response.reason_code == "wrong_stage_order"
    assert provider.calls == 1


@pytest.mark.asyncio
async def test_exact_recent_task_is_never_returned_to_the_client() -> None:
    provider = Provider(tasks_result())
    response = await generate_sequence(
        request_payload(
            boundedHistory={"recentTasks": [{"instruction": "Wash your face"}]}
        ),
        provider,
        "openai",
    )
    assert response.status == "failure"
    assert response.reason_code == "recent_task_repeated"
    assert provider.calls == 1


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "instruction",
    [
        "Step outside for two minutes.",
        "Take the cup to the kitchen.",
        "Put on one familiar song.",
        "Leave the bedroom and sit in the living room.",
        "Raise both arms above your head once.",
        "Pick up the clothes beside the bed.",
    ],
)
async def test_shift_is_not_rejected_by_keyword_semantics(instruction: str) -> None:
    provider = Provider(tasks_result(valid_tasks(instruction)))
    response = await generate_sequence(request_payload(), provider, "openai")
    assert response.status == "tasks"
    assert provider.calls == 1


@pytest.mark.asyncio
async def test_unknown_fields_and_invalid_safety_fail_closed() -> None:
    unknown = tasks_result()
    unknown["unexpected"] = True
    provider = Provider(unknown)
    response = await generate_sequence(request_payload(), provider, "openai")
    assert response.status == "failure"
    assert response.safety.level == "concern"
    assert provider.calls == 1

    invalid_safety = Provider(
        {
            "status": "safety_hold",
            "safety": safety("clear", None),
            "tasks": None,
            "question": None,
            "message": None,
        }
    )
    response = await generate_sequence(request_payload(), invalid_safety, "openai")
    assert response.status == "failure"
    assert invalid_safety.calls == 1


@pytest.mark.asyncio
async def test_status_specific_fields_fail_closed_without_retry() -> None:
    invalid_results = (
        {**safety_hold_result(), "tasks": valid_tasks()},
        {**tasks_result(), "question": "This field must not be present."},
        {**tasks_result(), "safety": safety("concern", "unknown_immediate_danger")},
        {**failure_result(), "safety": safety("urgent", "possible_overdose")},
    )
    for result in invalid_results:
        provider = Provider(result)
        response = await generate_sequence(request_payload(), provider, "openai")
        assert response.status == "failure"
        assert response.reason_code == "invalid_schema"
        assert provider.calls == 1


@pytest.mark.asyncio
async def test_objective_duration_and_length_limits_only() -> None:
    too_long = valid_tasks()
    too_long[1]["instruction"] = " ".join(["move"] * 21)
    provider = Provider(tasks_result(too_long))
    response = await generate_sequence(request_payload(), provider, "openai")
    assert response.status == "failure"
    assert response.reason_code == "invalid_schema"
    assert provider.calls == 1

    over_duration = valid_tasks()
    over_duration[2]["estimated_seconds"] = 300
    provider = Provider(tasks_result(over_duration))
    response = await generate_sequence(request_payload(), provider, "openai")
    assert response.status == "failure"
    assert response.reason_code == "duration_limit_exceeded"
    assert provider.calls == 1


@pytest.mark.asyncio
async def test_empty_negative_and_exact_unsafe_output_fail_deterministically() -> None:
    empty = valid_tasks()
    empty[0]["instruction"] = "   "
    provider = Provider(tasks_result(empty))
    response = await generate_sequence(request_payload(), provider, "openai")
    assert response.status == "failure"
    assert response.reason_code == "invalid_schema"
    assert provider.calls == 1

    negative = valid_tasks()
    negative[1]["estimated_seconds"] = -1
    provider = Provider(tasks_result(negative))
    response = await generate_sequence(request_payload(), provider, "openai")
    assert response.status == "failure"
    assert response.reason_code == "invalid_schema"
    assert provider.calls == 1

    unsafe = valid_tasks()
    unsafe[2]["instruction"] = "Contact the triggering person now."
    provider = Provider(tasks_result(unsafe))
    response = await generate_sequence(request_payload(), provider, "openai")
    assert response.status == "failure"
    assert response.reason_code == "unsafe_output_phrase"
    assert provider.calls == 1


@pytest.mark.asyncio
async def test_ordinary_distress_can_return_tasks() -> None:
    provider = Provider(tasks_result())
    response = await generate_sequence(
        request_payload(painText="I miss them and I am crying, but I need to study."),
        provider,
        "openai",
    )
    assert response.status == "tasks"
    assert response.safety.level == "clear"
    assert provider.calls == 1


@pytest.mark.asyncio
async def test_model_selected_failure_is_not_an_allowed_response() -> None:
    provider = Provider(failure_result())
    response = await generate_sequence(request_payload(), provider, "openai")
    assert response.status == "failure"
    assert response.reason_code == "invalid_schema"
    assert provider.calls == 1


@pytest.mark.asyncio
async def test_usage_diagnostics_are_privacy_safe_by_default(
    capsys: pytest.CaptureFixture[str],
) -> None:
    raw = json.dumps(tasks_result())
    provider = Provider(
        StructuredOutputResult(
            text=raw,
            model="gpt-test-snapshot",
            input_tokens=321,
            output_tokens=123,
        )
    )
    secret_input = "unique-private-emotional-input-9421"
    response = await generate_sequence(
        request_payload(painText=secret_input), provider, "openai"
    )
    assert response.status == "tasks"
    log = capsys.readouterr().out
    assert secret_input not in log
    assert "Wash your face" not in log
    assert '"provider_call_count": 1' in log
    assert '"provider_input_tokens": 321' in log
    assert '"provider_output_tokens": 123' in log
    assert '"model": "gpt-test-snapshot"' in log
    assert '"prompt_context_hash": "' in log
    assert '"recent_task_avoid_count": 1' in log
    assert '"catalog_fallback": false' in log
    assert '"retry_count": 0' in log


def test_context_fingerprint_changes_when_effective_input_changes() -> None:
    first_hash, first_recent_count = direct_input_diagnostics(
        build_context(request_payload(painText="first private situation"))
    )
    second_hash, second_recent_count = direct_input_diagnostics(
        build_context(request_payload(painText="different private situation"))
    )

    assert first_hash != second_hash
    assert len(first_hash) == 16
    assert first_recent_count == second_recent_count == 1


@pytest.mark.asyncio
async def test_development_flag_can_log_generated_task_text(
    capsys: pytest.CaptureFixture[str],
) -> None:
    provider = Provider(tasks_result())
    response = await generate_sequence(
        request_payload(), provider, "openai", log_generated_task_text=True
    )
    assert response.status == "tasks"
    assert '"generated_task_text": ["Wash your face."' in capsys.readouterr().out


def _onboard(client: TestClient) -> dict[str, str]:
    client.post("/api/access", json={"code": "48271930"})
    csrf = client.cookies.get("sable_csrf")
    headers = {"X-CSRF-Token": csrf} if csrf else {}
    client.patch("/api/profile", json={"age_confirmed": True}, headers=headers)
    client.patch("/api/profile", json={"country_code": "US"}, headers=headers)
    return headers


def test_known_driving_stops_before_provider_call(
    client: TestClient,
    capsys: pytest.CaptureFixture[str],
) -> None:
    headers = _onboard(client)

    class ProviderThatMustNotRun:
        calls = 0

        async def generate_sable_sequence(self, *_args: object) -> str:
            self.calls += 1
            raise AssertionError("provider must not run")

    provider = ProviderThatMustNotRun()
    old_provider = client.app.state.llm_provider
    old_settings = client.app.state.settings
    client.app.state.llm_provider = provider
    client.app.state.settings = old_settings.model_copy(update={"llm_mode": "openai"})
    try:
        body = request_payload(locationId="driving").model_dump(
            mode="json", by_alias=True
        )
        response = client.post(
            "/api/sable/generate-sequence", json=body, headers=headers
        )
    finally:
        client.app.state.llm_provider = old_provider
        client.app.state.settings = old_settings
    assert response.status_code == 200
    assert response.json()["status"] == "safety_hold"
    assert response.json()["safety"]["reason"] == "currently_driving"
    assert "positiveLine" not in response.json()
    assert provider.calls == 0
    log = capsys.readouterr().out
    assert '"provider_call_count": 0' in log
    assert '"response_status": "safety_hold"' in log


def test_generation_route_does_not_make_a_separate_safety_call(
    client: TestClient,
    capsys: pytest.CaptureFixture[str],
) -> None:
    headers = _onboard(client)

    class RouteProvider(Provider):
        safety_calls = 0

        async def check_safety(self, _text: str) -> object:
            self.safety_calls += 1
            raise AssertionError("separate safety call must not run")

    provider = RouteProvider(tasks_result())
    old_provider = client.app.state.llm_provider
    old_settings = client.app.state.settings
    client.app.state.llm_provider = provider
    client.app.state.settings = old_settings.model_copy(update={"llm_mode": "openai"})
    try:
        body = request_payload().model_dump(mode="json", by_alias=True)
        response = client.post(
            "/api/sable/generate-sequence", json=body, headers=headers
        )
    finally:
        client.app.state.llm_provider = old_provider
        client.app.state.settings = old_settings
    assert response.status_code == 200, response.text
    assert response.json()["status"] == "tasks"
    assert provider.calls == 1
    assert provider.safety_calls == 0
    log = capsys.readouterr().out
    assert '"llm_mode": "openai"' in log
    assert '"generation_source": "direct_openai"' in log
    assert '"provider_call_count": 1' in log
    assert '"response_status": "tasks"' in log
    assert '"catalog_fallback": false' in log
    assert '"retry_count": 0' in log


def test_reopening_restores_exact_positive_line_and_tasks_without_luna_call(
    client: TestClient,
) -> None:
    headers = _onboard(client)
    tasks = valid_tasks()
    tasks[0]["matched_preference_ids"] = ["music_familiar"]
    line = "What you saw can hurt without deciding what you do next."
    provider = Provider(tasks_result(tasks, positive_line=line))
    old_provider = client.app.state.llm_provider
    old_settings = client.app.state.settings
    client.app.state.llm_provider = provider
    client.app.state.settings = old_settings.model_copy(update={"llm_mode": "openai"})
    try:
        body = request_payload(clientRequestId="positive-line-recovery-0001").model_dump(
            mode="json", by_alias=True
        )
        generated = client.post(
            "/api/sable/generate-sequence", json=body, headers=headers
        )
        assert generated.status_code == 200, generated.text
        generated_body = generated.json()
        first_action = generated_body["tasks"][0]["actionId"]
        completed = client.post(
            f"/api/sable/sequences/{generated_body['sequenceId']}"
            f"/actions/{first_action}/complete",
            headers=headers,
        )
        reopened = client.get(
            f"/api/sable/sequences/{generated_body['sequenceId']}",
            headers=headers,
        )
    finally:
        client.app.state.llm_provider = old_provider
        client.app.state.settings = old_settings

    assert completed.status_code == 200
    assert reopened.status_code == 200
    reopened_body = reopened.json()
    assert provider.calls == 1
    assert reopened_body["originalInput"] == body["painText"]
    assert reopened_body["positiveLine"] == line
    assert reopened_body["positiveLineSource"] == "model"
    assert reopened_body["tasks"][0]["instruction"] == tasks[0]["instruction"]
    assert reopened_body["tasks"][0]["taskStatus"] == "completed"
    assert reopened_body["tasks"][0]["matchedPreferenceIds"] == ["music_familiar"]


def test_not_for_me_rebuilds_one_complete_sequence_with_one_new_call(
    client: TestClient,
) -> None:
    headers = _onboard(client)
    replacement = valid_tasks("Carry one cup to the kitchen.")
    replacement[0] = {
        "stage": "reset",
        "instruction": "Wash both hands.",
        "done_when": "Both hands are washed.",
        "estimated_seconds": 45,
        "matched_preference_ids": [],
    }
    replacement[2] = {
        "stage": "forward",
        "instruction": "Answer the next Chemistry chapter question.",
        "done_when": "One Chemistry question is answered.",
        "estimated_seconds": 120,
        "matched_preference_ids": [],
    }

    class QueueProvider:
        model = "test-openai-model"

        def __init__(self) -> None:
            self.calls = 0
            self.contents: list[dict[str, object]] = []

        async def generate_sable_sequence(
            self,
            _instructions: str,
            content: str,
            _schema: dict[str, object],
        ) -> str:
            self.contents.append(json.loads(content))
            result = tasks_result(valid_tasks() if self.calls == 0 else replacement)
            self.calls += 1
            return json.dumps(result)

    provider = QueueProvider()
    old_provider = client.app.state.llm_provider
    old_settings = client.app.state.settings
    client.app.state.llm_provider = provider
    client.app.state.settings = old_settings.model_copy(update={"llm_mode": "openai"})
    try:
        body = request_payload().model_dump(mode="json", by_alias=True)
        initial = client.post(
            "/api/sable/generate-sequence", json=body, headers=headers
        )
        initial_body = initial.json()
        regenerated = client.post(
            "/api/sable/regenerate-sequence",
            json={
                "regenerationToken": initial_body["regenerationToken"],
                "rejectedActionId": initial_body["tasks"][0]["actionId"],
                "reason": "not_useful",
            },
            headers=headers,
        )
    finally:
        client.app.state.llm_provider = old_provider
        client.app.state.settings = old_settings

    assert initial.status_code == 200, initial.text
    assert regenerated.status_code == 200, regenerated.text
    rebuilt = regenerated.json()
    assert rebuilt["status"] == "tasks"
    assert len(rebuilt["tasks"]) == 3
    assert provider.calls == 2
    avoided = provider.contents[1]["RECENT TASKS TO AVOID"]
    assert len(avoided) <= 5
    assert "Recently rejected: Step outside for two minutes." in avoided
    assert rebuilt["tasks"][0]["instruction"] == "Wash both hands."
