from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import uuid4

from pymongo import ASCENDING, ReturnDocument
from pymongo.asynchronous.database import AsyncDatabase
from pymongo.errors import DuplicateKeyError

from app.models.auth import AuthSession, AuthToken, User
from app.models.profile import Profile


class ProfileRepository:
    def __init__(self, db: AsyncDatabase[dict[str, Any]]) -> None:
        self.collection = db.profiles

    async def ensure_indexes(self) -> None:
        await self.collection.create_index("user_code_digest", unique=True)

    async def access(self, digest: str) -> Profile:
        now = datetime.now(UTC)
        document = await self.collection.find_one_and_update(
            {"user_code_digest": digest},
            {
                "$setOnInsert": {
                    "_id": uuid4().hex,
                    "user_code_digest": digest,
                    "age_confirmed": None,
                    "country_code": None,
                    "created_at": now,
                    "onboarding_complete": False,
                },
                "$set": {"updated_at": now, "last_opened_at": now},
                "$inc": {"session_count": 1},
            },
            upsert=True,
            return_document=ReturnDocument.AFTER,
        )
        if document is None:
            raise RuntimeError("Profile access operation returned no document")
        return self._profile(document)

    async def get(self, profile_id: str) -> Profile | None:
        document = await self.collection.find_one({"_id": profile_id})
        return self._profile(document) if document else None

    async def create_account_profile(self, account_id: str) -> Profile:
        now = datetime.now(UTC)
        profile_id = uuid4().hex
        document = {
            "_id": profile_id,
            "user_code_digest": f"account:{account_id}",
            "age_confirmed": None,
            "country_code": None,
            "created_at": now,
            "updated_at": now,
            "last_opened_at": now,
            "session_count": 1,
            "onboarding_complete": False,
        }
        await self.collection.insert_one(document)
        return self._profile(document)

    async def update(self, profile_id: str, values: dict[str, object]) -> Profile | None:
        values["updated_at"] = datetime.now(UTC)
        document = await self.collection.find_one_and_update(
            {"_id": profile_id}, {"$set": values}, return_document=ReturnDocument.AFTER
        )
        return self._profile(document) if document else None

    @staticmethod
    def _profile(document: dict[str, Any]) -> Profile:
        return Profile(id=str(document["_id"]), **{k: v for k, v in document.items() if k != "_id"})


class SessionRepository:
    def __init__(self, db: AsyncDatabase[dict[str, Any]], max_age_seconds: int) -> None:
        self.collection = db.sessions
        self.max_age_seconds = max_age_seconds

    async def ensure_indexes(self) -> None:
        await self.collection.create_index([("expires_at", ASCENDING)], expireAfterSeconds=0)

    async def create(self, profile_id: str) -> str:
        session_id = uuid4().hex + uuid4().hex
        await self.collection.insert_one(
            {
                "_id": session_id,
                "profile_id": profile_id,
                "created_at": datetime.now(UTC),
                "expires_at": datetime.now(UTC) + timedelta(seconds=self.max_age_seconds),
            }
        )
        return session_id

    async def profile_id_for(self, session_id: str) -> str | None:
        document = await self.collection.find_one(
            {"_id": session_id, "expires_at": {"$gt": datetime.now(UTC)}}
        )
        value = document.get("profile_id") if document else None
        return value if isinstance(value, str) else None

    async def delete(self, session_id: str) -> None:
        await self.collection.delete_one({"_id": session_id})


class SessionMetadataRepository:
    def __init__(self, db: AsyncDatabase[dict[str, Any]]) -> None:
        self.collection = db.session_metadata

    async def ensure_indexes(self) -> None:
        await self.collection.create_index([("profile_id", ASCENDING), ("created_at", ASCENDING)])
        await self.collection.create_index(
            [
                ("profile_id", ASCENDING),
                ("kind", ASCENDING),
                ("payload.session_id", ASCENDING),
                ("payload.task_id", ASCENDING),
                ("payload.source", ASCENDING),
            ],
            unique=True,
            partialFilterExpression={"kind": "vault_entry"},
        )

    async def create(
        self,
        profile_id: str,
        mode: str,
        completed_task_count: int,
        skipped_task_count: int,
    ) -> None:
        await self.collection.insert_one(
            {
                "_id": uuid4().hex,
                "profile_id": profile_id,
                "mode": mode,
                "created_at": datetime.now(UTC),
                "completed_task_count": completed_task_count,
                "skipped_task_count": skipped_task_count,
            }
        )

    async def recent(self, profile_id: str, limit: int = 10) -> list[dict[str, Any]]:
        cursor = (
            self.collection.find({"profile_id": profile_id})
            .sort("created_at", -1)
            .limit(max(1, min(limit, 10)))
        )
        return [document async for document in cursor]


