"""Opt-in tests against existing Neon tables, with every write rolled back.

Set STUDYAI_RUN_NEON_AUTH=1 in the test process. Never runs migrations or DDL.
"""

import os
from datetime import datetime, timedelta, timezone
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.dependencies import get_db
from app.core.config import settings
from testing.database import (
    TestDatabaseSafetyError,
    assert_supported_test_schema,
    create_test_engine,
)
from app.core.security import create_access_token, hash_refresh_token, verify_password
from app.main import create_app
from app.models.study import RefreshToken, User

pytestmark = pytest.mark.skipif(os.getenv("STUDYAI_RUN_NEON_AUTH") != "1", reason="Opt-in Neon integration test")


@pytest.fixture
def neon_client(monkeypatch):
    try:
        engine = create_test_engine()
    except TestDatabaseSafetyError as error:
        pytest.skip(str(error))
    monkeypatch.setattr(settings, "jwt_secret_key", "integration-test-key-only-not-used-outside-tests-0123456789")
    connection = engine.connect()
    transaction = connection.begin()
    try:
        assert_supported_test_schema(connection)
        session = Session(bind=connection, join_transaction_mode="create_savepoint")
        application = create_app()
        application.dependency_overrides[get_db] = lambda: session
        with session, TestClient(application) as client:
            yield client, session
    finally:
        if transaction.is_active:
            transaction.rollback()
        connection.close()
        engine.dispose()


def register(client):
    email = f"auth-integration-{uuid4().hex}@example.com"
    password = "Neon-test-password-only-2026!"
    response = client.post("/auth/register", json={"display_name": "Authentication integration test", "email": email, "password": password})
    assert response.status_code == 201
    return email, password, response.json()


def test_real_neon_register_duplicate_login_and_profile(neon_client):
    client, db = neon_client
    assert client.get("/auth/me").status_code == 401
    email, password, registered = register(client)
    user = db.scalar(select(User).where(User.email == email.upper()))
    assert user is not None
    assert user.password_hash.startswith("$argon2id$")
    assert verify_password(password, user.password_hash)
    assert bool(user.password_hash != password)
    assert user.role == "student"
    duplicate = client.post("/auth/register", json={"display_name": "Duplicate", "email": email.upper(), "password": password})
    assert duplicate.status_code == 409
    assert client.post("/auth/login", json={"email": email, "password": "incorrect-password"}).status_code == 401
    result = client.post("/auth/login", json={"email": email.upper(), "password": password})
    assert result.status_code == 200
    profile = client.get("/auth/me", headers={"Authorization": f"Bearer {result.json()['access_token']}"})
    assert profile.status_code == 200
    assert profile.json()["id"] == str(user.id)
    assert "password" not in profile.text
    stored = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == hash_refresh_token(registered["refresh_token"])))
    assert stored is not None
    assert bool(stored.token_hash != registered["refresh_token"])


def test_real_neon_refresh_rotation_and_logout(neon_client):
    client, db = neon_client
    _, _, tokens = register(client)
    original = tokens["refresh_token"]
    rotated = client.post("/auth/refresh", json={"refresh_token": original})
    assert rotated.status_code == 200
    assert bool(rotated.json()["refresh_token"] != original)
    assert client.post("/auth/refresh", json={"refresh_token": original}).status_code == 401
    new_refresh = rotated.json()["refresh_token"]
    assert client.post("/auth/logout", json={"refresh_token": new_refresh}).status_code == 204
    assert client.post("/auth/refresh", json={"refresh_token": new_refresh}).status_code == 401
    db.expire_all()
    row = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == hash_refresh_token(new_refresh)))
    assert row is not None and row.revoked_at is not None


def test_real_neon_expired_refresh_and_access_denied(neon_client, monkeypatch):
    client, db = neon_client
    _, _, tokens = register(client)
    row = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == hash_refresh_token(tokens["refresh_token"])))
    row.expires_at = datetime.now(timezone.utc) - timedelta(days=1)
    db.commit()
    assert client.post("/auth/refresh", json={"refresh_token": tokens["refresh_token"]}).status_code == 401
    monkeypatch.setattr(settings, "jwt_access_token_minutes", -1)
    expired = create_access_token(UUID(tokens["user"]["id"]))
    assert client.get("/auth/me", headers={"Authorization": f"Bearer {expired}"}).status_code == 401
    assert client.get("/auth/me", headers={"Authorization": "Bearer invalid"}).status_code == 401
