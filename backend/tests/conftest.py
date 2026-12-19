import os
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

# Tests must not inherit pilot/production middleware or external providers from
# a developer's active root .env file.
os.environ["APP_ENV"] = "test"
os.environ["LLM_MODE"] = "mock"

from app.db.client import Database
from app.db.repositories import DuplicateUserError
from app.main import app
from app.models.auth import AuthSession, AuthToken, User
from app.models.profile import Profile


class FakeProfileRepository:
    def __init__(self) -> None:
        self.by_digest: dict[str, Profile] = {}

    async def access(self, digest: str) -> Profile:
        existing = self.by_digest.get(digest)
        if existing:
            now = datetime.now(UTC)
            existing = existing.model_copy(
                update={
                    "last_opened_at": now,
                    "updated_at": now,
                    "session_count": existing.session_count + 1,
                }
            )
            self.by_digest[digest] = existing
            return existing
        profile = Profile.new(uuid4().hex, digest)
        self.by_digest[digest] = profile
        return profile

    async def create_account_profile(self, account_id: str) -> Profile:
        profile = Profile.new(uuid4().hex, f"account:{account_id}")
        self.by_digest[profile.user_code_digest] = profile
        return profile

    async def get(self, profile_id: str) -> Profile | None:
        return next((item for item in self.by_digest.values() if item.id == profile_id), None)

    async def update(self, profile_id: str, values: dict[str, object]) -> Profile | None:
        profile = await self.get(profile_id)
        if not profile:
            return None
        updated = profile.model_copy(update=values)
        self.by_digest[profile.user_code_digest] = updated
        return updated


class FakeSessionRepository:
    def __init__(self) -> None:
        self.sessions: dict[str, str] = {}

    async def create(self, profile_id: str) -> str:
        session_id = uuid4().hex
        self.sessions[session_id] = profile_id
        return session_id

    async def profile_id_for(self, session_id: str) -> str | None:
        return self.sessions.get(session_id)

    async def delete(self, session_id: str) -> None:
        self.sessions.pop(session_id, None)


class FakeSessionMetadataRepository:
    def __init__(self) -> None:
        self.documents: list[dict[str, object]] = []

    async def create(
        self,
        profile_id: str,
        mode: str,
        completed_task_count: int,
        skipped_task_count: int,
    ) -> None:
        self.documents.append(
            {
                "profile_id": profile_id,
                "mode": mode,
                "completed_task_count": completed_task_count,
                "skipped_task_count": skipped_task_count,
            }
        )

    async def recent(self, profile_id: str, limit: int = 10) -> list[dict[str, object]]:
        return [item for item in self.documents if item["profile_id"] == profile_id][:limit]


