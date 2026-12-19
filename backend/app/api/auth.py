from typing import Annotated

from fastapi import APIRouter, Cookie, Depends, HTTPException, Request, Response, status

from app.api.dependencies import AccountSession, account_session, csrf_protected_account
from app.core.security import REFRESH_COOKIE, normalize_email
from app.schemas.auth import (
    AccountResponse,
    ActiveSessionResponse,
    AuthResponse,
    ChangePasswordRequest,
    ForgotPasswordRequest,
    LoginRequest,
    MessageResponse,
    OAuthRequest,
    RegisterRequest,
    ResendVerificationRequest,
    ResetPasswordRequest,
    UserResponse,
    VerifyEmailRequest,
)
from app.schemas.profile import ProfileResponse
from app.services.auth import AuthBundle, AuthService, clear_auth_cookies, set_auth_cookies
from app.services.oauth import OAuthVerifier

router = APIRouter(prefix="/auth", tags=["auth"])


def auth_service(request: Request) -> AuthService:
    return AuthService(
        users=request.app.state.user_repository,
        profiles=request.app.state.profile_repository,
        sessions=request.app.state.auth_session_repository,
        tokens=request.app.state.auth_token_repository,
        secret=request.app.state.settings.session_secret,
    )


def client_ip(request: Request) -> str | None:
    return request.client.host if request.client else None


def public_auth_response(bundle: AuthBundle) -> AuthResponse:
    return AuthResponse(
        user=UserResponse.model_validate(bundle.user, from_attributes=True),
        profile=ProfileResponse.model_validate(bundle.profile, from_attributes=True),
        csrf_token=bundle.csrf_token,
        email_verification_required=not bundle.user.email_verified,
        development_otp=bundle.development_otp,
    )


@router.get("/me", response_model=AccountResponse)
async def current_account(
    session: Annotated[AccountSession, Depends(account_session)],
) -> AccountResponse:
    return AccountResponse(
        user=UserResponse.model_validate(session.user, from_attributes=True),
        profile=ProfileResponse.model_validate(session.profile, from_attributes=True),
    )


@router.post("/register", response_model=AuthResponse)
async def register(
    payload: RegisterRequest,
    request: Request,
    response: Response,
) -> AuthResponse:
    host = client_ip(request) or "unknown"
    await request.app.state.rate_limiter.check(f"register:{host}", limit=5)
    service = auth_service(request)
    bundle = await service.register(
        email=payload.email,
        password=payload.password,
        user_agent=request.headers.get("user-agent"),
        ip_address=client_ip(request),
        expose_development_token=(
            request.app.state.settings.app_env in {"development", "test"}
            or (
                request.app.state.settings.app_env == "pilot"
                and not request.app.state.settings.smtp_host
            )
        ),
    )
    await request.app.state.email_service.send_otp(
        bundle.user.email,
        bundle.development_otp or await service.create_otp(bundle.user.id, "email_verification"),
        "email_verification",
    )
    set_auth_cookies(request, response, bundle)
    return public_auth_response(bundle)


@router.post("/login", response_model=AuthResponse)
async def login(payload: LoginRequest, request: Request, response: Response) -> AuthResponse:
    host = client_ip(request) or "unknown"
    await request.app.state.rate_limiter.check(
        f"login:{host}:{normalize_email(payload.email)}", limit=8
    )
    service = auth_service(request)
    bundle = await service.login(
        email=payload.email,
        password=payload.password,
        user_agent=request.headers.get("user-agent"),
        ip_address=client_ip(request),
    )
    set_auth_cookies(request, response, bundle)
    return public_auth_response(bundle)


@router.post("/refresh", response_model=AuthResponse)
async def refresh(
    request: Request,
    response: Response,
    refresh_cookie: Annotated[str | None, Cookie(alias=REFRESH_COOKIE)] = None,
) -> AuthResponse:
    if not refresh_cookie:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh required")
    payload = request.app.state.session_signer.unsign_refresh(refresh_cookie)
    if not payload:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh required")
    session_id, refresh_token = payload
    service = auth_service(request)
    bundle = await service.refresh(session_id, refresh_token)
    set_auth_cookies(request, response, bundle)
    return public_auth_response(bundle)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(
    request: Request,
    response: Response,
    session: Annotated[AccountSession, Depends(csrf_protected_account)],
) -> None:
    await request.app.state.auth_session_repository.revoke(session.id, session.user.id)
    clear_auth_cookies(response)


@router.post("/logout-all", status_code=status.HTTP_204_NO_CONTENT)
async def logout_all(
    request: Request,
    response: Response,
    session: Annotated[AccountSession, Depends(csrf_protected_account)],
) -> None:
    await request.app.state.auth_session_repository.revoke_all(session.user.id)
    clear_auth_cookies(response)


