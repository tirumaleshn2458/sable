from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.trustedhost import TrustedHostMiddleware

from app.api.auth import router as auth_router
from app.api.health import router as health_router
from app.api.interventions import router as interventions_router
from app.api.profile import router as profile_router
from app.api.sable import router as sable_router
from app.api.safety import router as safety_router
from app.core.config import get_settings
from app.core.middleware import MaximumBodySizeMiddleware, SecurityHeadersMiddleware
from app.core.rate_limit import RateLimiter
from app.core.security import SessionSigner
from app.core.static import SPAStaticFiles
from app.db.client import Database
from app.llm.factory import create_provider
from app.sable.regeneration import SableRegenerationSigner
from app.services.email import EmailService


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    app.state.settings = settings
    app.state.database = Database(settings)
    (
        app.state.profile_repository,
        app.state.session_repository,
        app.state.session_metadata_repository,
        app.state.interaction_repository,
    ) = await app.state.database.ensure_indexes(settings)
    (
        app.state.user_repository,
        app.state.auth_session_repository,
        app.state.auth_token_repository,
    ) = await app.state.database.ensure_auth_indexes(settings)
    app.state.session_signer = SessionSigner(settings)
    app.state.sable_regeneration_signer = SableRegenerationSigner(settings.session_secret)
    app.state.email_service = EmailService(settings)
    app.state.llm_provider = create_provider(settings)
    if settings.llm_mode == "terminal":
        try:
            await app.state.llm_provider.preflight()
        except Exception as exc:
            raise RuntimeError(
                "Claude terminal preflight failed. Run Claude login, then restart Sable."
            ) from exc
    app.state.rate_limiter = RateLimiter()
    yield
    await app.state.database.close()


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="Sable API",
        docs_url="/api/docs" if settings.app_env == "development" else None,
        redoc_url=None,
        lifespan=lifespan,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "X-CSRF-Token"],
    )
    app.add_middleware(MaximumBodySizeMiddleware, maximum_bytes=16_384)
    app.add_middleware(SecurityHeadersMiddleware, secure_transport=settings.secure_cookies)
    if settings.app_env in {"pilot", "production"}:
        app.add_middleware(TrustedHostMiddleware, allowed_hosts=settings.allowed_hosts)
    app.include_router(health_router, prefix="/api")
    app.include_router(auth_router, prefix="/api")
    app.include_router(interventions_router, prefix="/api")
    app.include_router(profile_router, prefix="/api")
    app.include_router(safety_router, prefix="/api")
    app.include_router(sable_router, prefix="/api")
    if settings.app_env == "pilot":
        app.mount("/", SPAStaticFiles(settings.frontend_dist_path), name="frontend")
    return app


app = create_app()
