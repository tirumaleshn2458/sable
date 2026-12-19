from fastapi.testclient import TestClient

from app.llm.fallback import FIXED_INTERVENTION
from app.schemas.intervention import SafetyResult
from tests.conftest import FakeRepositories
from tests.test_safety_api import onboard


def test_intervention_uses_metadata_only_context(client: TestClient) -> None:
    headers = onboard(client)
    response = client.post(
        "/api/interventions/generate",
        json={"mode": "want_to_text", "time_bucket": "late_night", "weekly_opens": "low"},
        headers=headers,
    )
    assert response.status_code == 200
    assert response.json() == FIXED_INTERVENTION.model_dump()
    assert len(response.json()["tasks"]) == 3
    assert [task["slot"] for task in response.json()["tasks"]] == [
        "interrupt",
        "process",
        "act",
    ]


def test_intervention_rejects_raw_text_and_falls_back_on_failure(client: TestClient) -> None:
    headers = onboard(client)
    rejected = client.post(
        "/api/interventions/generate",
        json={"mode": "want_to_text", "time_bucket": "evening", "text": "private"},
        headers=headers,
    )
    assert rejected.status_code == 422

    class BrokenProvider:
        async def generate_intervention(self, _context: object) -> object:
            raise RuntimeError("unavailable")

    client.app.state.llm_provider = BrokenProvider()
    fallback = client.post(
        "/api/interventions/generate",
        json={"mode": "want_to_text", "time_bucket": "evening"},
        headers=headers,
    )
    assert fallback.json() == FIXED_INTERVENTION.model_dump()


def test_prototype_request_uses_selection_query_timestamp_and_optional_context(
    client: TestClient,
    fake_repositories: FakeRepositories,
) -> None:
    headers = onboard(client)
    response = client.post(
        "/api/interventions/prototype/generate",
        json={
            "selection": {
                "mode": "want_to_text",
                "optional_context": {
                        "location": "home",
                        "current_position": "bed",
                        "social_context": "alone",
                        "next_responsibility": "sleep before work tomorrow",
                },
            },
            "query": "I saw a photo and want to text them, but I need to sleep.",
            "client_timestamp": "2026-07-18T23:48:00-05:00",
        },
        headers=headers,
    )

    assert response.status_code == 200
    body = response.json()
    assert body["activity"] == "Create a private pause"
    assert body["completion_condition"]

    document = fake_repositories[3].documents[-1]
    payload = document["payload"]
    assert isinstance(payload, dict)
    request_context = payload["request_context"]
    assert isinstance(request_context, dict)
    assert request_context["selection"]["optional_context"]["current_position"] == "bed"
    assert request_context["derived_time_bucket"] == "late_night"
    assert "needs_sleep" in request_context["derived_constraints"]
    assert "limited_time" in request_context["derived_constraints"]
    generation = request_context["generation"]
    assert isinstance(generation, dict)
    assert generation["selected_protocols"] == [
        "unsent_expression",
        "needs_identification",
        "decision_delay",
    ]
    assert generation["fallback_used"] is False
    assert generation["regeneration_count"] == 0
    assert "task_plan" in generation
    assert "query" not in request_context
    assert "text" not in request_context


def test_prototype_request_requires_timezone_client_timestamp(client: TestClient) -> None:
    headers = onboard(client)
    response = client.post(
        "/api/interventions/prototype/generate",
        json={
            "selection": {"mode": "want_to_text"},
            "query": "I need a pause before doing anything.",
            "client_timestamp": "2026-07-18T23:48:00",
        },
        headers=headers,
    )

    assert response.status_code == 422


def test_start_intervention_returns_ready_response_without_status_poll(
    client: TestClient,
    fake_repositories: FakeRepositories,
) -> None:
    headers = onboard(client)
    response = client.post(
        "/api/interventions",
        json={
            "selection": {
                "mode": "want_to_text",
                "optional_context": {"location": "home", "current_position": "bed"},
            },
            "query": "I want to text them but I need a pause first.",
            "client_timestamp": "2026-07-18T23:48:00-05:00",
            "client_timezone": "America/Chicago",
        },
        headers=headers,
    )

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ready"
    assert body["session_id"] == body["response"]["session_id"]
    assert body["timer_duration_seconds"] == 300
    assert body["plan_policy"] == {
        "schema_version": 1,
        "fresh_duration_seconds": 7200,
        "hard_expiry_seconds": 86400,
        "max_active_plans": 1,
    }
    tasks = body["response"]["tasks"]
    assert len(tasks) == 3
    assert [task["slot"] for task in tasks] == ["interrupt", "process", "act"]
    assert [task["kind"] for task in tasks] == ["timer", "vault", "action"]
    assert tasks[0]["duration_seconds"] == 600
    assert tasks[1]["supports_writing"] is True
    assert len({task["task_id"] for task in tasks}) == 3
    assert not any(
        document.get("_id") == body["session_id"]
        for document in fake_repositories[3].documents
    )