class FakeInteractionRepository:
    def __init__(self) -> None:
        self.documents: list[dict[str, object]] = []

    async def record(self, profile_id: str, kind: str, payload: dict[str, object]) -> None:
        self.documents.append(
            {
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
    ) -> list[dict[str, object]]:
        return [
            item
            for item in self.documents
            if item["profile_id"] == profile_id and (kind is None or item["kind"] == kind)
        ][:limit]

    async def create_sable_sequence(
        self,
        profile_id: str,
        response: dict[str, object],
        context: dict[str, object],
        model: str,
        client_request_id: str | None,
        replacement_for_sequence_id: str | None = None,
        replacement_for_action_id: str | None = None,
        replacement_stage: str | None = None,
    ) -> dict[str, object]:
        request_id = client_request_id or f"server:{response['sequence_id']}"
        existing = await self.get_sable_sequence_by_request(profile_id, request_id)
        if existing is not None:
            return existing
        generated_at = datetime.fromisoformat(str(response["generated_at"]))
        positive_line_generated_at = datetime.fromisoformat(
            str(response.get("positive_line_generated_at", response["generated_at"]))
        )
        session_context = context.get("session", {})
        profile_context = context.get("profile", {})
        assert isinstance(session_context, dict)
        assert isinstance(profile_context, dict)
        sequence = {
            "_id": response["sequence_id"],
            "kind": "sable_sequence_v1",
            "profile_id": profile_id,
            "session_id": response["session_id"],
            "sequence_id": response["sequence_id"],
            "sequence_signature": response["sequence_signature"],
            "positive_line": response["positive_line"],
            "positive_line_source": response["positive_line_source"],
            "positive_line_generated_at": positive_line_generated_at,
            "client_request_id": request_id,
            "status": "generated",
            "selected_moment": session_context.get("crisis_type_id"),
            "original_input": session_context.get("pain_text"),
            "additional_context": {
                "location_id": session_context.get("location_id"),
                "custom_location_label": session_context.get("custom_location_label"),
                "social_setting_id": session_context.get("social_setting_id"),
                "privacy": context.get("privacy"),
                "transport_state": context.get("transport_state"),
                "responsibility_selection_id": session_context.get(
                    "responsibility_selection_id"
                ),
                "next_responsibility": session_context.get("next_responsibility"),
            },
            "selected_positive_preferences": profile_context.get(
                "selected_positive_preferences", []
            ),
            "selected_context": profile_context.get("selected_context", []),
            "selected_exclusion_ids": profile_context.get("selected_exclusion_ids", []),
            "hard_limits": profile_context.get("hard_limits", []),
            "request_context": context,
            "safety": response.get("safety"),
            "note": response.get("note"),
            "model": model,
            "model_version": response.get("model_version", model),
            "prompt_version": response.get("prompt_version"),
            "generation_source": response.get("generation_source"),
            "sequence_version": 1,
            "generated_at": generated_at,
            "first_opened_at": generated_at,
            "last_opened_at": generated_at,
            "expires_at": generated_at + timedelta(minutes=60),
            "replacement_for_sequence_id": replacement_for_sequence_id,
            "replacement_for_action_id": replacement_for_action_id,
            "created_at": generated_at,
            "updated_at": generated_at,
        }
        self.documents.append(sequence)
        tasks = response.get("tasks", [])
        assert isinstance(tasks, list)
        for index, task in enumerate(tasks):
            assert isinstance(task, dict)
            self.documents.append(
                {
                    "_id": f"task:{response['sequence_id']}:{task['action_id']}",
                    "kind": "sable_task_v1",
                    "profile_id": profile_id,
                    "session_id": response["session_id"],
                    "sequence_id": response["sequence_id"],
                    "action_id": task["action_id"],
                    "stage": task["stage"],
                    "instruction": task["instruction"],
                    "done_when": task["done_when"],
                    "estimated_seconds": task["estimated_duration_seconds"],
                    "matched_preference_ids": task.get("matched_preference_ids", []),
                    "task_family_id": task["task_family_id"],
                    "writing": task.get("writing", {}),
                    "status": "pending",
                    "generated_at": generated_at,
                    "completed_at": None,
                    "rejected_at": None,
                    "replacement_for_action_id": replacement_for_action_id
                    if replacement_stage == task["stage"]
                    else None,
                    "task_order": index,
                    "created_at": generated_at,
                    "updated_at": generated_at,
                }
            )
        return sequence

    async def get_sable_sequence_by_request(
        self, profile_id: str, client_request_id: str
    ) -> dict[str, object] | None:
        return next(
            (
                item
                for item in self.documents
                if item.get("kind") == "sable_sequence_v1"
                and item.get("profile_id") == profile_id
                and item.get("client_request_id") == client_request_id
            ),
            None,
        )

    async def get_sable_sequence(
        self, profile_id: str, sequence_id: str
    ) -> dict[str, object] | None:
        return next(
            (
                item
                for item in self.documents
                if item.get("kind") == "sable_sequence_v1"
                and item.get("profile_id") == profile_id
                and item.get("sequence_id") == sequence_id
            ),
            None,
        )

    async def get_sable_replacement(
        self, profile_id: str, sequence_id: str, action_id: str
    ) -> dict[str, object] | None:
        return next(
            (
                item
                for item in self.documents
                if item.get("kind") == "sable_sequence_v1"
                and item.get("profile_id") == profile_id
                and item.get("replacement_for_sequence_id") == sequence_id
                and item.get("replacement_for_action_id") == action_id
            ),
            None,
        )

    async def list_sable_tasks(
        self, profile_id: str, sequence_id: str
    ) -> list[dict[str, object]]:
        return sorted(
            [
                item
                for item in self.documents
                if item.get("kind") == "sable_task_v1"
                and item.get("profile_id") == profile_id
                and item.get("sequence_id") == sequence_id
            ],
            key=lambda item: int(item.get("task_order", 0)),
        )

    async def expire_untouched_sable_sequences(self, profile_id: str) -> int:
        now = datetime.now(UTC)
        count = 0
        for item in self.documents:
            if (
                item.get("kind") == "sable_sequence_v1"
                and item.get("profile_id") == profile_id
                and item.get("status") == "generated"
                and isinstance(item.get("expires_at"), datetime)
                and item["expires_at"] <= now
            ):
                item["status"] = "expired"
                item["expired_at"] = now
                count += 1
        return count

    async def get_current_sable_sequence(
        self, profile_id: str
    ) -> dict[str, object] | None:
        await self.expire_untouched_sable_sequences(profile_id)
        values = [
            item
            for item in self.documents
            if item.get("kind") == "sable_sequence_v1"
            and item.get("profile_id") == profile_id
            and item.get("status") in {"generated", "active"}
        ]
        return max(values, key=lambda item: item["generated_at"]) if values else None

    async def update_sable_task_status(
        self,
        profile_id: str,
        sequence_id: str,
        action_id: str,
        status_value: str,
    ) -> dict[str, object] | None:
        task = next(
            (
                item
                for item in self.documents
                if item.get("kind") == "sable_task_v1"
                and item.get("profile_id") == profile_id
                and item.get("sequence_id") == sequence_id
                and item.get("action_id") == action_id
            ),
            None,
        )
        if task is None or status_value not in {"pending", "completed", "rejected"}:
            return None
        current_status = task.get("status")
        if current_status == status_value:
            return task
        expected_status = "completed" if status_value == "pending" else "pending"
        if current_status != expected_status:
            return None
        if current_status == expected_status:
            now = datetime.now(UTC)
            task["status"] = status_value
            if status_value == "pending":
                task["completed_at"] = None
            else:
                task[f"{status_value}_at"] = now
            task["updated_at"] = now
            sequence = await self.get_sable_sequence(profile_id, sequence_id)
            if sequence and sequence.get("status") in {"generated", "active"}:
                sequence["status"] = "active"
                sequence["updated_at"] = now
        return task

    async def mark_sable_sequence_status(
        self, profile_id: str, sequence_id: str, status_value: str
    ) -> dict[str, object] | None:
        sequence = await self.get_sable_sequence(profile_id, sequence_id)
        if sequence is None:
            return None
        if sequence.get("status") == status_value:
            return sequence
        allowed_from = {"generated", "active"}
        if status_value in {"closed", "superseded"}:
            allowed_from.add("saved")
        if sequence.get("status") not in allowed_from:
            return None
        now = datetime.now(UTC)
        sequence["status"] = status_value
        sequence[f"{status_value}_at"] = now
        sequence["updated_at"] = now
        return sequence

    async def touch_sable_sequence_opened(
        self, profile_id: str, sequence_id: str
    ) -> dict[str, object] | None:
        sequence = await self.get_sable_sequence(profile_id, sequence_id)
        if sequence is not None:
            sequence["last_opened_at"] = datetime.now(UTC)
        return sequence

    async def save_sable_vault_entry(
        self,
        profile_id: str,
        sequence_id: str,
        action_id: str,
        content: str,
    ) -> dict[str, object] | None:
        tasks = await self.list_sable_tasks(profile_id, sequence_id)
        if not any(item.get("action_id") == action_id for item in tasks):
            return None
        now = datetime.now(UTC)
        entry_id = f"sable-vault:{sequence_id}:{action_id}"
        existing = next((item for item in self.documents if item.get("_id") == entry_id), None)
        if existing:
            existing["content"] = content
            existing["updated_at"] = now
        else:
            self.documents.append(
                {
                    "_id": entry_id,
                    "kind": "sable_vault_entry_v1",
                    "profile_id": profile_id,
                    "sequence_id": sequence_id,
                    "action_id": action_id,
                    "content": content,
                    "created_at": now,
                    "updated_at": now,
                }
            )
        return {"vault_entry_id": entry_id, "saved_at": now}

    async def preference_effectiveness(self, profile_id: str) -> list[dict[str, object]]:
        valid_plans = {
            str(item["sequence_id"]): item
            for item in self.documents
            if item.get("kind") == "sable_sequence_v1"
            and item.get("profile_id") == profile_id
            and item.get("status") != "expired"
        }
        meanings = {
            str(value["id"]): str(value["meaning"])
            for plan in valid_plans.values()
            for value in plan.get("selected_positive_preferences", [])
            if isinstance(value, dict)
        }
        counts: dict[str, dict[str, int]] = {}
        for task in self.documents:
            if (
                task.get("kind") != "sable_task_v1"
                or str(task.get("sequence_id")) not in valid_plans
            ):
                continue
            for preference_id in set(task.get("matched_preference_ids", [])):
                value = counts.setdefault(
                    str(preference_id), {"suggested": 0, "completed": 0, "rejected": 0}
                )
                value["suggested"] += 1
                value["completed"] += int(task.get("completed_at") is not None)
                value["rejected"] += int(task.get("rejected_at") is not None)
        return [
            {
                "preference_id": key,
                "meaning": meanings.get(key, key),
                "suggested_count": value["suggested"],
                "completed_count": value["completed"],
                "rejected_count": value["rejected"],
            }
            for key, value in sorted(counts.items())
        ]

    async def delete_sable_vault_entry(
        self, profile_id: str, sequence_id: str, action_id: str
    ) -> bool:
        before = len(self.documents)
        self.documents = [
            item
            for item in self.documents
            if not (
                item.get("profile_id") == profile_id
                and item.get("kind") == "sable_vault_entry_v1"
                and item.get("sequence_id") == sequence_id
                and item.get("action_id") == action_id
            )
        ]
        return len(self.documents) < before

    async def delete_sable_vault(self, profile_id: str) -> int:
        before = len(self.documents)
        self.documents = [
            item
            for item in self.documents
            if not (
                item.get("profile_id") == profile_id
                and item.get("kind") == "sable_vault_entry_v1"
            )
        ]
        return before - len(self.documents)

    async def delete_sable_sequence(self, profile_id: str, sequence_id: str) -> bool:
        before = len(self.documents)
        self.documents = [
            item
            for item in self.documents
            if not (
                item.get("profile_id") == profile_id
                and (
                    item.get("sequence_id") == sequence_id
                    or item.get("_id") == sequence_id
                )
                and item.get("kind")
                in {
                    "sable_sequence_v1",
                    "sable_task_v1",
                    "sable_vault_entry_v1",
                    "sable_task_feedback",
                }
            )
        ]
        return len(self.documents) < before

    async def delete_sable_data(self, profile_id: str) -> int:
        before = len(self.documents)
        self.documents = [
            item
            for item in self.documents
            if not (
                item.get("profile_id") == profile_id
                and item.get("kind")
                in {
                    "sable_sequence_v1",
                    "sable_task_v1",
                    "sable_vault_entry_v1",
                    "sable_safety_hold_v1",
                    "sable_task_feedback",
                    "intervention_session",
                    "vault_entry",
                }
            )
        ]
        return before - len(self.documents)

    async def create_intervention_session(
        self,
        profile_id: str,
        session_id: str,
        response: dict[str, object],
        request_context: dict[str, object] | None = None,
    ) -> None:
        task_statuses = {}
        tasks = response.get("tasks")
        if isinstance(tasks, list):
            for task in tasks:
                if isinstance(task, dict) and isinstance(task.get("task_id"), str):
                    task_statuses[task["task_id"]] = "pending"
        self.documents.append(
            {
                "_id": session_id,
                "profile_id": profile_id,
                "kind": "intervention_session",
                "created_at": datetime.now(UTC),
                "payload": {
                    "response": response,
                    "request_context": request_context or {},
                    "task_statuses": task_statuses,
                },
            }
        )

    async def create_pending_intervention_session(
        self,
        profile_id: str,
        session_id: str,
        request_context: dict[str, object],
    ) -> None:
        self.documents.append(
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
                },
            }
        )

    async def mark_intervention_ready(
        self,
        profile_id: str,
        session_id: str,
        response: dict[str, object],
        generation_metadata: dict[str, object],
    ) -> bool:
        for document in self.documents:
            if document.get("_id") != session_id or document.get("profile_id") != profile_id:
                continue
            payload = document.get("payload")
            if not isinstance(payload, dict):
                continue
            task_statuses = {}
            tasks = response.get("tasks")
            if isinstance(tasks, list):
                for task in tasks:
                    if isinstance(task, dict) and isinstance(task.get("task_id"), str):
                        task_statuses[task["task_id"]] = "pending"
            request_context = payload.setdefault("request_context", {})
            if isinstance(request_context, dict):
                request_context["timer_started_at"] = generation_metadata.get("timer_started_at")
                request_context["timer_duration_seconds"] = generation_metadata.get(
                    "timer_duration_seconds"
                )
            payload["status"] = "ready"
            payload["response"] = response
            payload["generation"] = generation_metadata
            payload["tasks_ready_at"] = datetime.now(UTC)
            payload["task_statuses"] = task_statuses
            document["updated_at"] = datetime.now(UTC)
            return True
        return False

    async def mark_intervention_status(
        self,
        profile_id: str,
        session_id: str,
        status_value: str,
        detail: str | None = None,
    ) -> bool:
        for document in self.documents:
            if document.get("_id") != session_id or document.get("profile_id") != profile_id:
                continue
            payload = document.get("payload")
            if not isinstance(payload, dict):
                continue
            payload["status"] = status_value
            if detail is not None:
                payload["detail"] = detail
            document["updated_at"] = datetime.now(UTC)
            return True
        return False

    async def record_tasks_opened(
        self,
        profile_id: str,
        session_id: str,
        opened_at: datetime,
        delay_elapsed_seconds: int,
    ) -> bool:
        for document in self.documents:
            if document.get("_id") != session_id or document.get("profile_id") != profile_id:
                continue
            payload = document.get("payload")
            if not isinstance(payload, dict):
                continue
            payload["status"] = "tasks_visible"
            payload["tasks_opened_at"] = opened_at
            payload["delay_elapsed_seconds"] = delay_elapsed_seconds
            document["updated_at"] = datetime.now(UTC)
            return True
        return False

    async def save_decision(
        self,
        profile_id: str,
        session_id: str,
        task_answers: dict[str, str],
        message_sent: bool,
        delay_elapsed_seconds: int,
        completed_actions: list[dict[str, str]] | None = None,
        reconsider_at: str | None = None,
    ) -> bool:
        for document in self.documents:
            if document.get("_id") != session_id or document.get("profile_id") != profile_id:
                continue
            payload = document.get("payload")
            if not isinstance(payload, dict):
                continue
            payload["status"] = "completed"
            payload["task_answers"] = task_answers
            payload["message_sent"] = message_sent
            payload["delay_elapsed_seconds"] = delay_elapsed_seconds
            payload["completed_at"] = datetime.now(UTC)
            if completed_actions is not None:
                payload["completed_actions"] = completed_actions
            if reconsider_at is not None:
                payload["reconsider_at"] = reconsider_at
            document["updated_at"] = datetime.now(UTC)
            return True
        return False

    async def update_task_status(
        self,
        profile_id: str,
        session_id: str,
        task_id: str,
        status_value: str,
        entry: str | None = None,
    ) -> bool:
        for document in self.documents:
            if document.get("_id") != session_id or document.get("profile_id") != profile_id:
                continue
            payload = document.get("payload")
            if not isinstance(payload, dict):
                continue
            statuses = payload.get("task_statuses")
            if not isinstance(statuses, dict) or task_id not in statuses:
                continue
            statuses[task_id] = status_value
            if entry is not None:
                entries = payload.setdefault("task_entries", {})
                if isinstance(entries, dict):
                    entries[task_id] = entry
            return True
        return False

    async def get_intervention_session(
        self, profile_id: str, session_id: str
    ) -> dict[str, object] | None:
        return next(
            (
                item
                for item in self.documents
                if item.get("_id") == session_id
                and item.get("profile_id") == profile_id
                and item.get("kind") == "intervention_session"
            ),
            None,
        )


