from datetime import UTC, datetime
from typing import Any

from app.db.repositories import ProfileRepository


class CapturingCollection:
    def __init__(self) -> None:
        self.update: dict[str, Any] | None = None

    async def find_one_and_update(
        self,
        _filter: dict[str, object],
        update: dict[str, Any],
        **_kwargs: object,
    ) -> dict[str, object]:
        self.update = update
        now = datetime.now(UTC)
        return {
            "_id": "profile-id",
            "user_code_digest": "digest",
            "age_confirmed": None,
            "country_code": None,
            "created_at": now,
            "updated_at": now,
            "last_opened_at": now,
            "onboarding_complete": False,
            "session_count": 1,
        }


class FakeDatabase:
    def __init__(self, collection: CapturingCollection) -> None:
        self.profiles = collection


async def test_profile_access_does_not_update_session_count_with_conflicting_operators() -> None:
    collection = CapturingCollection()
    repository = ProfileRepository(FakeDatabase(collection))  # type: ignore[arg-type]

    profile = await repository.access("digest")

    assert profile.session_count == 1
    assert collection.update is not None
    assert collection.update["$inc"]["session_count"] == 1
    assert "session_count" not in collection.update["$setOnInsert"]
