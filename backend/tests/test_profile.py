from fastapi.testclient import TestClient

from app.core.security import digest_user_code
from tests.conftest import FakeRepositories


def test_digest_is_deterministic_and_keyed() -> None:
    first = digest_user_code("48271930", "pepper-one")
    assert first == digest_user_code("48271930", "pepper-one")
    assert first != digest_user_code("48271930", "pepper-two")
    assert "48271930" not in first


def test_access_rejects_non_eight_digit_codes(client: TestClient) -> None:
    assert client.post("/api/access", json={"code": "123"}).status_code == 422
    assert client.post("/api/access", json={"code": "1234567a"}).status_code == 422


def test_access_creates_profile_session_without_storing_raw_code(
    client: TestClient,
    fake_repositories: FakeRepositories,
) -> None:
    profiles, sessions, _metadata, _interactions, *_auth_repositories = fake_repositories
    response = client.post("/api/access", json={"code": "48271930"})
    assert response.status_code == 200
    assert response.json()["session_count"] == 1
    assert client.cookies.get("sable_session")
    assert len(sessions.sessions) == 1
    stored = next(iter(profiles.by_digest.values())).model_dump_json()
    assert "48271930" not in stored


def test_returning_code_reuses_profile(client: TestClient) -> None:
    first = client.post("/api/access", json={"code": "48271930"}).json()
    second = client.post("/api/access", json={"code": "48271930"}).json()
    assert second["id"] == first["id"]
    assert second["created_at"] == first["created_at"]
    assert second["session_count"] == 2


def test_profile_requires_authentication(client: TestClient) -> None:
    assert client.get("/api/profile").status_code == 401


def test_profile_and_logout_use_signed_session(client: TestClient) -> None:
    client.post("/api/access", json={"code": "48271930"})
    assert client.get("/api/profile").status_code == 200
    csrf = client.cookies.get("sable_csrf")
    assert csrf
    assert client.post("/api/logout", headers={"X-CSRF-Token": csrf}).status_code == 204
    assert client.get("/api/profile").status_code == 401


def test_onboarding_updates_require_csrf_and_age_before_country(client: TestClient) -> None:
    client.post("/api/access", json={"code": "48271930"})
    assert client.patch("/api/profile", json={"age_confirmed": True}).status_code == 403
    csrf = client.cookies.get("sable_csrf")
    headers = {"X-CSRF-Token": csrf} if csrf else {}
    age = client.patch("/api/profile", json={"age_confirmed": True}, headers=headers)
    assert age.status_code == 200
    completed = client.patch("/api/profile", json={"country_code": "US"}, headers=headers)
    assert completed.status_code == 200
    assert completed.json()["onboarding_complete"] is True


def test_under_age_profile_cannot_complete_onboarding(client: TestClient) -> None:
    client.post("/api/access", json={"code": "48271930"})
    csrf = client.cookies.get("sable_csrf")
    headers = {"X-CSRF-Token": csrf} if csrf else {}
    client.patch("/api/profile", json={"age_confirmed": False}, headers=headers)
    response = client.patch("/api/profile", json={"country_code": "US"}, headers=headers)
    assert response.status_code == 409
