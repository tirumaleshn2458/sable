from pymongo import AsyncMongoClient
from pymongo.asynchronous.database import AsyncDatabase

from app.core.config import Settings
from app.db.repositories import (
    AuthSessionRepository,
    AuthTokenRepository,
    InteractionRepository,
    ProfileRepository,
    SessionMetadataRepository,
    SessionRepository,
    UserRepository,
)


class Database:
    def __init__(self, settings: Settings) -> None:
        self.client: AsyncMongoClient[dict[str, object]] = AsyncMongoClient(
            settings.mongodb_uri, serverSelectionTimeoutMS=1_500
        )
        self.db: AsyncDatabase[dict[str, object]] = self.client[settings.mongodb_database]

    async def ping(self) -> bool:
        try:
            await self.client.admin.command("ping")
            return True
        except Exception:
            return False

    async def close(self) -> None:
        await self.client.close()

    async def ensure_indexes(
        self, settings: Settings
    ) -> tuple[
        ProfileRepository,
        SessionRepository,
        SessionMetadataRepository,
        InteractionRepository,
    ]:
        profiles = ProfileRepository(self.db)
        sessions = SessionRepository(self.db, settings.session_max_age_seconds)
        metadata = SessionMetadataRepository(self.db)
        interactions = InteractionRepository(self.db)
        await profiles.ensure_indexes()
        await sessions.ensure_indexes()
        await metadata.ensure_indexes()
        await interactions.ensure_indexes()
        return profiles, sessions, metadata, interactions

    async def ensure_auth_indexes(
        self, settings: Settings
    ) -> tuple[UserRepository, AuthSessionRepository, AuthTokenRepository]:
        users = UserRepository(self.db)
        auth_sessions = AuthSessionRepository(self.db, settings.refresh_token_max_age_seconds)
        auth_tokens = AuthTokenRepository(self.db)
        await users.ensure_indexes()
        await auth_sessions.ensure_indexes()
        await auth_tokens.ensure_indexes()
        return users, auth_sessions, auth_tokens
