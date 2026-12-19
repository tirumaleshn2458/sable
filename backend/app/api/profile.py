from collections import Counter
from datetime import UTC, date, datetime, timedelta
from typing import Annotated, Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel

from app.api.dependencies import (
    AuthenticatedSession,
    adult_onboarded_read_session,
    adult_onboarded_session,
    authenticated_session,
    csrf_protected,
)
from app.core.security import CSRF_COOKIE, SESSION_COOKIE, digest_user_code, new_csrf_token
from app.schemas.profile import AccessRequest, ProfileResponse, ProfileUpdateRequest

router = APIRouter(tags=["profile"])

MODE_LABELS = {
    "want_to_text": "Wanting to text them",
    "miss_them": "Missing them",
    "saw_something": "Seeing something upsetting",
    "checking_profile": "Checking their profile",
    "want_closure": "Wanting an answer",
    "angry_response": "Wanting to respond in anger",
    "cannot_focus": "Unable to focus",
    "other": "Something else",
    "something_else": "Something else",
}
LAST_MODE_LABELS = {
    "want_to_text": "Wanted to text them",
    "miss_them": "Missed them",
    "saw_something": "Saw something upsetting",
    "checking_profile": "Checked their profile",
    "want_closure": "Wanted an answer",
    "angry_response": "Wanted to respond in anger",
    "cannot_focus": "Could not focus",
    "other": "Something else",
    "something_else": "Something else",
}
class WeeklyComparison(BaseModel):
    current_week_count: int
    previous_week_count: int
    text: str


class TrendBucket(BaseModel):
    label: str
    session_count: int


class RankedCount(BaseModel):
    label: str
    count: int


class LastSession(BaseModel):
    session_id: str
    date_label: str
    mode_label: str


class HistorySession(BaseModel):
    session_id: str
    occurred_at: datetime
    date_label: str
    mode: str
    mode_label: str
    recognition_preview: str | None = None
    status: str


class HistoryDetail(HistorySession):
    tasks: list[dict[str, Any]]
    task_completed: dict[str, bool]
    task_entries: dict[str, str]
    delay_elapsed_seconds: int | None = None


class ProgressResponse(BaseModel):
    timezone: str
    has_enough_history: bool
    days_since_last_session: int | None
    weekly_comparison: WeeklyComparison
    six_week_trend: list[TrendBucket]
    trend_text: str
    top_modes: list[RankedCount]
    last_session: LastSession | None


def public_profile(profile: object) -> ProfileResponse:
    return ProfileResponse.model_validate(profile, from_attributes=True)


def _timezone(name: str | None) -> ZoneInfo:
    if not name:
        return ZoneInfo("UTC")
    try:
        return ZoneInfo(name)
    except ZoneInfoNotFoundError:
        raise HTTPException(status_code=422, detail="Invalid timezone") from None


def _as_datetime(value: object) -> datetime | None:
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=UTC)
    if isinstance(value, str):
        normalized = value.replace("Z", "+00:00")
        try:
            parsed = datetime.fromisoformat(normalized)
        except ValueError:
            return None
        return parsed if parsed.tzinfo else parsed.replace(tzinfo=UTC)
    return None


def _local_week_start(value: datetime, tz: ZoneInfo) -> date:
    local_date = value.astimezone(tz).date()
    return local_date - timedelta(days=local_date.weekday())


def _week_start_for_date(value: date) -> date:
    return value - timedelta(days=value.weekday())


def _mode_from_document(document: dict[str, Any]) -> str:
    payload = document.get("payload", {})
    if not isinstance(payload, dict):
        return "other"
    request_context = payload.get("request_context", {})
    if isinstance(request_context, dict):
        mode = request_context.get("mode")
        if not isinstance(mode, str):
            selection = request_context.get("selection")
            mode = selection.get("mode") if isinstance(selection, dict) else None
        if isinstance(mode, str):
            return "other" if mode == "something_else" else mode
    response = payload.get("response", {})
    labels = response.get("labels", {}) if isinstance(response, dict) else {}
    mode = labels.get("mode") if isinstance(labels, dict) else None
    return "other" if mode == "something_else" else mode if isinstance(mode, str) else "other"


def _opened_at(document: dict[str, Any]) -> datetime | None:
    payload = document.get("payload", {})
    if not isinstance(payload, dict) or payload.get("status") in {"emergency", "error"}:
        return None
    return _as_datetime(payload.get("tasks_opened_at"))


def _recognition_preview(document: dict[str, Any]) -> str | None:
    payload = document.get("payload", {})
    response = payload.get("response", {}) if isinstance(payload, dict) else {}
    recognition = response.get("recognition") if isinstance(response, dict) else None
    if not isinstance(recognition, str):
        return None
    first_sentence = recognition.split(".")[0].strip()
    return f"{first_sentence}." if first_sentence else recognition[:120]

