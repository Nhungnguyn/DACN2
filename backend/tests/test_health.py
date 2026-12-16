from fastapi.testclient import TestClient

from app.core.config import Settings, settings
from app.main import create_app


def test_health_contract() -> None:
    with TestClient(create_app()) as client:
        response = client.get("/health")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("application/json")
    assert response.json() == {
        "status": "ok",
        "service": "study-assistant-api",
        "version": "0.1.0",
    }


def test_openapi_exposes_health_response() -> None:
    with TestClient(create_app()) as client:
        schema = client.get("/openapi.json").json()
    assert "/health" in schema["paths"]
    response_schema = schema["paths"]["/health"]["get"]["responses"]["200"]
    assert response_schema["content"]["application/json"]["schema"]["$ref"].endswith(
        "/HealthResponse"
    )


def test_expo_web_fallback_port_is_allowed_by_default(monkeypatch) -> None:
    monkeypatch.setattr(settings, "cors_origins", Settings(_env_file=None).cors_origins)
    origin = "http://localhost:8083"

    with TestClient(create_app()) as client:
        response = client.options(
            "/auth/me",
            headers={
                "Origin": origin,
                "Access-Control-Request-Method": "GET",
                "Access-Control-Request-Headers": "content-type",
            },
        )

    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == origin
