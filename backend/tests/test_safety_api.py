from typing import Any

from fastapi.testclient import TestClient


def onboard(client: TestClient) -> dict[str, str]:
    client.post("/api/access", json={"code": "48271930"})
    csrf = client.cookies.get("sable_csrf")
    headers = {"X-CSRF-Token": csrf} if csrf else {}
    client.patch("/api/profile", json={"age_confirmed": True}, headers=headers)
    client.patch("/api/profile", json={"country_code": "US"}, headers=headers)
    return headers


def test_safety_mock_clear_and_concern(client: TestClient) -> None:
    headers = onboard(client)
    clear = client.post("/api/safety/check", json={"text": "ordinary text"}, headers=headers)
    concern = client.post("/api/safety/check", json={"text": "crisis-test"}, headers=headers)
    assert clear.json() == {"concern": False}
    assert concern.json() == {"concern": True}


def test_safety_requires_onboarded_session(client: TestClient) -> None:
    assert client.post("/api/safety/check", json={"text": "ordinary"}).status_code == 401
    client.post("/api/access", json={"code": "48271930"})
    csrf = client.cookies.get("sable_csrf")
    headers = {"X-CSRF-Token": csrf} if csrf else {}
    response = client.post("/api/safety/check", json={"text": "ordinary"}, headers=headers)
    assert response.status_code == 403


def test_safety_provider_exception_fails_closed(client: TestClient) -> None:
    headers = onboard(client)

    class BrokenProvider:
        async def check_safety(self, _text: str) -> Any:
            raise RuntimeError("provider unavailable")

    client.app.state.llm_provider = BrokenProvider()
    response = client.post("/api/safety/check", json={"text": "ordinary text"}, headers=headers)
    assert response.status_code == 200
    assert response.json() == {
        "concern": True,
        "reason_codes": ["safety_provider_failed"],
    }


def test_oversized_payload_is_rejected(client: TestClient) -> None:
    response = client.post("/api/access", content="x" * 20_000)
    assert response.status_code == 413
