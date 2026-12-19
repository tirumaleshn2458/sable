from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient


def onboard(client: TestClient, code: str = "48271930") -> dict[str, str]:
    client.post("/api/access", json={"code": code})
    csrf = client.cookies.get("sable_csrf")
    headers = {"X-CSRF-Token": csrf} if csrf else {}
    client.patch("/api/profile", json={"age_confirmed": True}, headers=headers)
    client.patch("/api/profile", json={"country_code": "US"}, headers=headers)
    return headers


def request_body(client_request_id: str = "state-request-0001") -> dict[str, object]:
    return {
        "clientRequestId": client_request_id,
        "crisisTypeId": "miss_them",
        "painText": "  I miss them after seeing our old coffee shop.  ",
        "locationId": "home",
        "socialSettingId": "alone",
        "privacy": "private",
        "transportState": "none",
        "responsibilitySelectionId": "study",
        "nextResponsibility": {
            "type": "study",
            "description": "Chemistry lab report results paragraph",
        },
        "confirmedAffordanceIds": [],
        "runtimeFactIds": [],
        "compiledProfile": {
            "version": 2,
            "backgroundContext": [],
            "optionalPreferences": ["The user likes familiar music."],
            "hardLimits": ["Do not suggest calls."],
            "selectedPositivePreferences": [
                {"id": "music_familiar", "meaning": "Familiar music helps."},
                {"id": "reading_short", "meaning": "Short reading feels natural."},
            ],
            "selectedContext": [
                {"id": "usual_setting:home", "meaning": "Usually at home."}
            ],
            "selectedExclusionIds": ["calls_all"],
            "authorizedMechanismIds": ["movement_stretching", "music_familiar"],
            "blockedIds": ["calls_all"],
            "rankingPreferenceIds": [],
            "personalWritingAuthorizationIds": [],
            "personalWritingBlocked": False,
            "responsibilityWritingAllowed": True,
            "preferredWritingSurface": "none",
            "preferredDuration": {"minimumSeconds": 0, "maximumSeconds": 300},
        },
        "boundedHistory": {},
    }


def generate(client: TestClient, headers: dict[str, str], request_id: str = "state-request-0001"):
    response = client.post(
        "/api/sable/generate-sequence",
        json=request_body(request_id),
        headers=headers,
    )
    assert response.status_code == 200, response.text
    assert response.json()["status"] == "tasks"
    return response.json()


def test_generation_is_durable_idempotent_and_recovers_exact_input(
    client: TestClient,
) -> None:
    headers = onboard(client)
    first = generate(client, headers)
    duplicate = generate(client, headers)

    assert duplicate["sequenceId"] == first["sequenceId"]
    assert first["positiveLine"] == (
        "Missing them does not require you to act on it right now."
    )
    assert duplicate["positiveLine"] == first["positiveLine"]
    assert all("positiveLine" not in task for task in first["tasks"])
    current = client.get("/api/sable/sequences/current", headers=headers)
    assert current.status_code == 200
    assert current.json()["sequenceId"] == first["sequenceId"]
    assert current.json()["originalInput"] == request_body()["painText"]
    assert current.json()["additionalContext"]["location_id"] == "home"
    assert current.json()["additionalContext"]["responsibility_selection_id"] == "study"
    assert current.json()["positiveLine"] == first["positiveLine"]


def test_positive_line_metadata_is_persisted_with_the_sequence(
    client: TestClient,
    fake_repositories: tuple[object, ...],
) -> None:
    headers = onboard(client)
    plan = generate(client, headers, "state-request-grounding")
    interactions = fake_repositories[3]
    sequence = next(  # type: ignore[attr-defined]
        item
        for item in interactions.documents
        if item.get("kind") == "sable_sequence_v1"
        and item.get("sequence_id") == plan["sequenceId"]
    )

    assert sequence["positive_line"] == plan["positiveLine"]
    assert sequence["positive_line_source"] == "fallback"
    assert sequence["positive_line_generated_at"] is not None
    assert sequence["prompt_version"] == plan["promptVersion"]
    assert sequence["model_version"] == plan["modelVersion"]


