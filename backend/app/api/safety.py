import asyncio
from typing import Annotated

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, ConfigDict, Field

from app.api.dependencies import AuthenticatedSession, adult_onboarded_session
from app.schemas.intervention import SafetyResult

router = APIRouter(tags=["safety"])


class SafetyRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    text: str = Field(min_length=1, max_length=500)


@router.post(
    "/safety/check",
    response_model=SafetyResult,
    response_model_exclude={"route"},
    response_model_exclude_defaults=True,
)
async def safety_check(
    payload: SafetyRequest,
    request: Request,
    session: Annotated[AuthenticatedSession, Depends(adult_onboarded_session)],
) -> SafetyResult:
    await request.app.state.rate_limiter.check(f"safety:{session.profile.id}", limit=20)
    try:
        result: SafetyResult = await asyncio.wait_for(
            request.app.state.llm_provider.check_safety(payload.text),
            timeout=request.app.state.settings.llm_timeout_seconds,
        )
    except Exception:
        result = SafetyResult(concern=True, reason_codes=["safety_provider_failed"])
    try:
        await request.app.state.interaction_repository.record(
            session.profile.id,
            "safety_check",
            {
                "concern": result.concern,
                "reason_codes": result.reason_codes,
                "input_length": len(payload.text),
            },
        )
    except Exception:
        pass
    return result