class FakeUserRepository:
    def __init__(self) -> None:
        self.users: dict[str, User] = {}

    async def create(
        self,
        email: str,
        email_normalized: str,
        password_hash: str,
        profile_id: str,
    ) -> User:
        if await self.get_by_email(email_normalized):
            raise DuplicateUserError
        now = datetime.now(UTC)
        user = User(
            id=uuid4().hex,
            email=email,
            email_normalized=email_normalized,
            password_hash=password_hash,
            profile_id=profile_id,
            role="user",
            email_verified=False,
            created_at=now,
            updated_at=now,
            last_login_at=None,
            disabled_at=None,
        )
        self.users[user.id] = user
        return user

    async def get(self, user_id: str) -> User | None:
        return self.users.get(user_id)

    async def get_by_email(self, email_normalized: str) -> User | None:
        return next(
            (item for item in self.users.values() if item.email_normalized == email_normalized),
            None,
        )

    async def mark_verified(self, user_id: str) -> User | None:
        user = self.users.get(user_id)
        if not user:
            return None
        updated = user.model_copy(update={"email_verified": True, "updated_at": datetime.now(UTC)})
        self.users[user_id] = updated
        return updated

    async def update_password(self, user_id: str, password_hash: str) -> User | None:
        user = self.users.get(user_id)
        if not user:
            return None
        updated = user.model_copy(update={"password_hash": password_hash})
        self.users[user_id] = updated
        return updated

    async def touch_login(self, user_id: str) -> User | None:
        user = self.users.get(user_id)
        if not user:
            return None
        now = datetime.now(UTC)
        updated = user.model_copy(update={"last_login_at": now, "updated_at": now})
        self.users[user_id] = updated
        return updated