def test_start_intervention_rejects_silent_generation_fallback(
    client: TestClient,
    fake_repositories: FakeRepositories,
) -> None:
    headers = onboard(client)

    class BrokenGenerationProvider:
        calls = 0

        async def check_safety(self, _text: str) -> SafetyResult:
            return SafetyResult(concern=False)

        async def generate_planned_intervention(self, _payload: object) -> object:
            self.calls += 1
            raise RuntimeError("provider unavailable")

        async def repair_planned_intervention(
            self,
            _payload: object,
            _invalid_response: dict[str, object],
            _reason_codes: tuple[str, ...],
        ) -> object:
            raise RuntimeError("provider unavailable")

    provider = BrokenGenerationProvider()
    client.app.state.llm_provider = provider
    response = client.post(
        "/api/interventions",
        json={
            "selection": {"mode": "want_to_text"},
            "query": "I want to text them but need a pause first.",
            "client_timestamp": "2026-07-18T23:48:00-05:00",
        },
        headers=headers,
    )

    assert response.status_code == 503
    assert response.json() == {"detail": "generation_provider_failed"}
    assert provider.calls == 2


def test_driving_position_returns_hold_before_model_generation(
    client: TestClient,
    fake_repositories: FakeRepositories,
) -> None:
    headers = onboard(client)

    class ProviderThatMustNotRun:
        async def check_safety(self, _text: str) -> SafetyResult:
            raise AssertionError("Driving must be intercepted before model safety")

    client.app.state.llm_provider = ProviderThatMustNotRun()
    response = client.post(
        "/api/interventions",
        json={
            "selection": {
                "mode": "want_to_text",
                "optional_context": {
                    "location": "vehicle",
                    "current_position": "driving",
                    "social_context": "alone",
                },
            },
            "query": "I want to check their profile while I drive.",
            "client_timestamp": "2026-07-18T23:48:00-05:00",
        },
        headers=headers,
    )

    assert response.status_code == 409
    assert response.json() == {"detail": "driving_hold"}
    assert fake_repositories[3].documents == []


def test_prototype_generation_reports_safety_provider_failure(client: TestClient) -> None:
    headers = onboard(client)

    class BrokenSafetyProvider:
        async def check_safety(self, _text: str) -> SafetyResult:
            return SafetyResult(concern=True, reason_codes=["claude_not_logged_in"])

    client.app.state.llm_provider = BrokenSafetyProvider()
    response = client.post(
        "/api/interventions/prototype/generate",
        json={
            "selection": {"mode": "want_to_text"},
            "query": "I need a pause before doing anything.",
            "client_timestamp": "2026-07-18T23:48:00-05:00",
        },
        headers=headers,
    )

    assert response.status_code == 409
    assert response.json() == {"detail": "claude_not_logged_in"}


def test_session_completion_stores_only_metadata(
    client: TestClient,
    fake_repositories: FakeRepositories,
) -> None:
    headers = onboard(client)
    response = client.post(
        "/api/sessions/complete",
        json={"mode": "want_to_text", "completed_task_count": 1, "skipped_task_count": 2},
        headers=headers,
    )
    assert response.status_code == 204
    document = fake_repositories[2].documents[0]
    assert set(document) == {
        "profile_id",
        "mode",
        "completed_task_count",
        "skipped_task_count",
    }
    assert "text" not in document


def test_session_completion_requires_three_outcomes(client: TestClient) -> None:
    headers = onboard(client)
    response = client.post(
        "/api/sessions/complete",
        json={"mode": "miss_them", "completed_task_count": 1, "skipped_task_count": 1},
        headers=headers,
    )
    assert response.status_code == 422