@router.post("/verify-email", response_model=MessageResponse)
async def verify_email(payload: VerifyEmailRequest, request: Request) -> MessageResponse:
    await request.app.state.rate_limiter.check(
        f"verify-email:{client_ip(request)}:{normalize_email(payload.email)}", limit=8
    )
    await auth_service(request).verify_email(payload.email, payload.otp)
    return MessageResponse(status="ok")


@router.post(
    "/resend-verification",
    response_model=MessageResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def resend_verification(
    payload: ResendVerificationRequest,
    request: Request,
) -> MessageResponse:
    await request.app.state.rate_limiter.check(
        f"resend-verification:{normalize_email(payload.email)}", limit=3
    )
    user = await request.app.state.user_repository.get_by_email(normalize_email(payload.email))
    development_otp = None
    if user and not user.email_verified:
        otp = await auth_service(request).create_otp(user.id, "email_verification")
        await request.app.state.email_service.send_otp(user.email, otp, "email_verification")
        if request.app.state.settings.app_env in {"development", "test"} or (
            request.app.state.settings.app_env == "pilot"
            and not request.app.state.settings.smtp_host
        ):
            development_otp = otp
    return MessageResponse(status="accepted", development_otp=development_otp)


@router.post(
    "/forgot-password",
    response_model=MessageResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def forgot_password(
    payload: ForgotPasswordRequest,
    request: Request,
) -> MessageResponse:
    await request.app.state.rate_limiter.check(
        f"forgot-password:{normalize_email(payload.email)}", limit=3
    )
    user = await request.app.state.user_repository.get_by_email(normalize_email(payload.email))
    development_otp = None
    if user:
        otp = await auth_service(request).create_otp(user.id, "password_reset")
        await request.app.state.email_service.send_otp(user.email, otp, "password_reset")
        if request.app.state.settings.app_env in {"development", "test"} or (
            request.app.state.settings.app_env == "pilot"
            and not request.app.state.settings.smtp_host
        ):
            development_otp = otp
    return MessageResponse(status="accepted", development_otp=development_otp)


@router.post("/reset-password", response_model=MessageResponse)
async def reset_password(payload: ResetPasswordRequest, request: Request) -> MessageResponse:
    await request.app.state.rate_limiter.check(
        f"reset-password:{client_ip(request)}:{normalize_email(payload.email)}", limit=8
    )
    await auth_service(request).reset_password(payload.email, payload.otp, payload.new_password)
    return MessageResponse(status="ok")


@router.post("/change-password", response_model=MessageResponse)
async def change_password(
    payload: ChangePasswordRequest,
    request: Request,
    session: Annotated[AccountSession, Depends(csrf_protected_account)],
) -> MessageResponse:
    await auth_service(request).change_password(
        session.user, payload.current_password, payload.new_password
    )
    return MessageResponse(status="ok")


async def oauth_auth(
    provider: str, payload: OAuthRequest, request: Request, response: Response
) -> AuthResponse:
    settings = request.app.state.settings
    verifier = OAuthVerifier(settings.google_oauth_client_ids, settings.apple_oauth_client_ids)
    identity = await verifier.verify(provider, payload.id_token, payload.nonce)  # type: ignore[arg-type]
    bundle = await auth_service(request).oauth_login(
        identity, request.headers.get("user-agent"), client_ip(request)
    )
    set_auth_cookies(request, response, bundle)
    return public_auth_response(bundle)


@router.post("/google", response_model=AuthResponse)
async def google_auth(
    payload: OAuthRequest, request: Request, response: Response
) -> AuthResponse:
    return await oauth_auth("google", payload, request, response)


@router.post("/apple", response_model=AuthResponse)
async def apple_auth(
    payload: OAuthRequest, request: Request, response: Response
) -> AuthResponse:
    return await oauth_auth("apple", payload, request, response)


@router.get("/sessions", response_model=list[ActiveSessionResponse])
async def list_sessions(
    request: Request,
    session: Annotated[AccountSession, Depends(account_session)],
) -> list[ActiveSessionResponse]:
    sessions = await request.app.state.auth_session_repository.list_active(session.user.id)
    return [
        ActiveSessionResponse(
            id=item.id,
            created_at=item.created_at,
            last_seen_at=item.last_seen_at,
            expires_at=item.expires_at,
            user_agent=item.user_agent,
            ip_address=item.ip_address,
            current=item.id == session.id,
        )
        for item in sessions
    ]


@router.delete("/sessions/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
async def revoke_session(
    session_id: str,
    request: Request,
    response: Response,
    session: Annotated[AccountSession, Depends(csrf_protected_account)],
) -> None:
    await request.app.state.auth_session_repository.revoke(session_id, session.user.id)
    if session_id == session.id:
        clear_auth_cookies(response)
