from datetime import datetime, timedelta, timezone
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import (
    AuthenticationConfigurationError,
    create_access_token,
    create_refresh_token,
    hash_password,
    hash_refresh_token,
    verify_password,
    password_hasher,
    _signing_key,
)
from app.models.study import RefreshToken, User


class EmailAlreadyRegisteredError(Exception):
    pass


class InvalidCredentialsError(Exception):
    pass


class InvalidRefreshTokenError(Exception):
    pass


def _ensure_auth_configured() -> None:
    _signing_key()


def _new_refresh_record(user_id: UUID) -> tuple[str, RefreshToken]:
    raw_token = create_refresh_token()
    record = RefreshToken(
        user_id=user_id,
        token_hash=hash_refresh_token(raw_token),
        expires_at=datetime.now(timezone.utc)
        + timedelta(days=settings.jwt_refresh_token_days),
    )
    return raw_token, record


def register_user(
    session: Session,
    *,
    display_name: str,
    email: str,
    password: str,
) -> tuple[User, str, str]:
    _ensure_auth_configured()
    existing = session.scalar(select(User).where(User.email == email))
    if existing is not None:
        raise EmailAlreadyRegisteredError

    user = User(
        display_name=display_name,
        email=email,
        password_hash=hash_password(password),
    )
    session.add(user)
    try:
        session.flush()
        access_token = create_access_token(user.id)
        raw_refresh_token, refresh_record = _new_refresh_record(user.id)
        session.add(refresh_record)
        session.commit()
    except IntegrityError as error:
        session.rollback()
        constraint_name = getattr(
            getattr(error.orig, "diag", None), "constraint_name", None
        )
        if constraint_name == "uq_users_email":
            raise EmailAlreadyRegisteredError from error
        raise
    return user, access_token, raw_refresh_token


def authenticate_user(
    session: Session, *, email: str, password: str
) -> tuple[User, str, str]:
    _ensure_auth_configured()
    user = session.scalar(select(User).where(User.email == email))
    password_valid = verify_password(password, user.password_hash if user else None)
    if user is None or not user.is_active or not password_valid:
        raise InvalidCredentialsError

    if password_hasher.check_needs_rehash(user.password_hash):
        user.password_hash = hash_password(password)

    access_token = create_access_token(user.id)
    raw_refresh_token, refresh_record = _new_refresh_record(user.id)
    session.add(refresh_record)
    session.commit()
    return user, access_token, raw_refresh_token


def refresh_session(
    session: Session, *, refresh_token: str
) -> tuple[User, str, str]:
    _ensure_auth_configured()
    token_hash = hash_refresh_token(refresh_token)
    record = session.scalar(
        select(RefreshToken)
        .where(RefreshToken.token_hash == token_hash)
        .with_for_update()
    )
    now = datetime.now(timezone.utc)
    if record is None or record.revoked_at is not None or record.expires_at <= now:
        raise InvalidRefreshTokenError

    user = session.get(User, record.user_id)
    if user is None or not user.is_active:
        raise InvalidRefreshTokenError

    record.revoked_at = now
    access_token = create_access_token(user.id)
    raw_refresh_token, new_record = _new_refresh_record(user.id)
    session.add(new_record)
    session.commit()
    return user, access_token, raw_refresh_token


def revoke_refresh_token(session: Session, *, refresh_token: str) -> None:
    token_hash = hash_refresh_token(refresh_token)
    record = session.scalar(
        select(RefreshToken)
        .where(RefreshToken.token_hash == token_hash)
        .with_for_update()
    )
    if record is not None and record.revoked_at is None:
        record.revoked_at = datetime.now(timezone.utc)
        session.commit()