def test_task_events_are_idempotent_and_mutually_exclusive(client: TestClient) -> None:
    headers = onboard(client)
    plan = generate(client, headers, "state-request-events")
    action_id = plan["tasks"][0]["actionId"]
    path = f"/api/sable/sequences/{plan['sequenceId']}/actions/{action_id}"

    completed = client.post(f"{path}/complete", headers=headers)
    duplicate = client.post(f"{path}/complete", headers=headers)
    rejected = client.post(f"{path}/reject", headers=headers)

    assert completed.status_code == 200
    assert duplicate.status_code == 200
    assert completed.json()["tasks"][0]["taskStatus"] == "completed"
    assert duplicate.json()["tasks"][0]["completedAt"] is not None
    assert rejected.status_code == 409

    uncompleted = client.post(f"{path}/uncomplete", headers=headers)
    duplicate_uncomplete = client.post(f"{path}/uncomplete", headers=headers)

    assert uncompleted.status_code == 200
    assert duplicate_uncomplete.status_code == 200
    assert uncompleted.json()["tasks"][0]["taskStatus"] == "pending"
    assert uncompleted.json()["tasks"][0]["completedAt"] is None
    assert duplicate_uncomplete.json()["tasks"][0]["taskStatus"] == "pending"

    rejected_after_uncomplete = client.post(f"{path}/reject", headers=headers)
    cannot_uncomplete_rejected = client.post(f"{path}/uncomplete", headers=headers)
    assert rejected_after_uncomplete.status_code == 200
    assert cannot_uncomplete_rejected.status_code == 409


def test_multi_preference_effectiveness_credits_each_validated_id_once(
    client: TestClient,
    fake_repositories: tuple[object, ...],
) -> None:
    headers = onboard(client)
    plan = generate(client, headers, "state-request-preferences")
    interactions = fake_repositories[3]
    tasks = [
        item
        for item in interactions.documents  # type: ignore[attr-defined]
        if item.get("kind") == "sable_task_v1"
        and item.get("sequence_id") == plan["sequenceId"]
    ]
    tasks[0]["matched_preference_ids"] = ["music_familiar", "reading_short"]
    action_id = str(tasks[0]["action_id"])
    response = client.post(
        f"/api/sable/sequences/{plan['sequenceId']}/actions/{action_id}/complete",
        headers=headers,
    )
    assert response.status_code == 200

    effectiveness = client.get(
        "/api/sable/preferences/effectiveness", headers=headers
    )
    assert effectiveness.status_code == 200
    values = {item["preferenceId"]: item for item in effectiveness.json()}
    assert values["music_familiar"]["suggestedCount"] == 1
    assert values["music_familiar"]["completedCount"] == 1
    assert values["reading_short"]["suggestedCount"] == 1
    assert values["reading_short"]["completedCount"] == 1


def test_untouched_plan_expires_without_completion_or_rejection(
    client: TestClient,
    fake_repositories: tuple[object, ...],
) -> None:
    headers = onboard(client)
    plan = generate(client, headers, "state-request-expiry")
    interactions = fake_repositories[3]
    sequence = next(  # type: ignore[attr-defined]
        item
        for item in interactions.documents
        if item.get("kind") == "sable_sequence_v1"
        and item.get("sequence_id") == plan["sequenceId"]
    )
    sequence["expires_at"] = datetime.now(UTC) - timedelta(seconds=1)
    task = next(
        item
        for item in interactions.documents  # type: ignore[attr-defined]
        if item.get("kind") == "sable_task_v1"
    )
    task["matched_preference_ids"] = ["music_familiar"]

    current = client.get("/api/sable/sequences/current", headers=headers)
    assert current.status_code == 200
    assert current.json() is None
    assert sequence["status"] == "expired"
    assert all(
        item.get("completed_at") is None and item.get("rejected_at") is None
        for item in interactions.documents  # type: ignore[attr-defined]
        if item.get("kind") == "sable_task_v1"
    )
    effectiveness = client.get(
        "/api/sable/preferences/effectiveness", headers=headers
    )
    assert effectiveness.json() == []


def test_a_profile_cannot_load_another_profiles_sequence(client: TestClient) -> None:
    first_headers = onboard(client, "48271930")
    plan = generate(client, first_headers, "state-request-owner")
    client.cookies.clear()
    second_headers = onboard(client, "57382041")

    response = client.get(
        f"/api/sable/sequences/{plan['sequenceId']}", headers=second_headers
    )
    assert response.status_code == 404