class FakeAuthSessionRepository:
    def __init__(self) -> None:
        self.sessions: dict[str, AuthSession] = {}

    async def create(
        self,
        user_id: str,
        refresh_token_hash: str,
        user_agent: str | None,
        ip_address: str | None,
    ) -> AuthSession:
        now = datetime.now(UTC)
        session = AuthSession(
            id=uuid4().hex,
            user_id=user_id,
            refresh_token_hash=refresh_token_hash,
            created_at=now,
            updated_at=now,
            expires_at=now + timedelta(days=30),
            last_seen_at=now,
            user_agent=user_agent,
            ip_address=ip_address,
            revoked_at=None,
        )
        self.sessions[session.id] = session
        return session

    async def get_active(self, session_id: str) -> AuthSession | None:
        session = self.sessions.get(session_id)
        if not session or session.revoked_at is not None or session.expires_at <= datetime.now(UTC):
            return None
        return session

    async def rotate_refresh(
        self,
        session_id: str,
        old_refresh_token_hash: str,
        new_refresh_token_hash: str,
    ) -> AuthSession | None:
        session = await self.get_active(session_id)
        if not session or session.refresh_token_hash != old_refresh_token_hash:
            return None
        updated = session.model_copy(
            update={
                "refresh_token_hash": new_refresh_token_hash,
                "updated_at": datetime.now(UTC),
                "last_seen_at": datetime.now(UTC),
            }
        )
        self.sessions[session_id] = updated
        return updated

    async def touch(self, session_id: str) -> None:
        session = self.sessions.get(session_id)
        if session:
            self.sessions[session_id] = session.model_copy(
                update={"last_seen_at": datetime.now(UTC)}
            )

    async def list_active(self, user_id: str) -> list[AuthSession]:
        return [
            item
            for item in self.sessions.values()
            if item.user_id == user_id
            and item.revoked_at is None
            and item.expires_at > datetime.now(UTC)
        ]

    async def revoke(self, session_id: str, user_id: str | None = None) -> bool:
        session = self.sessions.get(session_id)
        if not session or (user_id is not None and session.user_id != user_id):
            return False
        self.sessions[session_id] = session.model_copy(update={"revoked_at": datetime.now(UTC)})
        return True

    async def revoke_all(self, user_id: str, except_session_id: str | None = None) -> int:
        count = 0
        for session_id, session in list(self.sessions.items()):
            if session.user_id == user_id and session_id != except_session_id:
                self.sessions[session_id] = session.model_copy(
                    update={"revoked_at": datetime.now(UTC)}
                )
                count += 1
        return count