def _ranked(
    counter: Counter[str],
    labels: dict[str, str],
    limit: int = 5,
) -> list[tuple[str, str, int]]:
    items = [(key, count) for key, count in counter.items() if key in labels and count > 0]
    items.sort(key=lambda item: (-item[1], labels[item[0]]))
    return [(key, labels[key], count) for key, count in items[:limit]]


def _weekly_comparison(current_count: int, previous_count: int) -> WeeklyComparison:
    if previous_count == 0:
        return WeeklyComparison(
            current_week_count=current_count,
            previous_week_count=previous_count,
            text="No sessions last week",
        )
    difference = current_count - previous_count
    if difference > 0:
        text = f"Up from {previous_count} last week"
    elif difference < 0:
        text = f"Down from {previous_count} last week"
    else:
        text = "Same as last week"
    return WeeklyComparison(
        current_week_count=current_count,
        previous_week_count=previous_count,
        text=text,
    )


def _six_week_insight(current_count: int, previous_count: int) -> str:
    if current_count < previous_count:
        return "You used Sable less often this week."
    if current_count > previous_count:
        return "You used Sable more often this week."
    return "Your session count stayed the same this week."


def _date_label(value: datetime, tz: ZoneInfo) -> str:
    local = value.astimezone(tz)
    day_label = f"{local.strftime('%B')} {local.day}"
    time_label = local.strftime("%I:%M %p").lstrip("0")
    return f"{day_label} · {time_label}"


def _history_session(document: dict[str, Any], tz: ZoneInfo) -> HistorySession | None:
    opened_at = _opened_at(document)
    if opened_at is None:
        return None
    payload = document.get("payload", {})
    mode = _mode_from_document(document)
    status_value = payload.get("status") if isinstance(payload, dict) else None
    return HistorySession(
        session_id=str(document.get("_id", "")),
        occurred_at=opened_at,
        date_label=_date_label(opened_at, tz),
        mode=mode,
        mode_label=LAST_MODE_LABELS.get(mode, MODE_LABELS.get(mode, "Something else")),
        recognition_preview=_recognition_preview(document),
        status=status_value if isinstance(status_value, str) else "ready",
    )


@router.post("/access", response_model=ProfileResponse)
async def access(payload: AccessRequest, request: Request, response: Response) -> ProfileResponse:
    settings = request.app.state.settings
    client_host = request.client.host if request.client else "unknown"
    await request.app.state.rate_limiter.check(f"access:{client_host}", limit=10)
    digest = digest_user_code(payload.code, settings.user_code_pepper)
    profile = await request.app.state.profile_repository.access(digest)
    session_id = await request.app.state.session_repository.create(profile.id)
    signed_session = request.app.state.session_signer.sign(session_id)
    csrf = new_csrf_token()
    response.set_cookie(
        SESSION_COOKIE,
        signed_session,
        max_age=settings.session_max_age_seconds,
        httponly=True,
        secure=settings.secure_cookies,
        samesite="lax",
        path="/",
    )
    response.set_cookie(
        CSRF_COOKIE,
        csrf,
        max_age=settings.session_max_age_seconds,
        httponly=False,
        secure=settings.secure_cookies,
        samesite="lax",
        path="/",
    )
    return public_profile(profile)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(
    response: Response,
    request: Request,
    session: Annotated[AuthenticatedSession, Depends(csrf_protected)],
) -> None:
    await request.app.state.session_repository.delete(session.id)
    response.delete_cookie(SESSION_COOKIE, path="/")
    response.delete_cookie(CSRF_COOKIE, path="/")


@router.get("/profile", response_model=ProfileResponse)
async def get_profile(
    session: Annotated[AuthenticatedSession, Depends(authenticated_session)],
) -> ProfileResponse:
    return public_profile(session.profile)


@router.get("/me/progress", response_model=ProgressResponse)
async def get_progress(
    request: Request,
    session: Annotated[AuthenticatedSession, Depends(adult_onboarded_read_session)],
    timezone: str | None = None,
) -> ProgressResponse:
    timezone_name = session.profile.timezone or timezone or "UTC"
    tz = _timezone(timezone_name)
    if session.profile.timezone is None and timezone is not None:
        await request.app.state.profile_repository.update(
            session.profile.id,
            {"timezone": timezone},
        )

    now = datetime.now(UTC)
    local_today = now.astimezone(tz).date()
    current_week_start = _week_start_for_date(local_today)
    previous_week_start = current_week_start - timedelta(days=7)
    six_week_start = current_week_start - timedelta(days=35)

    documents = await request.app.state.interaction_repository.list_intervention_sessions(
        session.profile.id
    )
    engaged: list[tuple[dict[str, Any], datetime]] = []
    for document in documents:
        opened_at = _opened_at(document)
        if opened_at is not None:
            engaged.append((document, opened_at))
    engaged.sort(key=lambda item: item[1], reverse=True)

    week_counts: Counter[date] = Counter()
    mode_counts: Counter[str] = Counter()
    for document, opened_at in engaged:
        week_start = _local_week_start(opened_at, tz)
        week_counts[week_start] += 1
        mode_counts[_mode_from_document(document)] += 1

    six_week_trend = [
        TrendBucket(
            label=f"{week_start.strftime('%b')} {week_start.day}",
            session_count=week_counts[week_start],
        )
        for week_start in [six_week_start + timedelta(days=7 * index) for index in range(6)]
    ]
    current_week_count = week_counts[current_week_start]
    previous_week_count = week_counts[previous_week_start]

    latest = engaged[0] if engaged else None
    last_session = None
    if latest is not None:
        document, opened_at = latest
        mode = _mode_from_document(document)
        last_session = LastSession(
            session_id=str(document.get("_id", "")),
            date_label=_date_label(opened_at, tz),
            mode_label=LAST_MODE_LABELS.get(mode, MODE_LABELS.get(mode, "Something else")),
        )

    if latest is not None:
        days_since = (local_today - latest[1].astimezone(tz).date()).days
    else:
        days_since = None

    return ProgressResponse(
        timezone=timezone_name,
        has_enough_history=len(engaged) >= 3,
        days_since_last_session=days_since,
        weekly_comparison=_weekly_comparison(current_week_count, previous_week_count),
        six_week_trend=six_week_trend,
        trend_text=_six_week_insight(current_week_count, previous_week_count),
        top_modes=[
            RankedCount(label=label, count=count)
            for _, label, count in _ranked(mode_counts, MODE_LABELS, limit=3)
        ],
        last_session=last_session,
    )


