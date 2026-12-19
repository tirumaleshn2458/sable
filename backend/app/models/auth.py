from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict


class User(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    email: str
    email_normalized: str
    password_hash: str
    profile_id: str
    role: Literal["user", "admin"] = "user"
    email_verified: bool = False
    created_at: datetime
    updated_at: datetime
    last_login_at: datetime | None = None
    disabled_at: datetime | None = None


class AuthSession(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    user_id: str
    refresh_token_hash: str
    created_at: datetime
    updated_at: datetime
    expires_at: datetime
    last_seen_at: datetime
    user_agent: str | None = None
    ip_address: str | None = None
    revoked_at: datetime | None = None


class AuthToken(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    user_id: str
    token_hash: str
    purpose: Literal["email_verification", "password_reset"]
    created_at: datetime
    expires_at: datetime
    consumed_at: datetime | None = None