class FakeAuthTokenRepository:
    def __init__(self) -> None:
        self.tokens: dict[str, AuthToken] = {}

    async def create(
        self,
        user_id: str,
        token_hash: str,
        purpose: str,
        expires_at: datetime,
    ) -> AuthToken:
        now = datetime.now(UTC)
        for key, existing in list(self.tokens.items()):
            if (
                existing.user_id == user_id
                and existing.purpose == purpose
                and existing.consumed_at is None
            ):
                self.tokens[key] = existing.model_copy(update={"consumed_at": now})
        token = AuthToken(
            id=uuid4().hex,
            user_id=user_id,
            token_hash=token_hash,
            purpose=purpose,  # type: ignore[arg-type]
            created_at=now,
            expires_at=expires_at,
            consumed_at=None,
        )
        self.tokens[token_hash] = token
        return token

    async def consume(self, user_id: str, token_hash: str, purpose: str) -> AuthToken | None:
        token = self.tokens.get(token_hash)
        if (
            not token
            or token.user_id != user_id
            or token.purpose != purpose
            or token.consumed_at is not None
            or token.expires_at <= datetime.now(UTC)
        ):
            return None
        updated = token.model_copy(update={"consumed_at": datetime.now(UTC)})
        self.tokens[token_hash] = updated
        return updated


