from datetime import UTC, datetime

from pydantic import BaseModel, Field


class Profile(BaseModel):
    id: str
    user_code_digest: str
    age_confirmed: bool | None = None
    country_code: str | None = None
    created_at: datetime
    updated_at: datetime
    last_opened_at: datetime
    session_count: int = Field(ge=1)
    onboarding_complete: bool = False
    timezone: str | None = None

    @classmethod
    def new(cls, profile_id: str, digest: str) -> "Profile":
        now = datetime.now(UTC)
        return cls(
            id=profile_id,
            user_code_digest=digest,
            created_at=now,
            updated_at=now,
            last_opened_at=now,
            session_count=1,
        )