class InteractionRepository:
    """Stores intervention metadata and generated response documents."""

    def __init__(self, db: AsyncDatabase[dict[str, Any]]) -> None:
        self.collection = db.interactions

    async def ensure_indexes(self) -> None:
        await self.collection.create_index([("profile_id", ASCENDING), ("created_at", ASCENDING)])
        await self.collection.create_index(
            [("profile_id", ASCENDING), ("kind", ASCENDING), ("sequence_id", ASCENDING)]
        )
        await self.collection.create_index(
            [
                ("profile_id", ASCENDING),
                ("kind", ASCENDING),
                ("status", ASCENDING),
                ("generated_at", ASCENDING),
            ]
        )
        await self.collection.create_index(
            [("kind", ASCENDING), ("expires_at", ASCENDING)]
        )
        await self.collection.create_index(
            [
                ("profile_id", ASCENDING),
                ("kind", ASCENDING),
                ("client_request_id", ASCENDING),
            ],
            unique=True,
            partialFilterExpression={"kind": "sable_sequence_v1"},
        )
        await self.collection.create_index(
            [
                ("profile_id", ASCENDING),
                ("kind", ASCENDING),
                ("sequence_id", ASCENDING),
                ("action_id", ASCENDING),
            ],
            unique=True,
            partialFilterExpression={"kind": "sable_task_v1"},
        )
        await self.collection.create_index(
            [("kind", ASCENDING), ("matched_preference_ids", ASCENDING)]
        )

    async def record(self, profile_id: str, kind: str, payload: dict[str, Any]) -> None:
        await self.collection.insert_one(
            {
                "_id": uuid4().hex,
                "profile_id": profile_id,
                "kind": kind,
                "created_at": datetime.now(UTC),
                "payload": payload,
            }
        )

    async def recent(
        self,
        profile_id: str,
        limit: int = 10,
        kind: str | None = None,
    ) -> list[dict[str, Any]]:
        query = {"profile_id": profile_id}
        if kind is not None:
            query["kind"] = kind
        cursor = self.collection.find(query).sort("created_at", -1).limit(max(1, min(limit, 10)))
        return [document async for document in cursor]

    async def create_sable_sequence(
        self,
        profile_id: str,
        response: dict[str, Any],
        context: dict[str, Any],
        model: str,
        client_request_id: str | None,
        replacement_for_sequence_id: str | None = None,
        replacement_for_action_id: str | None = None,
        replacement_stage: str | None = None,
    ) -> dict[str, Any]:
        """Persist the sequence and immutable generated task records before delivery."""
        sequence_id = str(response["sequence_id"])
        session_id = str(response["session_id"])
        generated_at_value = response.get("generated_at")
        generated_at = (
            datetime.fromisoformat(generated_at_value)
            if isinstance(generated_at_value, str)
            else datetime.now(UTC)
        )
        if generated_at.tzinfo is None:
            generated_at = generated_at.replace(tzinfo=UTC)
        positive_line_generated_at_value = response.get("positive_line_generated_at")
        positive_line_generated_at = (
            datetime.fromisoformat(positive_line_generated_at_value)
            if isinstance(positive_line_generated_at_value, str)
            else generated_at
        )
        if positive_line_generated_at.tzinfo is None:
            positive_line_generated_at = positive_line_generated_at.replace(tzinfo=UTC)
        now = datetime.now(UTC)
        session_context = context.get("session", {}) if isinstance(context, dict) else {}
        profile_context = context.get("profile", {}) if isinstance(context, dict) else {}
        additional_context = {
            "location_id": session_context.get("location_id"),
            "custom_location_label": session_context.get("custom_location_label"),
            "social_setting_id": session_context.get("social_setting_id"),
            "privacy": context.get("privacy") if isinstance(context, dict) else None,
            "transport_state": (
                context.get("transport_state") if isinstance(context, dict) else None
            ),
            "responsibility_selection_id": session_context.get(
                "responsibility_selection_id"
            ),
            "next_responsibility": session_context.get("next_responsibility"),
        }
        document: dict[str, Any] = {
            "_id": sequence_id,
            "kind": "sable_sequence_v1",
            "profile_id": profile_id,
            "session_id": session_id,
            "sequence_id": sequence_id,
            "sequence_signature": response.get("sequence_signature"),
            "positive_line": response.get("positive_line"),
            "positive_line_source": response.get("positive_line_source"),
            "positive_line_generated_at": positive_line_generated_at,
            "client_request_id": client_request_id or f"server:{sequence_id}",
            "status": "persisting",
            "selected_moment": session_context.get("crisis_type_id"),
            "original_input": session_context.get("pain_text"),
            "additional_context": additional_context,
            "selected_positive_preferences": profile_context.get(
                "selected_positive_preferences", []
            ),
            "selected_context": profile_context.get("selected_context", []),
            "selected_exclusion_ids": profile_context.get("selected_exclusion_ids", []),
            "hard_limits": profile_context.get("hard_limits", []),
            "writing_preference": profile_context.get("preferred_writing_surface"),
            "preferred_duration": profile_context.get("preferred_duration", {}),
            "request_context": context,
            "note": response.get("note"),
            "safety": response.get("safety"),
            "model": model,
            "model_version": response.get("model_version") or model,
            "prompt_version": response.get("prompt_version"),
            "generation_source": response.get("generation_source"),
            "sequence_version": 1,
            "server_validation_result": "passed",
            "action_ids": [str(task["action_id"]) for task in response.get("tasks", [])],
            "replacement_for_sequence_id": replacement_for_sequence_id,
            "replacement_for_action_id": replacement_for_action_id,
            "generated_at": generated_at,
            "first_opened_at": generated_at,
            "last_opened_at": generated_at,
            "saved_at": None,
            "closed_at": None,
            "superseded_at": None,
            "expired_at": None,
            "expires_at": generated_at + timedelta(minutes=60),
            "created_at": now,
            "updated_at": now,
        }
        try:
            await self.collection.insert_one(document)
        except DuplicateKeyError:
            existing = await self.get_sable_sequence_by_request(
                profile_id, document["client_request_id"]
            )
            if existing is None:
                raise
            return existing

        tasks: list[dict[str, Any]] = []
        for order, task in enumerate(response.get("tasks", [])):
            action_id = str(task["action_id"])
            replacement_action = (
                replacement_for_action_id
                if replacement_for_action_id and task.get("stage") == replacement_stage
                else None
            )
            tasks.append(
                {
                    "_id": f"task:{sequence_id}:{action_id}",
                    "kind": "sable_task_v1",
                    "profile_id": profile_id,
                    "session_id": session_id,
                    "sequence_id": sequence_id,
                    "action_id": action_id,
                    "stage": task.get("stage"),
                    "instruction": task.get("instruction"),
                    "done_when": task.get("done_when"),
                    "estimated_seconds": task.get("estimated_duration_seconds"),
                    "matched_preference_ids": list(
                        dict.fromkeys(task.get("matched_preference_ids", []))
                    ),
                    "task_family_id": task.get("task_family_id"),
                    "writing": task.get("writing", {}),
                    "observable_completion": task.get("observable_completion", True),
                    "status": "pending",
                    "generated_at": generated_at,
                    "completed_at": None,
                    "rejected_at": None,
                    "replacement_for_action_id": replacement_action,
                    "model": model,
                    "prompt_version": response.get("prompt_version"),
                    "sequence_version": 1,
                    "server_validation_result": "passed",
                    "task_order": order,
                    "created_at": now,
                    "updated_at": now,
                }
            )
        try:
            if tasks:
                await self.collection.insert_many(tasks, ordered=True)
            await self.collection.update_one(
                {"_id": sequence_id, "profile_id": profile_id, "kind": "sable_sequence_v1"},
                {"$set": {"status": "generated", "updated_at": datetime.now(UTC)}},
            )
        except Exception:
            await self.collection.delete_many(
                {"profile_id": profile_id, "kind": "sable_task_v1", "sequence_id": sequence_id}
            )
            await self.collection.delete_one(
                {"_id": sequence_id, "profile_id": profile_id, "kind": "sable_sequence_v1"}
            )
            raise
        stored = await self.get_sable_sequence(profile_id, sequence_id)
        if stored is None:
            raise RuntimeError("Persisted Sable sequence could not be reloaded")
        return stored

    async def get_sable_sequence_by_request(
        self, profile_id: str, client_request_id: str
    ) -> dict[str, Any] | None:
        document = await self.collection.find_one(
            {
                "profile_id": profile_id,
                "kind": "sable_sequence_v1",
                "client_request_id": client_request_id,
                "status": {"$ne": "persisting"},
            }
        )
        return document if isinstance(document, dict) else None

    async def get_sable_sequence(
        self, profile_id: str, sequence_id: str
    ) -> dict[str, Any] | None:
        document = await self.collection.find_one(
            {"_id": sequence_id, "profile_id": profile_id, "kind": "sable_sequence_v1"}
        )
        return document if isinstance(document, dict) else None

    async def get_sable_replacement(
        self, profile_id: str, sequence_id: str, action_id: str
    ) -> dict[str, Any] | None:
        document = await self.collection.find_one(
            {
                "profile_id": profile_id,
                "kind": "sable_sequence_v1",
                "replacement_for_sequence_id": sequence_id,
                "replacement_for_action_id": action_id,
                "status": {"$ne": "persisting"},
            }
        )
        return document if isinstance(document, dict) else None

    async def list_sable_tasks(
        self, profile_id: str, sequence_id: str
    ) -> list[dict[str, Any]]:
        cursor = self.collection.find(
            {"profile_id": profile_id, "kind": "sable_task_v1", "sequence_id": sequence_id}
        ).sort("task_order", ASCENDING)
        return [document async for document in cursor]

    async def expire_untouched_sable_sequences(self, profile_id: str) -> int:
        now = datetime.now(UTC)
        result = await self.collection.update_many(
            {
                "profile_id": profile_id,
                "kind": "sable_sequence_v1",
                "status": "generated",
                "expires_at": {"$lte": now},
            },
            {"$set": {"status": "expired", "expired_at": now, "updated_at": now}},
        )
        return int(result.modified_count)

    async def get_current_sable_sequence(self, profile_id: str) -> dict[str, Any] | None:
        await self.expire_untouched_sable_sequences(profile_id)
        document = await self.collection.find_one(
            {
                "profile_id": profile_id,
                "kind": "sable_sequence_v1",
                "status": {"$in": ["generated", "active"]},
            },
            sort=[("generated_at", -1)],
        )
        return document if isinstance(document, dict) else None

    async def update_sable_task_status(
        self,
        profile_id: str,
        sequence_id: str,
        action_id: str,
        status_value: str,
    ) -> dict[str, Any] | None:
        if status_value not in {"pending", "completed", "rejected"}:
            return None
        now = datetime.now(UTC)
        source_status = "completed" if status_value == "pending" else "pending"
        updates: dict[str, Any] = {
            "status": status_value,
            "updated_at": now,
        }
        if status_value == "pending":
            updates["completed_at"] = None
        else:
            updates[f"{status_value}_at"] = now
        result = await self.collection.find_one_and_update(
            {
                "profile_id": profile_id,
                "kind": "sable_task_v1",
                "sequence_id": sequence_id,
                "action_id": action_id,
                "status": source_status,
            },
            {"$set": updates},
            return_document=ReturnDocument.AFTER,
        )
        if result is None:
            result = await self.collection.find_one(
                {
                    "profile_id": profile_id,
                    "kind": "sable_task_v1",
                    "sequence_id": sequence_id,
                    "action_id": action_id,
                }
            )
        if not isinstance(result, dict) or result.get("status") != status_value:
            return None
        await self.collection.update_one(
            {
                "_id": sequence_id,
                "profile_id": profile_id,
                "kind": "sable_sequence_v1",
                "status": {"$in": ["generated", "active"]},
            },
            {"$set": {"status": "active", "updated_at": now}},
        )
        return result

    async def mark_sable_sequence_status(
        self, profile_id: str, sequence_id: str, status_value: str
    ) -> dict[str, Any] | None:
        field_by_status = {
            "saved": "saved_at",
            "closed": "closed_at",
            "superseded": "superseded_at",
        }
        if status_value not in field_by_status:
            return None
        existing = await self.get_sable_sequence(profile_id, sequence_id)
        if existing is None:
            return None
        if existing.get("status") == status_value:
            return existing
        allowed_from = {"generated", "active"}
        if status_value in {"closed", "superseded"}:
            allowed_from.add("saved")
        if existing.get("status") not in allowed_from:
            return None
        now = datetime.now(UTC)
        document = await self.collection.find_one_and_update(
            {
                "_id": sequence_id,
                "profile_id": profile_id,
                "kind": "sable_sequence_v1",
                "status": {"$in": list(allowed_from)},
            },
            {
                "$set": {
                    "status": status_value,
                    field_by_status[status_value]: now,
                    "updated_at": now,
                }
            },
            return_document=ReturnDocument.AFTER,
        )
        return document if isinstance(document, dict) else None

    async def touch_sable_sequence_opened(
        self, profile_id: str, sequence_id: str
    ) -> dict[str, Any] | None:
        now = datetime.now(UTC)
        document = await self.collection.find_one_and_update(
            {"_id": sequence_id, "profile_id": profile_id, "kind": "sable_sequence_v1"},
            {"$set": {"last_opened_at": now, "updated_at": now}},
            return_document=ReturnDocument.AFTER,
        )
        return document if isinstance(document, dict) else None

    async def save_sable_vault_entry(
        self,
        profile_id: str,
        sequence_id: str,
        action_id: str,
        content: str,
    ) -> dict[str, Any] | None:
        task = await self.collection.find_one(
            {
                "profile_id": profile_id,
                "kind": "sable_task_v1",
                "sequence_id": sequence_id,
                "action_id": action_id,
            }
        )
        if not task:
            return None
        now = datetime.now(UTC)
        entry_id = f"sable-vault:{sequence_id}:{action_id}"
        await self.collection.update_one(
            {"_id": entry_id, "profile_id": profile_id, "kind": "sable_vault_entry_v1"},
            {
                "$set": {"content": content, "updated_at": now},
                "$setOnInsert": {
                    "_id": entry_id,
                    "kind": "sable_vault_entry_v1",
                    "profile_id": profile_id,
                    "sequence_id": sequence_id,
                    "action_id": action_id,
                    "created_at": now,
                },
            },
            upsert=True,
        )
        return {"vault_entry_id": entry_id, "saved_at": now}

    async def delete_sable_vault_entry(
        self,
        profile_id: str,
        sequence_id: str,
        action_id: str,
    ) -> bool:
        result = await self.collection.delete_one(
            {
                "profile_id": profile_id,
                "kind": "sable_vault_entry_v1",
                "sequence_id": sequence_id,
                "action_id": action_id,
            }
        )
        return result.deleted_count > 0

    async def delete_sable_vault(self, profile_id: str) -> int:
        result = await self.collection.delete_many(
            {"profile_id": profile_id, "kind": "sable_vault_entry_v1"}
        )
        return int(result.deleted_count)

    async def preference_effectiveness(self, profile_id: str) -> list[dict[str, Any]]:
        plan_cursor = self.collection.find(
            {
                "profile_id": profile_id,
                "kind": "sable_sequence_v1",
                "status": {"$ne": "expired"},
            }
        )
        plan_ids: set[str] = set()
        meanings: dict[str, str] = {}
        async for plan in plan_cursor:
            plan_ids.add(str(plan.get("sequence_id")))
            for item in plan.get("selected_positive_preferences", []):
                if isinstance(item, dict) and isinstance(item.get("id"), str):
                    meanings[item["id"]] = str(item.get("meaning", item["id"]))
        if not plan_ids:
            return []
        counts: dict[str, dict[str, int]] = {}
        task_cursor = self.collection.find(
            {
                "profile_id": profile_id,
                "kind": "sable_task_v1",
                "sequence_id": {"$in": list(plan_ids)},
            }
        )
        async for task in task_cursor:
            for preference_id in set(task.get("matched_preference_ids", [])):
                values = counts.setdefault(
                    str(preference_id), {"suggested": 0, "completed": 0, "rejected": 0}
                )
                values["suggested"] += 1
                if task.get("completed_at") is not None:
                    values["completed"] += 1
                if task.get("rejected_at") is not None:
                    values["rejected"] += 1
        return [
            {
                "preference_id": preference_id,
                "meaning": meanings.get(preference_id, preference_id),
                "suggested_count": values["suggested"],
                "completed_count": values["completed"],
                "rejected_count": values["rejected"],
            }
            for preference_id, values in sorted(counts.items())
        ]

    async def delete_sable_sequence(self, profile_id: str, sequence_id: str) -> bool:
        result = await self.collection.delete_one(
            {"_id": sequence_id, "profile_id": profile_id, "kind": "sable_sequence_v1"}
        )
        if result.deleted_count:
            await self.collection.delete_many(
                {
                    "profile_id": profile_id,
                    "sequence_id": sequence_id,
                    "kind": {"$in": ["sable_task_v1", "sable_vault_entry_v1"]},
                }
            )
            await self.collection.delete_many(
                {
                    "profile_id": profile_id,
                    "kind": "sable_task_feedback",
                    "payload.sequence_id": sequence_id,
                }
            )
        return result.deleted_count > 0

    async def delete_sable_data(self, profile_id: str) -> int:
        result = await self.collection.delete_many(
            {
                "profile_id": profile_id,
                "kind": {
                    "$in": [
                        "sable_sequence_v1",
                        "sable_task_v1",
                        "sable_vault_entry_v1",
                        "sable_safety_hold_v1",
                        "sable_task_feedback",
                        "intervention_session",
                        "vault_entry",
                    ]
                },
            }
        )
        return int(result.deleted_count)

    async def create_intervention_session(
        self,
        profile_id: str,
        session_id: str,
        response: dict[str, Any],
        request_context: dict[str, Any] | None = None,
    ) -> None:
        await self.collection.insert_one(
            {
                "_id": session_id,
                "profile_id": profile_id,
                "kind": "intervention_session",
                "created_at": datetime.now(UTC),
                "payload": {
                    "response": response,
                    "request_context": request_context or {},
                    "task_statuses": {
                        str(task["task_id"]): "pending"
                        for task in response.get("tasks", [])
                        if isinstance(task, dict) and isinstance(task.get("task_id"), str)
                    },
                    "task_completed": {
                        str(task["task_id"]): False
                        for task in response.get("tasks", [])
                        if isinstance(task, dict) and isinstance(task.get("task_id"), str)
                    },
                },
            }
        )

    async def create_pending_intervention_session(
        self,
        profile_id: str,
        session_id: str,
        request_context: dict[str, Any],
    ) -> None:
        await self.collection.insert_one(
            {
                "_id": session_id,
                "profile_id": profile_id,
                "kind": "intervention_session",
                "created_at": datetime.now(UTC),
                "updated_at": datetime.now(UTC),
                "payload": {
                    "status": "processing",
                    "request_context": request_context,
                    "task_statuses": {},
                    "task_completed": {},
                },
            }
        )

    async def mark_intervention_ready(
        self,
        profile_id: str,
        session_id: str,
        response: dict[str, Any],
        generation_metadata: dict[str, Any],
    ) -> bool:
        task_statuses = {
            str(task["task_id"]): "pending"
            for task in response.get("tasks", [])
            if isinstance(task, dict) and isinstance(task.get("task_id"), str)
        }
        task_completed = {task_id: False for task_id in task_statuses}
        now = datetime.now(UTC)
        result = await self.collection.update_one(
            {"_id": session_id, "profile_id": profile_id, "kind": "intervention_session"},
            {
                "$set": {
                    "payload.status": "ready",
                    "payload.response": response,
                    "payload.generation": generation_metadata,
                    "payload.tasks_ready_at": now,
                    "payload.task_statuses": task_statuses,
                    "payload.task_completed": task_completed,
                    "payload.request_context.timer_started_at": generation_metadata.get(
                        "timer_started_at"
                    ),
                    "payload.request_context.timer_duration_seconds": generation_metadata.get(
                        "timer_duration_seconds"
                    ),
                    "updated_at": now,
                }
            },
        )
        return result.modified_count > 0

    async def mark_intervention_status(
        self,
        profile_id: str,
        session_id: str,
        status_value: str,
        detail: str | None = None,
    ) -> bool:
        now = datetime.now(UTC)
        values: dict[str, Any] = {
            "payload.status": status_value,
            "updated_at": now,
        }
        if detail is not None:
            values["payload.detail"] = detail
        result = await self.collection.update_one(
            {"_id": session_id, "profile_id": profile_id, "kind": "intervention_session"},
            {"$set": values},
        )
        return result.modified_count > 0

    async def record_tasks_opened(
        self,
        profile_id: str,
        session_id: str,
        opened_at: datetime,
        delay_elapsed_seconds: int,
    ) -> bool:
        result = await self.collection.update_one(
            {"_id": session_id, "profile_id": profile_id, "kind": "intervention_session"},
            {
                "$set": {
                    "payload.status": "tasks_visible",
                    "payload.tasks_opened_at": opened_at,
                    "payload.delay_elapsed_seconds": delay_elapsed_seconds,
                    "updated_at": datetime.now(UTC),
                }
            },
        )
        return result.modified_count > 0

    async def finish_intervention_session(
        self,
        profile_id: str,
        session_id: str,
        delay_elapsed_seconds: int,
    ) -> bool:
        result = await self.collection.update_one(
            {"_id": session_id, "profile_id": profile_id, "kind": "intervention_session"},
            {
                "$set": {
                    "payload.status": "completed",
                    "payload.delay_elapsed_seconds": delay_elapsed_seconds,
                    "payload.completed_at": datetime.now(UTC),
                    "updated_at": datetime.now(UTC),
                }
            },
        )
        return result.modified_count > 0

    async def update_task_status(
        self,
        profile_id: str,
        session_id: str,
        task_id: str,
        status_value: str,
        entry: str | None = None,
    ) -> bool:
        completed = status_value == "completed"
        update: dict[str, Any] = {
            "$set": {
                f"payload.task_statuses.{task_id}": status_value,
                f"payload.task_completed.{task_id}": completed,
                "updated_at": datetime.now(UTC),
            }
        }
        if entry is not None:
            update["$set"][f"payload.task_entries.{task_id}"] = entry
        result = await self.collection.update_one(
            {
                "_id": session_id,
                "profile_id": profile_id,
                "kind": "intervention_session",
                f"payload.task_statuses.{task_id}": {"$exists": True},
            },
            update,
        )
        return result.modified_count > 0

    async def replace_task(
        self,
        profile_id: str,
        session_id: str,
        task_id: str,
        replacement: dict[str, Any],
    ) -> bool:
        document = await self.get_intervention_session(profile_id, session_id)
        if not document:
            return False
        payload = document.get("payload", {})
        response = payload.get("response", {}) if isinstance(payload, dict) else {}
        tasks = response.get("tasks", []) if isinstance(response, dict) else []
        if not isinstance(tasks, list):
            return False
        replaced = False
        next_tasks: list[Any] = []
        for task in tasks:
            if (
                isinstance(task, dict)
                and task.get("task_id") == task_id
                and payload.get("task_statuses", {}).get(task_id) != "completed"
            ):
                next_tasks.append(replacement)
                replaced = True
            else:
                next_tasks.append(task)
        if not replaced:
            return False
        replacement_id = str(replacement["task_id"])
        result = await self.collection.update_one(
            {"_id": session_id, "profile_id": profile_id, "kind": "intervention_session"},
            {
                "$set": {
                    "payload.response.tasks": next_tasks,
                    f"payload.task_statuses.{replacement_id}": "pending",
                    f"payload.task_completed.{replacement_id}": False,
                    "updated_at": datetime.now(UTC),
                },
                "$unset": {
                    f"payload.task_statuses.{task_id}": "",
                    f"payload.task_completed.{task_id}": "",
                    f"payload.task_entries.{task_id}": "",
                    f"payload.vault_entries_by_task.{task_id}": "",
                },
            },
        )
        return result.modified_count > 0

    async def save_task_writing_to_vault(
        self,
        profile_id: str,
        session_id: str,
        task_id: str,
        content: str,
        source: str,
        client_timestamp: datetime,
    ) -> dict[str, Any] | None:
        document = await self.get_intervention_session(profile_id, session_id)
        if not document:
            return None
        payload = document.get("payload", {})
        task_statuses = (
            payload.get("task_statuses", {})
            if isinstance(payload, dict) and isinstance(payload.get("task_statuses"), dict)
            else {}
        )
        if task_id not in task_statuses:
            return None
        existing = (
            payload.get("vault_entries_by_task", {}).get(task_id)
            if isinstance(payload, dict) and isinstance(payload.get("vault_entries_by_task"), dict)
            else None
        )
        now = datetime.now(UTC)
        if isinstance(existing, str):
            await self.collection.update_one(
                {"_id": session_id, "profile_id": profile_id, "kind": "intervention_session"},
                {
                    "$set": {
                        f"payload.task_entries.{task_id}": content,
                        f"payload.task_statuses.{task_id}": "completed",
                        f"payload.task_completed.{task_id}": True,
                        "updated_at": now,
                    }
                },
            )
            return {"vault_entry_id": existing, "task_completed": True, "saved_at": now}

        vault_entry_id = uuid4().hex
        vault_document = {
            "_id": vault_entry_id,
            "profile_id": profile_id,
            "kind": "vault_entry",
            "created_at": now,
            "updated_at": now,
            "payload": {
                "session_id": session_id,
                "task_id": task_id,
                "content": content,
                "source": source,
                "client_timestamp": client_timestamp,
                "saved_at": now,
            },
        }
        try:
            await self.collection.insert_one(vault_document)
        except DuplicateKeyError:
            existing_document = await self.collection.find_one(
                {
                    "profile_id": profile_id,
                    "kind": "vault_entry",
                    "payload.session_id": session_id,
                    "payload.task_id": task_id,
                    "payload.source": source,
                }
            )
            if not existing_document:
                return None
            vault_entry_id = str(existing_document.get("_id"))
        await self.collection.update_one(
            {"_id": session_id, "profile_id": profile_id, "kind": "intervention_session"},
            {
                "$set": {
                    f"payload.task_entries.{task_id}": content,
                    f"payload.vault_entries_by_task.{task_id}": vault_entry_id,
                    f"payload.task_statuses.{task_id}": "completed",
                    f"payload.task_completed.{task_id}": True,
                    "updated_at": now,
                }
            },
        )
        return {"vault_entry_id": vault_entry_id, "task_completed": True, "saved_at": now}

    async def get_intervention_session(
        self, profile_id: str, session_id: str
    ) -> dict[str, Any] | None:
        document = await self.collection.find_one(
            {"_id": session_id, "profile_id": profile_id, "kind": "intervention_session"}
        )
        return document if isinstance(document, dict) else None

    async def list_intervention_sessions(
        self,
        profile_id: str,
        limit: int = 1000,
    ) -> list[dict[str, Any]]:
        cursor = (
            self.collection.find({"profile_id": profile_id, "kind": "intervention_session"})
            .sort("created_at", -1)
            .limit(max(1, min(limit, 5000)))
        )
        return [document async for document in cursor]

    async def delete_intervention_session(self, profile_id: str, session_id: str) -> bool:
        result = await self.collection.delete_one(
            {"_id": session_id, "profile_id": profile_id, "kind": "intervention_session"}
        )
        return result.deleted_count > 0

    async def delete_intervention_sessions(self, profile_id: str) -> int:
        result = await self.collection.delete_many(
            {"profile_id": profile_id, "kind": "intervention_session"}
        )
        return int(result.deleted_count)


