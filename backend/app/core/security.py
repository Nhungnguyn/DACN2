import hashlib
from datetime import datetime, timedelta, timezone
from secrets import token_urlsafe
from uuid import UUID, uuid4

import jwt
from argon2 import PasswordHasher, Type
from argon2.exceptions import InvalidHashError, VerificationError

from app.core.config import settings

password_hasher = PasswordHasher(type=Type.ID)
_dummy_password_hash = password_hasher.hash(token_urlsafe(32))


class AuthenticationConfigurationError(RuntimeError):
    pass


def _signing_key() -> str:
    key = settings.jwt_secret_key
    if key is None or len(key.encode("utf-8")) < 32 or key.startswith("REPLACE_"):
        raise AuthenticationConfigurationError(
            "JWT_SECRET_KEY must contain at least 32 bytes."
        )
    return key


def hash_password(password: str) -> str:
    return password_hasher.hash(password)


def verify_password(password: str, password_hash: str | None) -> bool:
    try:
        valid = password_hasher.verify(password_hash or _dummy_password_hash, password)
        return valid and password_hash is not None
    except (VerificationError, InvalidHashError):
        return False


def create_access_token(user_id: UUID) -> str:
    now = datetime.now(timezone.utc)
    expires_at = now + timedelta(minutes=settings.jwt_access_token_minutes)
    claims = {
        "sub": str(user_id),
        "type": "access",
        "iat": now,
        "exp": expires_at,
        "iss": "studyai-api",
        "aud": "studyai-client",
        "jti": str(uuid4()),
    }
    return jwt.encode(claims, _signing_key(), algorithm="HS256")


def decode_access_token(token: str) -> dict[str, object]:
    claims = jwt.decode(
        token,
        _signing_key(),
        algorithms=["HS256"],
        issuer="studyai-api",
        audience="studyai-client",
        options={"require": ["exp", "iat", "sub", "type", "iss", "aud", "jti"]},
    )
    if claims.get("type") != "access":
        raise jwt.InvalidTokenError("Unexpected token type.")
    return claims


def create_refresh_token() -> str:
    return token_urlsafe(48)


def hash_refresh_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()
