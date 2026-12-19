from fastapi import APIRouter, Request
from pydantic import BaseModel

from app.sable.direct_planner import DIRECT_PROMPT_VERSION

router = APIRouter(tags=["health"])


class HealthResponse(BaseModel):
    status: str
    database: str
    llm_mode: str
    llm_model: str
    sable_prompt_version: str


@router.get("/health", response_model=HealthResponse)
async def health(request: Request) -> HealthResponse:
    connected = await request.app.state.database.ping()
    return HealthResponse(
        status="ok",
        database="connected" if connected else "unavailable",
        llm_mode=request.app.state.settings.llm_mode,
        llm_model=str(getattr(request.app.state.llm_provider, "model", "not_configured")),
        sable_prompt_version=DIRECT_PROMPT_VERSION,
    )
