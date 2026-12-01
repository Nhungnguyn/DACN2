from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user, get_db
from app.core.config import settings
from app.core.security import AuthenticationConfigurationError
from app.models.study import User
from app.schemas.auth import (
    AuthResponse,
    LoginRequest,
    RefreshRequest,
    RegisterRequest,
    UserProfileResponse,
    ProfileUpdate,
)
from app.services.auth import (
    EmailAlreadyRegisteredError,
    InvalidCredentialsError,
    InvalidRefreshTokenError,
    authenticate_user,
    refresh_session,
    register_user,
    revoke_refresh_token,
)

def require_trusted_origin(request: Request) -> None:
    origin = request.headers.get("origin")
    if origin is not None and origin not in settings.cors_origins:
        raise HTTPException(403, "Nguồn yêu cầu không được phép.")


router = APIRouter(prefix="/auth", tags=["authentication"], dependencies=[Depends(require_trusted_origin)])


REFRESH_COOKIE_NAME = "studyai_refresh_token"


def _is_allowed_browser_origin(request: Request) -> bool:
    return request.headers.get("origin") in settings.cors_origins


def _refresh_value(payload: RefreshRequest, request: Request) -> str | None:
    if payload.refresh_token is not None:
        return payload.refresh_token.get_secret_value()
    token = request.cookies.get(REFRESH_COOKIE_NAME)
    if token and not _is_allowed_browser_origin(request):
        raise HTTPException(403, "Phiên cookie yêu cầu Origin được cho phép.")
    return token


def _set_refresh_cookie(request: Request, response: Response, token: str) -> None:
    response.set_cookie(
        key=REFRESH_COOKIE_NAME,
        value=token,
        max_age=settings.jwt_refresh_token_days * 24 * 60 * 60,
        path="/auth",
        secure=request.url.scheme == "https",
        httponly=True,
        samesite="lax",
    )


def _auth_response(
    request: Request,
    response: Response,
    user: User,
    access_token: str,
    refresh_token: str,
) -> AuthResponse:
    browser_origin = _is_allowed_browser_origin(request)
    response.headers["Cache-Control"] = "no-store"
    response.headers["Pragma"] = "no-cache"
    if browser_origin:
        _set_refresh_cookie(request, response, refresh_token)
    return AuthResponse(
        access_token=access_token,
        expires_in=settings.jwt_access_token_minutes * 60,
        refresh_token=None if browser_origin else refresh_token,
        user=UserProfileResponse.model_validate(user, from_attributes=True),
    )


def _configuration_error(error: AuthenticationConfigurationError) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="Dịch vụ xác thực chưa được cấu hình an toàn.",
    )


@router.post(
    "/register",
    response_model=AuthResponse,
    status_code=status.HTTP_201_CREATED,
)
def register(
    payload: RegisterRequest,
    request: Request,
    response: Response,
    session: Annotated[Session, Depends(get_db)],
) -> AuthResponse:
    try:
        user, access_token, refresh_token = register_user(
            session,
            display_name=payload.display_name,
            email=str(payload.email),
            password=payload.password.get_secret_value(),
        )
    except EmailAlreadyRegisteredError as error:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email này đã được đăng ký.",
        ) from error
    except AuthenticationConfigurationError as error:
        raise _configuration_error(error) from error
    return _auth_response(request, response, user, access_token, refresh_token)


@router.post("/login", response_model=AuthResponse)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    session: Annotated[Session, Depends(get_db)],
) -> AuthResponse:
    try:
        user, access_token, refresh_token = authenticate_user(
            session,
            email=str(payload.email),
            password=payload.password.get_secret_value(),
        )
    except InvalidCredentialsError as error:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Email hoặc mật khẩu không chính xác.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from error
    except AuthenticationConfigurationError as error:
        raise _configuration_error(error) from error
    return _auth_response(request, response, user, access_token, refresh_token)


@router.post("/refresh", response_model=AuthResponse)
def refresh(
    payload: RefreshRequest,
    request: Request,
    response: Response,
    session: Annotated[Session, Depends(get_db)],
) -> AuthResponse:
    raw_token = _refresh_value(payload, request)
    if not raw_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token không hợp lệ, đã hết hạn hoặc đã bị thu hồi.",
        )
    try:
        user, access_token, refresh_token = refresh_session(
            session, refresh_token=raw_token
        )
    except InvalidRefreshTokenError as error:
        if _is_allowed_browser_origin(request):
            response.delete_cookie(
                REFRESH_COOKIE_NAME,
                path="/auth",
                secure=request.url.scheme == "https",
                httponly=True,
                samesite="lax",
            )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token không hợp lệ, đã hết hạn hoặc đã bị thu hồi.",
            headers={"Cache-Control": "no-store", **({"Set-Cookie": response.headers["set-cookie"]} if "set-cookie" in response.headers else {})},
        ) from error
    except AuthenticationConfigurationError as error:
        raise _configuration_error(error) from error
    return _auth_response(request, response, user, access_token, refresh_token)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(
    request: Request,
    response: Response,
    payload: RefreshRequest,
    session: Annotated[Session, Depends(get_db)],
) -> Response:
    raw_token = _refresh_value(payload, request)
    if raw_token:
        revoke_refresh_token(session, refresh_token=raw_token)
    if _is_allowed_browser_origin(request):
        response.delete_cookie(
            REFRESH_COOKIE_NAME,
            path="/auth",
            secure=request.url.scheme == "https",
            httponly=True,
            samesite="lax",
        )
    response.status_code = status.HTTP_204_NO_CONTENT
    response.headers["Cache-Control"] = "no-store"
    return response


@router.get("/me", response_model=UserProfileResponse)
def current_profile(
    current_user: Annotated[User, Depends(get_current_user)],
    response: Response,
) -> UserProfileResponse:
    response.headers["Cache-Control"] = "no-store"
    return UserProfileResponse.model_validate(current_user, from_attributes=True)


@router.patch("/me",response_model=UserProfileResponse)
def update_profile(payload:ProfileUpdate,current_user:Annotated[User,Depends(get_current_user)],
                   session:Annotated[Session,Depends(get_db)],response:Response):
    # Only the existing display_name field is editable. Email, role, password,
    # active state and ownership cannot be assigned through profile input.
    current_user.display_name=payload.display_name
    session.add(current_user)
    session.commit()
    session.refresh(current_user)
    response.headers["Cache-Control"]="no-store"
    return UserProfileResponse.model_validate(current_user,from_attributes=True)