FakeRepositories = tuple[
    FakeProfileRepository,
    FakeSessionRepository,
    FakeSessionMetadataRepository,
    FakeInteractionRepository,
    FakeUserRepository,
    FakeAuthSessionRepository,
    FakeAuthTokenRepository,
]


@pytest.fixture
def fake_repositories(monkeypatch: pytest.MonkeyPatch) -> FakeRepositories:
    profiles = FakeProfileRepository()
    sessions = FakeSessionRepository()
    metadata = FakeSessionMetadataRepository()
    interactions = FakeInteractionRepository()
    users = FakeUserRepository()
    auth_sessions = FakeAuthSessionRepository()
    auth_tokens = FakeAuthTokenRepository()

    async def fake_indexes(
        _database: Database,
        _settings: Any,
    ) -> tuple[
        FakeProfileRepository,
        FakeSessionRepository,
        FakeSessionMetadataRepository,
        FakeInteractionRepository,
    ]:
        return profiles, sessions, metadata, interactions

    async def fake_auth_indexes(
        _database: Database,
        _settings: Any,
    ) -> tuple[FakeUserRepository, FakeAuthSessionRepository, FakeAuthTokenRepository]:
        return users, auth_sessions, auth_tokens

    monkeypatch.setattr(Database, "ensure_indexes", fake_indexes)
    monkeypatch.setattr(Database, "ensure_auth_indexes", fake_auth_indexes)
    return profiles, sessions, metadata, interactions, users, auth_sessions, auth_tokens


@pytest.fixture
def client(fake_repositories: FakeRepositories) -> AsyncIterator[TestClient]:
    with TestClient(app) as test_client:
        yield test_client
