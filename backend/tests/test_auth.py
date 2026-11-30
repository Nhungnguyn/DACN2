from uuid import UUID, uuid4

from fastapi.testclient import TestClient

from app.api.dependencies import get_db
from app.core.config import settings
from app.core.security import hash_refresh_token
from app.main import create_app
from app.models.study import RefreshToken, User


class FakeSession:
    def __init__(self) -> None:
        self.users: dict[str, User] = {}
        self.refresh_tokens: dict[str, RefreshToken] = {}
        self.pending: list[User | RefreshToken] = []

    def scalar(self, statement):
        model = statement.column_descriptions[0]["entity"]
        value = statement.whereclause.right.value
        if model is User:
            return self.users.get(str(value).casefold())
        if model is RefreshToken:
            return self.refresh_tokens.get(value)
        raise AssertionError(f"Unexpected query model: {model}")

    def add(self, instance: User | RefreshToken) -> None:
        self.pending.append(instance)

    def flush(self) -> None:
        for instance in self.pending:
            if isinstance(instance, User):
                instance.id = instance.id or uuid4()
                instance.role = instance.role or "student"
                if instance.is_active is None:
                    instance.is_active = True

    def commit(self) -> None:
        self.flush()
        for instance in self.pending:
            if isinstance(instance, User):
                self.users[instance.email.casefold()] = instance
            else:
                self.refresh_tokens[instance.token_hash] = instance
        self.pending.clear()

    def rollback(self) -> None:
        self.pending.clear()

    def get(self, model, key: UUID):
        if model is User:
            return next(
                (user for user in self.users.values() if user.id == key),
                None,
            )
        return None

    def close(self) -> None:
        pass


def test_authentication_lifecycle_and_protected_profile(monkeypatch) -> None:
    monkeypatch.setattr(
        settings,
        "jwt_secret_key",
        "test-only-signing-key-with-at-least-32-bytes",
    )
    fake_session = FakeSession()
    app = create_app()
    app.dependency_overrides[get_db] = lambda: fake_session

    with TestClient(app) as client:
        assert client.get("/auth/me").status_code == 401

        registration = client.post(
            "/auth/register",
            json={
                "display_name": "  Study Student  ",
                "email": "Student@Example.com",
                "password": "Secure-test-password-1",
            },
        )
        assert registration.status_code == 201
        registered = registration.json()
        assert registered["user"]["display_name"] == "Study Student"
        assert registered["user"]["email"] == "student@example.com"
        user = fake_session.users["student@example.com"]
        assert user.password_hash.startswith("$argon2id$")
        assert user.password_hash != "Secure-test-password-1"
        initial_refresh = registered["refresh_token"]
        initial_hash = hash_refresh_token(initial_refresh)
        assert initial_hash in fake_session.refresh_tokens
        assert initial_hash != initial_refresh

        duplicate = client.post(
            "/auth/register",
            json={
                "display_name": "Another Student",
                "email": "STUDENT@example.com",
                "password": "Another-secure-password",
            },
        )
        assert duplicate.status_code == 409

        wrong_password = client.post(
            "/auth/login",
            json={
                "email": "student@example.com",
                "password": "Incorrect-password",
            },
        )
        assert wrong_password.status_code == 401

        login = client.post(
            "/auth/login",
            json={
                "email": "STUDENT@example.com",
                "password": "Secure-test-password-1",
            },
        )
        assert login.status_code == 200
        login_session = login.json()

        profile = client.get(
            "/auth/me",
            headers={"Authorization": f"Bearer {login_session['access_token']}"},
        )
        assert profile.status_code == 200
        assert profile.json()["id"] == str(user.id)
        assert "password_hash" not in profile.json()

        refreshed = client.post(
            "/auth/refresh",
            json={"refresh_token": login_session["refresh_token"]},
        )
        assert refreshed.status_code == 200
        rotated_session = refreshed.json()
        assert rotated_session["refresh_token"] != login_session["refresh_token"]
        assert fake_session.refresh_tokens[
            hash_refresh_token(login_session["refresh_token"])
        ].revoked_at is not None

        reused = client.post(
            "/auth/refresh",
            json={"refresh_token": login_session["refresh_token"]},
        )
        assert reused.status_code == 401

        logout = client.post(
            "/auth/logout",
            json={"refresh_token": rotated_session["refresh_token"]},
        )
        assert logout.status_code == 204
        revoked = client.post(
            "/auth/refresh",
            json={"refresh_token": rotated_session["refresh_token"]},
        )
        assert revoked.status_code == 401


def test_weak_password_is_rejected_without_echoing_input(monkeypatch) -> None:
    monkeypatch.setattr(
        settings,
        "jwt_secret_key",
        "test-only-signing-key-with-at-least-32-bytes",
    )
    app = create_app()
    with TestClient(app) as client:
        response = client.post(
            "/auth/register",
            json={
                "display_name": "Study Student",
                "email": "student@example.com",
                "password": "short",
            },
        )
    assert response.status_code == 422
    assert "short" not in response.text


def test_web_refresh_token_uses_http_only_cookie(monkeypatch) -> None:
    monkeypatch.setattr(
        settings,
        "jwt_secret_key",
        "test-only-signing-key-with-at-least-32-bytes",
    )
    fake_session = FakeSession()
    app = create_app()
    app.dependency_overrides[get_db] = lambda: fake_session
    origin = "http://localhost:8081"

    with TestClient(app) as client:
        registration = client.post(
            "/auth/register",
            headers={"Origin": origin},
            json={
                "display_name": "Web Student",
                "email": "web-student@example.com",
                "password": "Secure-test-password-1",
            },
        )
        assert registration.status_code == 201
        assert registration.json()["refresh_token"] is None
        cookie = registration.headers["set-cookie"].lower()
        assert "httponly" in cookie
        assert "samesite=lax" in cookie

        refreshed = client.post(
            "/auth/refresh",
            headers={"Origin": origin},
            json={},
        )
        assert refreshed.status_code == 200
        assert refreshed.json()["refresh_token"] is None

        logout = client.post(
            "/auth/logout",
            headers={"Origin": origin},
            json={},
        )
        assert logout.status_code == 204
        assert "max-age=0" in logout.headers["set-cookie"].lower()
        assert client.post(
            "/auth/refresh",
            headers={"Origin": origin},
            json={},
        ).status_code == 401