@router.get("/me/history", response_model=list[HistorySession])
async def get_history(
    request: Request,
    session: Annotated[AuthenticatedSession, Depends(adult_onboarded_read_session)],
) -> list[HistorySession]:
    tz = _timezone(session.profile.timezone or "UTC")
    documents = await request.app.state.interaction_repository.list_intervention_sessions(
        session.profile.id
    )
    sessions = [_history_session(document, tz) for document in documents]
    return [item for item in sessions if item is not None]


@router.get("/me/history/{session_id}", response_model=HistoryDetail)
async def get_history_detail(
    session_id: str,
    request: Request,
    session: Annotated[AuthenticatedSession, Depends(adult_onboarded_read_session)],
) -> HistoryDetail:
    tz = _timezone(session.profile.timezone or "UTC")
    document = await request.app.state.interaction_repository.get_intervention_session(
        session.profile.id,
        session_id,
    )
    if not document:
        raise HTTPException(status_code=404, detail="Session not found")
    summary = _history_session(document, tz)
    if summary is None:
        raise HTTPException(status_code=404, detail="Session not found")
    payload = document.get("payload", {})
    response = payload.get("response", {}) if isinstance(payload, dict) else {}
    tasks = response.get("tasks", []) if isinstance(response, dict) else []
    task_completed = (
        payload.get("task_completed", {})
        if isinstance(payload, dict) and isinstance(payload.get("task_completed"), dict)
        else {}
    )
    task_entries = (
        payload.get("task_entries", {})
        if isinstance(payload, dict) and isinstance(payload.get("task_entries"), dict)
        else {}
    )
    return HistoryDetail(
        **summary.model_dump(),
        tasks=[task for task in tasks if isinstance(task, dict)] if isinstance(tasks, list) else [],
        task_completed={
            str(key): bool(value)
            for key, value in task_completed.items()
        },
        task_entries={
            str(key): str(value)
            for key, value in task_entries.items()
            if isinstance(value, str)
        },
        delay_elapsed_seconds=payload.get("delay_elapsed_seconds")
        if isinstance(payload, dict) and isinstance(payload.get("delay_elapsed_seconds"), int)
        else None,
    )


@router.delete("/me/history/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_history_session(
    session_id: str,
    request: Request,
    session: Annotated[AuthenticatedSession, Depends(adult_onboarded_session)],
) -> None:
    deleted = await request.app.state.interaction_repository.delete_intervention_session(
        session.profile.id,
        session_id,
    )
    if not deleted:
        raise HTTPException(status_code=404, detail="Session not found")


@router.delete("/me/history", status_code=status.HTTP_204_NO_CONTENT)
async def reset_history(
    request: Request,
    session: Annotated[AuthenticatedSession, Depends(adult_onboarded_session)],
) -> None:
    await request.app.state.interaction_repository.delete_intervention_sessions(session.profile.id)


@router.patch("/profile", response_model=ProfileResponse)
async def update_profile(
    payload: ProfileUpdateRequest,
    request: Request,
    session: Annotated[AuthenticatedSession, Depends(csrf_protected)],
) -> ProfileResponse:
    values = payload.model_dump(exclude_none=True)
    if "timezone" in values:
        _timezone(str(values["timezone"]))
    if "country_code" in values and session.profile.age_confirmed is not True:
        raise HTTPException(status_code=409, detail="Age confirmation is required")
    if values.get("country_code") == "US":
        values["onboarding_complete"] = True
    profile = await request.app.state.profile_repository.update(session.profile.id, values)
    if not profile:
        raise HTTPException(status_code=404, detail="Profile not found")
    return public_profile(profile)
