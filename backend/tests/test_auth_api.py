from fastapi.testclient import TestClient

from tests.conftest import FakeRepositories


def register(client: TestClient, email: str = "person@example.com") -> dict[str, object]:
    response = client.post(
        "/api/auth/register",
        json={"email": email, "password": "correct horse battery"},
    )
    assert response.status_code == 200
    return response.json()


def csrf(client: TestClient) -> dict[str, str]:
    token = client.cookies.get("sable_csrf")
    assert token
    return {"X-CSRF-Token": token}


def test_register_creates_account_profile_and_rotating_refresh_cookie(
    client: TestClient,
    fake_repositories: FakeRepositories,
) -> None:
    body = register(client)

    assert body["user"]["email"] == "person@example.com"
    assert body["email_verification_required"] is True
    assert body["development_otp"]
    assert len(body["development_otp"]) == 6
    assert client.cookies.get("sable_session")
    assert client.cookies.get("sable_refresh")
    assert client.cookies.get("sable_csrf")
    assert len(fake_repositories[4].users) == 1
    assert len(fake_repositories[5].sessions) == 1
    stored_user = next(iter(fake_repositories[4].users.values()))
    assert stored_user.password_hash.startswith("scrypt$1$")
    assert "correct horse battery" not in stored_user.password_hash


def test_register_rejects_duplicate_email(client: TestClient) -> None:
    register(client)
    response = client.post(
        "/api/auth/register",
        json={"email": "PERSON@example.com", "password": "correct horse battery"},
    )
    assert response.status_code == 409


def test_login_refresh_and_session_listing(client: TestClient) -> None:
    register(client)
    login = client.post(
        "/api/auth/login",
        json={"email": "person@example.com", "password": "correct horse battery"},
    )
    assert login.status_code == 200

    sessions = client.get("/api/auth/sessions")
    assert sessions.status_code == 200
    assert len(sessions.json()) == 2
    assert any(item["current"] for item in sessions.json())

    old_refresh_cookie = client.cookies.get("sable_refresh")
    refresh = client.post("/api/auth/refresh")
    assert refresh.status_code == 200
    assert client.cookies.get("sable_refresh") != old_refresh_cookie


def test_current_account_returns_user_and_profile(client: TestClient) -> None:
    registered = register(client)

    response = client.get("/api/auth/me")

    assert response.status_code == 200
    assert response.json()["user"]["email"] == "person@example.com"
    assert response.json()["profile"]["id"] == registered["profile"]["id"]


def test_logout_and_logout_all_revoke_sessions(client: TestClient) -> None:
    register(client)
    assert client.post("/api/auth/logout", headers=csrf(client)).status_code == 204
    assert client.get("/api/auth/sessions").status_code == 401

    register(client, "second@example.com")
    assert client.post("/api/auth/logout-all", headers=csrf(client)).status_code == 204
    assert client.get("/api/auth/sessions").status_code == 401


def test_email_verification_and_forgot_password_are_enumeration_safe(
    client: TestClient,
) -> None:
    body = register(client)
    otp = body["development_otp"]
    assert isinstance(otp, str)
    verify = client.post(
        "/api/auth/verify-email", json={"email": "person@example.com", "otp": otp}
    )
    assert verify.status_code == 200

    missing = client.post("/api/auth/forgot-password", json={"email": "missing@example.com"})
    assert missing.status_code == 202
    assert missing.json() == {"status": "accepted", "development_otp": None}

    reset_request = client.post(
        "/api/auth/forgot-password", json={"email": "person@example.com"}
    )
    reset_otp = reset_request.json()["development_otp"]
    assert isinstance(reset_otp, str)
    reset = client.post(
        "/api/auth/reset-password",
        json={
            "email": "person@example.com",
            "otp": reset_otp,
            "new_password": "new correct horse",
        },
    )
    assert reset.status_code == 200

    login = client.post(
        "/api/auth/login",
        json={"email": "person@example.com", "password": "new correct horse"},
    )
    assert login.status_code == 200


def test_verification_otp_is_scoped_single_use_and_required_for_onboarding(
    client: TestClient,
) -> None:
    body = register(client)
    otp = body["development_otp"]

    assert client.get("/api/profile").status_code == 403
    wrong_email = client.post(
        "/api/auth/verify-email",
        json={"email": "other@example.com", "otp": otp},
    )
    assert wrong_email.status_code == 400

    verified = client.post(
        "/api/auth/verify-email",
        json={"email": "person@example.com", "otp": otp},
    )
    assert verified.status_code == 200
    assert client.get("/api/profile").status_code == 200

    reused = client.post(
        "/api/auth/verify-email",
        json={"email": "person@example.com", "otp": otp},
    )
    assert reused.status_code == 400


def test_change_password_revokes_current_session(client: TestClient) -> None:
    register(client)
    response = client.post(
        "/api/auth/change-password",
        json={
            "current_password": "correct horse battery",
            "new_password": "another correct horse",
        },
        headers=csrf(client),
    )
    assert response.status_code == 200
    assert client.get("/api/auth/sessions").status_code == 401


def test_oauth_routes_fail_safely_when_not_configured(client: TestClient) -> None:
    body = {"id_token": "x" * 32, "nonce": "nonce-value"}
    assert client.post("/api/auth/google", json=body).status_code == 503
    assert client.post("/api/auth/apple", json=body).status_code == 503
