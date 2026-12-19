from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class AccessRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    code: str = Field(pattern=r"^\d{8}$")


class ProfileResponse(BaseModel):
    id: str
    age_confirmed: bool | None
    country_code: str | None
    created_at: datetime
    updated_at: datetime
    last_opened_at: datetime
    session_count: int
    onboarding_complete: bool
    timezone: str | None = None


class ProfileUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    age_confirmed: bool | None = None
    country_code: Literal["US"] | None = None
    timezone: str | None = Field(default=None, min_length=1, max_length=80)
