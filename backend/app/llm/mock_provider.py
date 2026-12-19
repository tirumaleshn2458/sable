from uuid import uuid4

from app.ai.models import EnhancedInterventionDraft, GeneratedTask, PlannedGenerationInput
from app.llm.fallback import FIXED_INTERVENTION
from app.schemas.intervention import InterventionContext, InterventionResult, SafetyResult


class MockLLMProvider:
    async def check_safety(self, text: str) -> SafetyResult:
        concern = "crisis-test" in text.lower()
        return SafetyResult(
            concern=concern,
            route="self_harm_support" if concern else "normal",
        )

    async def generate_intervention(self, context: InterventionContext) -> InterventionResult:
        return FIXED_INTERVENTION.model_copy(deep=True)

    async def generate_planned_intervention(
        self, payload: PlannedGenerationInput
    ) -> EnhancedInterventionDraft:
        return _draft_from_plan(payload)

    async def repair_planned_intervention(
        self,
        payload: PlannedGenerationInput,
        invalid_response: dict[str, object],
        reason_codes: tuple[str, ...],
    ) -> EnhancedInterventionDraft:
        return _draft_from_plan(payload)


def _draft_from_plan(payload: PlannedGenerationInput) -> EnhancedInterventionDraft:
    tasks: list[GeneratedTask] = []
    for item in payload.task_plan.items:
        tasks.append(
            GeneratedTask(
                task_id=uuid4().hex,
                protocol_id=item.protocol_id,
                type=item.task_type,
                title=_title(item.protocol_id, item.task_type.value),
                instruction=_instruction(item.protocol_id, item.task_type.value),
                estimated_minutes=item.estimated_minutes,
                input_schema=item.input_schema,
            )
        )
    return EnhancedInterventionDraft(
        route="normal",
        recognition=(
            "This moment hurts because acting feels like the fastest path to relief. "
            "You do not have to solve the whole situation now. "
            "A short, private pause can lower the pressure enough for you to choose what happens "
            "next with more control and less regret."
        ),
        activity="Create a private pause",
        time_minutes=3,
        peace_line=(
            "The note is closed and the Sable plan remains visible. Keep both boundaries "
            "in place until the next responsibility is complete."
        ),
        completion_condition="The private note is closed and the Sable plan remains visible.",
        objective=payload.backend_context["objective"],
        tasks=tasks,
        protocol_ids=[item.protocol_id for item in payload.task_plan.items],
    )


def _recognition(objective: str) -> str:
    if objective == "separate_fact_from_assumption":
        return "What you saw hurt. You do not need to investigate it tonight."
    if objective == "stop_profile_checking":
        return "Each check is reopening the same information."
    if objective == "reduce_impulsive_response":
        return "The anger is asking for permanent words at its highest point."
    if objective == "prepare_for_uncertainty":
        return "An answer from them may not create the certainty you are looking for."
    return (
        "You want relief from saying it. Sending it creates a new conversation you cannot control."
    )


def _title(protocol_id: str, task_type: str) -> str:
    if task_type in {"unsent_message", "long_text", "short_text", "list_builder"}:
        return "Write only what is known"
    if protocol_id == "behavioral_reentry":
        return "Finish one visible task"
    if protocol_id == "stimulus_control":
        return "Create ten minutes of distance"
    if task_type in {"reconsider_time", "digital_reminder"}:
        return "Delay the next check"
    return "Change the immediate environment"


def _instruction(protocol_id: str, task_type: str) -> str:
    if task_type in {"unsent_message", "long_text", "short_text", "list_builder"}:
        return "Write three facts you know and leave out anything you are assuming."
    if protocol_id == "behavioral_reentry":
        return (
            "Complete one small visible task nearby, such as clearing one surface "
            "or organizing five things."
        )
    if protocol_id == "stimulus_control":
        return (
            "Leave the current thread closed while keeping the Sable plan visible for ten minutes."
        )
    if task_type in {"reconsider_time", "digital_reminder"}:
        return "Wait fifteen minutes before checking the phone or deciding what to send."
    if protocol_id == "digital_redirect":
        return "Close the profile or thread and keep it closed until tomorrow."
    return (
        "For five minutes, move to another safe nearby place or change what is playing around you."
    )
