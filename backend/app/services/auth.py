import secrets
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, Request, Response, status

from app.core.security import (
    CSRF_COOKIE,
    REFRESH_COOKIE,
    SESSION_COOKIE,
    digest_secret,
    hash_password,
    new_csrf_token,
    new_token,
    normalize_email,
    verify_password,
)
from app.db.repositories import (
    AuthSessionRepository,
    AuthTokenRepository,
    DuplicateUserError,
    ProfileRepository,
    UserRepository,
)
from app.models.auth import AuthSession, User
from app.models.profile import Profile
from app.services.oauth import VerifiedIdentity


@dataclass(frozen=True)
class AuthBundle:
    user: User
    profile: Profile
    session: AuthSession
    csrf_token: str
    refresh_token: str
    development_otp: str | None = None


class AuthService:
    def __init__(
        self,
        users: UserRepository,
        profiles: ProfileRepository,
        sessions: AuthSessionRepository,
        tokens: AuthTokenRepository,
        secret: str,
    ) -> None:
        self.users = users
        self.profiles = profiles
        self.sessions = sessions
        self.tokens = tokens
        self.secret = secret

    async def register(
        self,
        email: str,
        password: str,
        user_agent: str | None,
        ip_address: str | None,
        expose_development_token: bool,
    ) -> AuthBundle:
        normalized = normalize_email(email)
        if await self.users.get_by_email(normalized):
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Account exists")
        account_id = new_token()
        profile = await self.profiles.create_account_profile(account_id)
        try:
            user = await self.users.create(
                email=email.strip(),
                email_normalized=normalized,
                password_hash=hash_password(password),
                profile_id=profile.id,
            )
        except DuplicateUserError as exc:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT, detail="Account exists"
            ) from exc
        verification_otp = await self.create_otp(user.id, "email_verification")
        bundle = await self.create_session(user, profile, user_agent, ip_address)
        return AuthBundle(
            user=bundle.user,
            profile=bundle.profile,
            session=bundle.session,
            csrf_token=bundle.csrf_token,
            refresh_token=bundle.refresh_token,
            development_otp=verification_otp if expose_development_token else None,
        )

    async def login(
        self,
        email: str,
        password: str,
        user_agent: str | None,
        ip_address: str | None,
    ) -> AuthBundle:
        user = await self.users.get_by_email(normalize_email(email))
        if (
            not user
            or user.disabled_at is not None
            or not verify_password(password, user.password_hash)
        ):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password"
            )
        profile = await self.profiles.get(user.profile_id)
        if not profile:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Profile missing")
        updated = await self.users.touch_login(user.id)
        return await self.create_session(updated or user, profile, user_agent, ip_address)

    async def oauth_login(
        self,
        identity: VerifiedIdentity,
        user_agent: str | None,
        ip_address: str | None,
    ) -> AuthBundle:
        normalized = normalize_email(identity.email)
        user = await self.users.get_by_email(normalized)
        if user and user.disabled_at is not None:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Account disabled")
        if not user:
            account_id = new_token()
            created_profile = await self.profiles.create_account_profile(account_id)
            try:
                user = await self.users.create(
                    email=identity.email.strip(),
                    email_normalized=normalized,
                    password_hash=hash_password(new_token() + new_token()),
                    profile_id=created_profile.id,
                )
            except DuplicateUserError:
                user = await self.users.get_by_email(normalized)
                if not user:
                    raise HTTPException(status_code=409, detail="Account exists") from None
            await self.users.mark_verified(user.id)
            user = await self.users.get(user.id) or user
        profile = await self.profiles.get(user.profile_id)
        if not profile:
            raise HTTPException(status_code=409, detail="Profile missing")
        updated = await self.users.touch_login(user.id)
        return await self.create_session(updated or user, profile, user_agent, ip_address)

    async def create_session(
        self,
        user: User,
        profile: Profile,
        user_agent: str | None,
        ip_address: str | None,
    ) -> AuthBundle:
        refresh_token = new_token()
        session = await self.sessions.create(
            user_id=user.id,
            refresh_token_hash=digest_secret(refresh_token, self.secret),
            user_agent=user_agent,
            ip_address=ip_address,
        )
        return AuthBundle(
            user=user,
            profile=profile,
            session=session,
            csrf_token=new_csrf_token(),
            refresh_token=refresh_token,
        )

    async def refresh(self, session_id: str, refresh_token: str) -> AuthBundle:
        new_refresh_token = new_token()
        session = await self.sessions.rotate_refresh(
            session_id=session_id,
            old_refresh_token_hash=digest_secret(refresh_token, self.secret),
            new_refresh_token_hash=digest_secret(new_refresh_token, self.secret),
        )
        if not session:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh failed")
        user = await self.users.get(session.user_id)
        if not user or user.disabled_at is not None:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh failed")
        profile = await self.profiles.get(user.profile_id)
        if not profile:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Profile missing")
        return AuthBundle(
            user=user,
            profile=profile,
            session=session,
            csrf_token=new_csrf_token(),
            refresh_token=new_refresh_token,
        )

    async def create_otp(self, user_id: str, purpose: str) -> str:
        otp = f"{secrets.randbelow(1_000_000):06d}"
        await self.tokens.create(
            user_id=user_id,
            token_hash=digest_secret(otp, self.secret),
            purpose=purpose,
            expires_at=datetime.now(UTC) + timedelta(minutes=10),
        )
        return otp

    async def verify_email(self, email: str, otp: str) -> None:
        user = await self.users.get_by_email(normalize_email(email))
        if not user:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid or expired code",
            )
        auth_token = await self.tokens.consume(
            user.id, digest_secret(otp, self.secret), "email_verification"
        )
        if not auth_token:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid or expired code",
            )
        await self.users.mark_verified(auth_token.user_id)

    async def reset_password(self, email: str, otp: str, new_password: str) -> None:
        user = await self.users.get_by_email(normalize_email(email))
        auth_token = (
            await self.tokens.consume(
                user.id, digest_secret(otp, self.secret), "password_reset"
            )
            if user
            else None
        )
        if not user or not auth_token:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid or expired code",
            )
        await self.users.update_password(auth_token.user_id, hash_password(new_password))
        await self.sessions.revoke_all(auth_token.user_id)

    async def change_password(self, user: User, current_password: str, new_password: str) -> None:
        if not verify_password(current_password, user.password_hash):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Password mismatch")
        await self.users.update_password(user.id, hash_password(new_password))
        await self.sessions.revoke_all(user.id)