class DuplicateUserError(Exception):
    pass


class UserRepository:
    def __init__(self, db: AsyncDatabase[dict[str, Any]]) -> None:
        self.collection = db.users

    async def ensure_indexes(self) -> None:
        await self.collection.create_index("email_normalized", unique=True)
        await self.collection.create_index("profile_id", unique=True)

    async def create(
        self,
        email: str,
        email_normalized: str,
        password_hash: str,
        profile_id: str,
    ) -> User:
        now = datetime.now(UTC)
        document = {
            "_id": uuid4().hex,
            "email": email,
            "email_normalized": email_normalized,
            "password_hash": password_hash,
            "profile_id": profile_id,
            "role": "user",
            "email_verified": False,
            "created_at": now,
            "updated_at": now,
            "last_login_at": None,
            "disabled_at": None,
        }
        try:
            await self.collection.insert_one(document)
        except DuplicateKeyError as exc:
            raise DuplicateUserError from exc
        return self._user(document)

    async def get(self, user_id: str) -> User | None:
        document = await self.collection.find_one({"_id": user_id})
        return self._user(document) if document else None

    async def get_by_email(self, email_normalized: str) -> User | None:
        document = await self.collection.find_one({"email_normalized": email_normalized})
        return self._user(document) if document else None

    async def mark_verified(self, user_id: str) -> User | None:
        document = await self.collection.find_one_and_update(
            {"_id": user_id},
            {"$set": {"email_verified": True, "updated_at": datetime.now(UTC)}},
            return_document=ReturnDocument.AFTER,
        )
        return self._user(document) if document else None

    async def update_password(self, user_id: str, password_hash: str) -> User | None:
        document = await self.collection.find_one_and_update(
            {"_id": user_id},
            {"$set": {"password_hash": password_hash, "updated_at": datetime.now(UTC)}},
            return_document=ReturnDocument.AFTER,
        )
        return self._user(document) if document else None

    async def touch_login(self, user_id: str) -> User | None:
        now = datetime.now(UTC)
        document = await self.collection.find_one_and_update(
            {"_id": user_id},
            {"$set": {"last_login_at": now, "updated_at": now}},
            return_document=ReturnDocument.AFTER,
        )
        return self._user(document) if document else None

    @staticmethod
    def _user(document: dict[str, Any]) -> User:
        return User(id=str(document["_id"]), **{k: v for k, v in document.items() if k != "_id"})


