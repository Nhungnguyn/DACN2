from fastapi.testclient import TestClient

from app.main import create_app


def test_library_endpoints_require_authentication():
    with TestClient(create_app()) as client:
        for path in ["/subjects", "/documents", "/library/overview"]:
            response = client.get(path)
            assert response.status_code == 401


def test_library_cors_allows_updates_and_deletions():
    with TestClient(create_app()) as client:
        for method in ["PATCH", "DELETE"]:
            response = client.options("/subjects/00000000-0000-0000-0000-000000000000", headers={
                "Origin": "http://localhost:8081", "Access-Control-Request-Method": method,
                "Access-Control-Request-Headers": "authorization,content-type",
            })
            assert response.status_code == 200
            assert response.headers["access-control-allow-origin"] == "http://localhost:8081"
