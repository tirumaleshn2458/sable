from fastapi.testclient import TestClient


def test_health_is_available(client: TestClient) -> None:
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"
    assert response.json()["database"] in {"connected", "unavailable"}
    assert response.json()["llm_mode"] == "mock"
    assert response.json()["llm_model"] == "not_configured"
    assert response.json()["sable_prompt_version"].startswith("sable-one-call-v7")
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"
    assert response.headers["cache-control"] == "no-store"
