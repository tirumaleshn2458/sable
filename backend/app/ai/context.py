from typing import Any, cast

from app.ai.labels import infer_labels
from app.ai.models import ContextSummary, GenerationContext
from app.models.profile import Profile
from app.protocols.taxonomy import Constraint, SituationMode, TaskType


class ContextBuilder:
    def __init__(self, metadata_repository: object, interaction_repository: object) -> None:
        self.metadata_repository = metadata_repository
        self.interaction_repository = interaction_repository

    async def build(
        self,
        profile: Profile,
        mode: SituationMode,
        text: str,
        time_bucket: str,
        constraints: set[Constraint] | None = None,
        optional_inputs: dict[str, Any] | None = None,
    ) -> GenerationContext:
        recent_sessions = await self._recent_sessions(profile.id, limit=10)
        recent_interactions = await self._recent_interactions(profile.id, limit=10)
        recent_modes = [
            str(item.get("mode"))
            for item in recent_sessions
            if isinstance(item.get("mode"), str)
        ][:10]
        recent_protocol_ids = self._recent_protocol_ids(recent_interactions)
        recent_task_types = self._recent_task_types(recent_interactions)
        successful_task_patterns = self._task_patterns_by_status(
            recent_interactions, {"completed"}
        )
        avoided_task_patterns = [
            item.value for item in self._task_patterns_by_status(recent_interactions, {"skipped"})
        ][:10]
        completed = sum(int(item.get("completed_task_count", 0)) for item in recent_sessions)
        skipped = sum(int(item.get("skipped_task_count", 0)) for item in recent_sessions)
        labels = infer_labels(
            mode=mode,
            text=text,
            time_bucket=time_bucket,
            constraints=constraints,
            recent_modes=recent_modes,
            recent_protocol_ids=recent_protocol_ids,
        )
        return GenerationContext(
            labels=labels,
            summary=ContextSummary(
                profile_id=profile.id,
                country_code=profile.country_code,
                session_count=profile.session_count,
                recent_modes=recent_modes,
                recent_protocol_ids=recent_protocol_ids,
                recent_task_types=recent_task_types,
                successful_task_patterns=successful_task_patterns,
                avoided_task_patterns=avoided_task_patterns,
                completed_task_count=completed,
                skipped_task_count=skipped,
                bounded_history_count=len(recent_sessions) + len(recent_interactions),
            ),
            optional_inputs=optional_inputs or {},
        )

    async def _recent_sessions(self, profile_id: str, limit: int) -> list[dict[str, Any]]:
        recent = getattr(self.metadata_repository, "recent", None)
        if not recent:
            return []
        return cast(list[dict[str, Any]], await recent(profile_id, limit))

    async def _recent_interactions(self, profile_id: str, limit: int) -> list[dict[str, Any]]:
        recent = getattr(self.interaction_repository, "recent", None)
        if not recent:
            return []
        return cast(
            list[dict[str, Any]],
            await recent(profile_id, limit=limit, kind="intervention"),
        )

    @staticmethod
    def _recent_protocol_ids(interactions: list[dict[str, Any]]) -> list[str]:
        protocol_ids: list[str] = []
        for interaction in interactions:
            payload = interaction.get("payload")
            if not isinstance(payload, dict):
                continue
            raw_ids = payload.get("protocol_ids")
            if isinstance(raw_ids, list):
                protocol_ids.extend(str(item) for item in raw_ids if isinstance(item, str))
                continue
            tasks = payload.get("tasks")
            if isinstance(tasks, list):
                for task in tasks:
                    if isinstance(task, dict) and isinstance(task.get("protocol_id"), str):
                        protocol_ids.append(str(task["protocol_id"]))
        return protocol_ids[:10]

    @staticmethod
    def _recent_task_types(interactions: list[dict[str, Any]]) -> list[TaskType]:
        task_types: list[TaskType] = []
        for interaction in interactions:
            tasks = ContextBuilder._tasks_from_interaction(interaction)
            for task in tasks:
                raw_type = task.get("type")
                if isinstance(raw_type, str):
                    try:
                        task_types.append(TaskType(raw_type))
                    except ValueError:
                        continue
        return task_types[:10]

    @staticmethod
    def _task_patterns_by_status(
        interactions: list[dict[str, Any]], statuses: set[str]
    ) -> list[TaskType]:
        selected: list[TaskType] = []
        for interaction in interactions:
            payload = interaction.get("payload")
            if not isinstance(payload, dict):
                continue
            task_statuses = payload.get("task_statuses")
            if not isinstance(task_statuses, dict):
                continue
            tasks = ContextBuilder._tasks_from_interaction(interaction)
            task_by_id = {
                str(task.get("task_id")): task
                for task in tasks
                if isinstance(task.get("task_id"), str)
            }
            for task_id, status in task_statuses.items():
                if status not in statuses:
                    continue
                task = task_by_id.get(str(task_id))
                raw_type = task.get("type") if task else None
                if isinstance(raw_type, str):
                    try:
                        selected.append(TaskType(raw_type))
                    except ValueError:
                        continue
        return selected[:10]

    @staticmethod
    def _tasks_from_interaction(interaction: dict[str, Any]) -> list[dict[str, Any]]:
        payload = interaction.get("payload")
        if not isinstance(payload, dict):
            return []
        response = payload.get("response")
        if isinstance(response, dict) and isinstance(response.get("tasks"), list):
            return [task for task in response["tasks"] if isinstance(task, dict)]
        tasks = payload.get("tasks")
        if isinstance(tasks, list):
            return [task for task in tasks if isinstance(task, dict)]
        return []