class AuthSessionRepository:
    def __init__(self, db: AsyncDatabase[dict[str, Any]], max_age_seconds: int) -> None:
        self.collection = db.auth_sessions
        self.max_age_seconds = max_age_seconds

    async def ensure_indexes(self) -> None:
        await self.collection.create_index([("user_id", ASCENDING), ("created_at", ASCENDING)])
        await self.collection.create_index([("expires_at", ASCENDING)], expireAfterSeconds=0)

    async def create(
        self,
        user_id: str,
        refresh_token_hash: str,
        user_agent: str | None,
        ip_address: str | None,
    ) -> AuthSession:
        now = datetime.now(UTC)
        document = {
            "_id": uuid4().hex,
            "user_id": user_id,
            "refresh_token_hash": refresh_token_hash,
            "created_at": now,
            "updated_at": now,
            "expires_at": now + timedelta(seconds=self.max_age_seconds),
            "last_seen_at": now,
            "user_agent": user_agent,
            "ip_address": ip_address,
            "revoked_at": None,
        }
        await self.collection.insert_one(document)
        return self._session(document)

    async def get_active(self, session_id: str) -> AuthSession | None:
        document = await self.collection.find_one(
            {
                "_id": session_id,
                "expires_at": {"$gt": datetime.now(UTC)},
                "revoked_at": None,
            }
        )
        return self._session(document) if document else None

    async def rotate_refresh(
        self,
        session_id: str,
        old_refresh_token_hash: str,
        new_refresh_token_hash: str,
    ) -> AuthSession | None:
        now = datetime.now(UTC)
        document = await self.collection.find_one_and_update(
            {
                "_id": session_id,
                "refresh_token_hash": old_refresh_token_hash,
                "expires_at": {"$gt": now},
                "revoked_at": None,
            },
            {
                "$set": {
                    "refresh_token_hash": new_refresh_token_hash,
                    "updated_at": now,
                    "last_seen_at": now,
                }
            },
            return_document=ReturnDocument.AFTER,
        )
        return self._session(document) if document else None

    async def touch(self, session_id: str) -> None:
        await self.collection.update_one(
            {"_id": session_id, "revoked_at": None},
            {"$set": {"last_seen_at": datetime.now(UTC)}},
        )

    async def list_active(self, user_id: str) -> list[AuthSession]:
        cursor = self.collection.find(
            {
                "user_id": user_id,
                "expires_at": {"$gt": datetime.now(UTC)},
                "revoked_at": None,
            }
        ).sort("last_seen_at", -1)
        return [self._session(document) async for document in cursor]

    async def revoke(self, session_id: str, user_id: str | None = None) -> bool:
        query: dict[str, object] = {"_id": session_id, "revoked_at": None}
        if user_id is not None:
            query["user_id"] = user_id
        result = await self.collection.update_one(
            query,
            {"$set": {"revoked_at": datetime.now(UTC), "updated_at": datetime.now(UTC)}},
        )
        return result.modified_count > 0

    async def revoke_all(self, user_id: str, except_session_id: str | None = None) -> int:
        query: dict[str, object] = {"user_id": user_id, "revoked_at": None}
        if except_session_id is not None:
            query["_id"] = {"$ne": except_session_id}
        now = datetime.now(UTC)
        result = await self.collection.update_many(
            query,
            {"$set": {"revoked_at": now, "updated_at": now}},
        )
        return int(result.modified_count)

    @staticmethod
    def _session(document: dict[str, Any]) -> AuthSession:
        return AuthSession(
            id=str(document["_id"]), **{k: v for k, v in document.items() if k != "_id"}
        )