def set_auth_cookies(
    request: Request,
    response: Response,
    bundle: AuthBundle,
) -> None:
    settings = request.app.state.settings
    signed_session = request.app.state.session_signer.sign(bundle.session.id)
    signed_refresh = request.app.state.session_signer.sign_refresh(
        bundle.session.id, bundle.refresh_token
    )
    response.set_cookie(
        SESSION_COOKIE,
        signed_session,
        max_age=settings.access_token_max_age_seconds,
        httponly=True,
        secure=settings.secure_cookies,
        samesite="lax",
        path="/",
    )
    response.set_cookie(
        REFRESH_COOKIE,
        signed_refresh,
        max_age=settings.refresh_token_max_age_seconds,
        httponly=True,
        secure=settings.secure_cookies,
        samesite="lax",
        path="/",
    )
    response.set_cookie(
        CSRF_COOKIE,
        bundle.csrf_token,
        max_age=settings.access_token_max_age_seconds,
        httponly=False,
        secure=settings.secure_cookies,
        samesite="lax",
        path="/",
    )


def clear_auth_cookies(response: Response) -> None:
    response.delete_cookie(SESSION_COOKIE, path="/")
    response.delete_cookie(REFRESH_COOKIE, path="/")
    response.delete_cookie(CSRF_COOKIE, path="/")
