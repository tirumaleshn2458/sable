from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.profile import ProfileResponse

EmailField = Field(min_length=3, max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class RegisterRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: str = EmailField
    password: str = Field(min_length=12, max_length=128)


class LoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: str = EmailField
    password: str = Field(min_length=1, max_length=128)


class RefreshRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")


class VerifyEmailRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: str = EmailField
    otp: str = Field(pattern=r"^\d{6}$")


class ResendVerificationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: str = EmailField


class ForgotPasswordRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: str = EmailField


class ResetPasswordRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: str = EmailField
    otp: str = Field(pattern=r"^\d{6}$")
    new_password: str = Field(min_length=12, max_length=128)


class ChangePasswordRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=12, max_length=128)


class OAuthRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id_token: str = Field(min_length=20, max_length=8192)
    nonce: str | None = Field(default=None, min_length=8, max_length=256)


class UserResponse(BaseModel):
    id: str
    email: str
    email_verified: bool
    role: Literal["user", "admin"]
    created_at: datetime
    last_login_at: datetime | None


class AuthResponse(BaseModel):
    user: UserResponse
    profile: ProfileResponse
    csrf_token: str
    email_verification_required: bool
    development_otp: str | None = None


class AccountResponse(BaseModel):
    user: UserResponse
    profile: ProfileResponse


class ActiveSessionResponse(BaseModel):
    id: str
    created_at: datetime
    last_seen_at: datetime
    expires_at: datetime
    user_agent: str | None
    ip_address: str | None
    current: bool


class MessageResponse(BaseModel):
    development_otp: str | None = None
    status: Literal["accepted", "ok"]
