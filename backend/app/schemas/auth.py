from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field, SecretStr, field_validator


class RegisterRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    display_name: str = Field(max_length=100)
    email: EmailStr = Field(max_length=320)
    password: SecretStr

    @field_validator("display_name")
    @classmethod
    def validate_display_name(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized:
            raise ValueError("Tên hiển thị không được để trống.")
        return normalized

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()

    @field_validator("password")
    @classmethod
    def validate_password(cls, value: SecretStr) -> SecretStr:
        password = value.get_secret_value()
        if len(password) < 8:
            raise ValueError("Mật khẩu phải có ít nhất 8 ký tự.")
        if len(password) > 128:
            raise ValueError("Mật khẩu không được vượt quá 128 ký tự.")
        return value


class LoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: EmailStr = Field(max_length=320)
    password: SecretStr

    @field_validator("password")
    @classmethod
    def limit_password_size(cls, value: SecretStr) -> SecretStr:
        if not 1 <= len(value.get_secret_value()) <= 128:
            raise ValueError("Mật khẩu phải có từ 1 đến 128 ký tự.")
        return value

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()


class RefreshRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    refresh_token: SecretStr | None = None

    @field_validator("refresh_token")
    @classmethod
    def validate_refresh_token(cls, value: SecretStr | None) -> SecretStr | None:
        if value is None:
            return None
        if not 32 <= len(value.get_secret_value()) <= 4096:
            raise ValueError("Refresh token không hợp lệ.")
        return value


class UserProfileResponse(BaseModel):
    id: UUID
    email: EmailStr
    display_name: str
    role: str
    is_active: bool


class ProfileUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid",str_strip_whitespace=True)
    display_name: str = Field(min_length=1,max_length=100)


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    refresh_token: str | None = None
    user: UserProfileResponse