class AuthTokenRepository:
    def __init__(self, db: AsyncDatabase[dict[str, Any]]) -> None:
        self.collection = db.auth_tokens

    async def ensure_indexes(self) -> None:
        await self.collection.create_index("token_hash", unique=True)
        await self.collection.create_index([("user_id", ASCENDING), ("purpose", ASCENDING)])
        await self.collection.create_index([("expires_at", ASCENDING)], expireAfterSeconds=0)

    async def create(
        self,
        user_id: str,
        token_hash: str,
        purpose: str,
        expires_at: datetime,
    ) -> AuthToken:
        now = datetime.now(UTC)
        await self.collection.update_many(
            {"user_id": user_id, "purpose": purpose, "consumed_at": None},
            {"$set": {"consumed_at": now}},
        )
        document = {
            "_id": uuid4().hex,
            "user_id": user_id,
            "token_hash": token_hash,
            "purpose": purpose,
            "created_at": now,
            "expires_at": expires_at,
            "consumed_at": None,
        }
        await self.collection.insert_one(document)
        return self._token(document)

    async def consume(self, user_id: str, token_hash: str, purpose: str) -> AuthToken | None:
        document = await self.collection.find_one_and_update(
            {
                "user_id": user_id,
                "token_hash": token_hash,
                "purpose": purpose,
                "expires_at": {"$gt": datetime.now(UTC)},
                "consumed_at": None,
            },
            {"$set": {"consumed_at": datetime.now(UTC)}},
            return_document=ReturnDocument.AFTER,
        )
        return self._token(document) if document else None

    @staticmethod
    def _token(document: dict[str, Any]) -> AuthToken:
        return AuthToken(
            id=str(document["_id"]), **{k: v for k, v in document.items() if k != "_id"}
        )
