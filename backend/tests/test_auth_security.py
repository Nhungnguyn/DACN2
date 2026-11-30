from datetime import datetime, timezone
from uuid import uuid4

import jwt
import pytest
from fastapi.testclient import TestClient

from app.api.auth import REFRESH_COOKIE_NAME
from app.api.dependencies import get_db
from app.core.config import settings
from app.core.security import (
    AuthenticationConfigurationError,
    create_access_token,
    decode_access_token,
    hash_refresh_token,
    verify_password,
)
from app.main import create_app
from test_auth import FakeSession


@pytest.fixture
def auth_client(monkeypatch):
    monkeypatch.setattr(settings, "jwt_secret_key", "unit-test-signing-key-not-for-production-0123456789")
    db = FakeSession()
    app = create_app()
    app.dependency_overrides[get_db] = lambda: db
    with TestClient(app) as client:
        yield client, db


def payload():
    return {"display_name": "Security test student", "email": "security@example.com", "password": "Security-test-password-2026!"}


def test_corrupt_hash_and_unknown_account_return_same_login_error(auth_client):
    client, db = auth_client
    assert client.post("/auth/register", json=payload()).status_code == 201
    db.users["security@example.com"].password_hash = "not-an-argon2-hash"
    corrupt = client.post("/auth/login", json={"email": "security@example.com", "password": "wrong-password"})
    missing = client.post("/auth/login", json={"email": "missing@example.com", "password": "wrong-password"})
    assert corrupt.status_code == missing.status_code == 401
    assert corrupt.json() == missing.json()
    assert verify_password("wrong-password", None) is False


def test_unknown_browser_origin_is_rejected_before_registration(auth_client):
    client, db = auth_client
    for endpoint in ["register", "login", "refresh", "logout"]:
        response = client.post(f"/auth/{endpoint}", headers={"Origin": "https://untrusted.example"}, json=payload() if endpoint == "register" else {})
        assert response.status_code == 403
    assert not db.users


def test_cookie_refresh_requires_origin_and_clears_revoked_cookie(auth_client):
    client, db = auth_client
    origin = "http://localhost:8081"
    registered = client.post("/auth/register", headers={"Origin": origin}, json=payload())
    assert registered.status_code == 201
    assert registered.json()["refresh_token"] is None
    assert "httponly" in registered.headers["set-cookie"].lower()
    assert registered.headers["cache-control"] == "no-store"
    assert client.post("/auth/refresh", json={}).status_code == 403
    assert client.post("/auth/logout", json={}).status_code == 403
    cookie = client.cookies.get(REFRESH_COOKIE_NAME)
    stored = db.refresh_tokens[hash_refresh_token(cookie)]
    assert stored.revoked_at is None
    stored.revoked_at = datetime.now(timezone.utc)
    expired = client.post("/auth/refresh", headers={"Origin": origin}, json={})
    assert expired.status_code == 401
    assert "max-age=0" in expired.headers["set-cookie"].lower()
    assert client.cookies.get(REFRESH_COOKIE_NAME) is None


@pytest.mark.parametrize("changes", [
    {"email": "invalid-email"}, {"password": "short"}, {"display_name": " "},
    {"role": "admin"}, {"password": "x" * 129},
])
def test_invalid_registration_never_creates_account_or_echoes_password(auth_client, changes):
    client, db = auth_client
    body = {**payload(), **changes}
    response = client.post("/auth/register", json=body)
    assert response.status_code == 422
    assert bool(body["password"] not in response.text)
    assert not db.users


def test_refresh_payload_has_a_size_limit(auth_client):
    client, _ = auth_client
    response = client.post("/auth/refresh", json={"refresh_token": "x" * 4097})
    assert response.status_code == 422
    assert "input" not in response.json()["detail"][0]


def test_jwt_issuer_audience_signature_and_unique_id_are_validated(monkeypatch):
    key = "unit-test-signing-key-not-for-production-0123456789"
    monkeypatch.setattr(settings, "jwt_secret_key", key)
    user_id = uuid4()
    token = create_access_token(user_id)
    claims = decode_access_token(token)
    assert claims["sub"] == str(user_id)
    assert claims["jti"] != decode_access_token(create_access_token(user_id))["jti"]
    for changed in [{"aud": "other-client"}, {"iss": "other-server"}, {"type": "refresh"}]:
        forged = jwt.encode({**claims, **changed}, key, algorithm="HS256")
        with pytest.raises(jwt.InvalidTokenError):
            decode_access_token(forged)
    forged = jwt.encode(claims, "another-test-signing-key-with-32-bytes-or-more", algorithm="HS256")
    with pytest.raises(jwt.InvalidTokenError):
        decode_access_token(forged)


def test_placeholder_secret_is_never_accepted(monkeypatch):
    monkeypatch.setattr(settings, "jwt_secret_key", "REPLACE_WITH_A_RANDOM_SECRET_OF_AT_LEAST_32_CHARACTERS")
    with pytest.raises(AuthenticationConfigurationError):
        create_access_token(uuid4())
