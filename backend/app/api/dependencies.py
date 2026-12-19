from dataclasses import dataclass
from typing import Annotated

from fastapi import Cookie, Depends, Header, HTTPException, Request, status

from app.core.security import CSRF_COOKIE, SESSION_COOKIE
from app.models.auth import User
from app.models.profile import Profile


@dataclass(frozen=True)
class AuthenticatedSession:
    id: str
    profile: Profile


@dataclass(frozen=True)
class AccountSession:
    id: str
    user: User
    profile: Profile


async def account_session(
    request: Request,
    session_cookie: Annotated[str | None, Cookie(alias=SESSION_COOKIE)] = None,
) -> AccountSession:
    if not session_cookie:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required"
        )
    session_id = request.app.state.session_signer.unsign(
        session_cookie,
        max_age_seconds=request.app.state.settings.access_token_max_age_seconds,
    )
    if not session_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required"
        )
    auth_session = await request.app.state.auth_session_repository.get_active(session_id)
    user = (
        await request.app.state.user_repository.get(auth_session.user_id)
        if auth_session
        else None
    )
    profile = await request.app.state.profile_repository.get(user.profile_id) if user else None
    if not auth_session or not user or not profile or user.disabled_at is not None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required"
        )
    await request.app.state.auth_session_repository.touch(session_id)
    return AccountSession(id=session_id, user=user, profile=profile)


async def authenticated_session(
    request: Request,
    session_cookie: Annotated[str | None, Cookie(alias=SESSION_COOKIE)] = None,
) -> AuthenticatedSession:
    if not session_cookie:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required"
        )
    session_id = request.app.state.session_signer.unsign(session_cookie)
    if not session_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required"
        )
    profile_id = await request.app.state.session_repository.profile_id_for(session_id)
    profile = await request.app.state.profile_repository.get(profile_id) if profile_id else None
    if not profile and hasattr(request.app.state, "auth_session_repository"):
        auth_session = await request.app.state.auth_session_repository.get_active(session_id)
        user = (
            await request.app.state.user_repository.get(auth_session.user_id)
            if auth_session
            else None
        )
        if user and not user.email_verified:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Email verification required",
            )
        profile = await request.app.state.profile_repository.get(user.profile_id) if user else None
    if not profile:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required"
        )
    return AuthenticatedSession(id=session_id, profile=profile)


async def csrf_protected(
    session: Annotated[AuthenticatedSession, Depends(authenticated_session)],
    csrf_cookie: Annotated[str | None, Cookie(alias=CSRF_COOKIE)] = None,
    csrf_header: Annotated[str | None, Header(alias="X-CSRF-Token")] = None,
) -> AuthenticatedSession:
    if not csrf_cookie or not csrf_header or csrf_cookie != csrf_header:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="Request verification failed"
        )
    return session


async def csrf_protected_account(
    session: Annotated[AccountSession, Depends(account_session)],
    csrf_cookie: Annotated[str | None, Cookie(alias=CSRF_COOKIE)] = None,
    csrf_header: Annotated[str | None, Header(alias="X-CSRF-Token")] = None,
) -> AccountSession:
    if not csrf_cookie or not csrf_header or csrf_cookie != csrf_header:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="Request verification failed"
        )
    return session


async def adult_onboarded_session(
    session: Annotated[AuthenticatedSession, Depends(csrf_protected)],
) -> AuthenticatedSession:
    profile = session.profile
    if profile.age_confirmed is not True or not profile.onboarding_complete:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Onboarding required")
    return session


async def adult_onboarded_read_session(
    session: Annotated[AuthenticatedSession, Depends(authenticated_session)],
) -> AuthenticatedSession:
    profile = session.profile
    if profile.age_confirmed is not True or not profile.onboarding_complete:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Onboarding required")
    return session
