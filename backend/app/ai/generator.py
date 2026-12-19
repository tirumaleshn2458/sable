from datetime import UTC, datetime
from uuid import uuid4

from app.ai.models import (
    EnhancedInterventionDraft,
    GeneratedIntervention,
    GeneratedTask,
    GenerationContext,
    PlannedGenerationInput,
    TaskPlan,
)
from app.ai.task_plan import build_task_plan
from app.ai.validation import validate_generated_response
from app.llm.base import LLMProvider, ProviderError
from app.llm.prompts import INTERVENTION_PROMPT_VERSION
from app.protocols.taxonomy import Constraint, ImmediateObjective, SituationMode, TaskType


def _fallback_input_schema(
    task_type: TaskType, instruction: str, supports_writing: bool
) -> dict[str, object]:
    if task_type in {TaskType.UNSENT_MESSAGE, TaskType.LONG_TEXT, TaskType.LIST_BUILDER}:
        return {
            "component": "long_text",
            "placeholder": instruction,
            "maximum_length": 1000,
            "autosave": supports_writing,
        }
    if task_type == TaskType.SHORT_TEXT:
        return {
            "component": "short_text",
            "placeholder": instruction,
            "maximum_length": 300,
            "autosave": supports_writing,
        }
    if task_type == TaskType.SINGLE_SELECT:
        return {
            "component": "single_select",
            "options": ["Done outside Sable", "Leave this open"],
        }
    if task_type == TaskType.RECONSIDER_TIME:
        return {
            "component": "single_select_with_custom_datetime",
            "options": ["After ten minutes", "After twenty minutes", "Later today"],
        }
    if task_type == TaskType.IF_THEN_PLAN:
        return {
            "component": "if_then_plan",
            "placeholder": instruction,
            "maximum_length": 1000,
        }
    if task_type == TaskType.TIMER:
        return {
            "component": "timer",
            "default_seconds": 300,
            "minimum_seconds": 60,
            "maximum_seconds": 1200,
        }
    return {"component": "action"}


class ResponseGenerator:
    async def generate(
        self,
        provider: LLMProvider,
        context: GenerationContext,
        query: str,
        current_request: dict[str, object],
    ) -> tuple[GeneratedIntervention, dict[str, object]]:
        plan = build_task_plan(context, query)
        generation_input = self._generation_input(context, current_request, plan)
        regeneration_count = 0
        fallback_used = False
        validator_reason_codes: tuple[str, ...] = ()
        model_version = "unavailable"

        try:
            draft = await provider.generate_planned_intervention(generation_input)
            response = self._hydrate(draft, context)
            validation = validate_generated_response(response, plan)
            if validation.valid:
                return response, self._metadata(
                    plan, validator_reason_codes, regeneration_count, fallback_used, model_version
                )
            validator_reason_codes = validation.reason_codes
            regeneration_count = 1
            repaired = await provider.repair_planned_intervention(
                generation_input,
                draft.model_dump(mode="json"),
                validator_reason_codes,
            )
            response = self._hydrate(repaired, context)
            validation = validate_generated_response(response, plan)
            if validation.valid:
                return response, self._metadata(
                    plan, validator_reason_codes, regeneration_count, fallback_used, model_version
                )
            validator_reason_codes = validation.reason_codes
        except TimeoutError:
            validator_reason_codes = ("provider_generation_timeout",)
        except ProviderError as exc:
            message = str(exc).casefold()
            validator_reason_codes = (
                ("claude_not_logged_in",)
                if "not logged in" in message or "login" in message
                else ("provider_generation_failed",)
            )
        except Exception:
            validator_reason_codes = ("provider_generation_failed",)

        fallback_used = True
        response = self.generate_reviewed_fallback(context, plan)
        return response, self._metadata(
            plan, validator_reason_codes, regeneration_count, fallback_used, model_version
        )

    def generate_reviewed_fallback(
        self, context: GenerationContext, plan: TaskPlan | None = None
    ) -> GeneratedIntervention:
        active_plan = plan or build_task_plan(context, "")
        draft = EnhancedInterventionDraft(
            route="normal",
            recognition=(
                "This hurts because the urge is asking for an immediate answer, while another "
                "part of you wants protection from what happens next. You do not need to resolve "
                "the whole situation right now. A brief private pause can create enough space "
                "for your next choice."
            ),
            activity="Create a private pause",
            time_minutes=3,
            peace_line=(
                "The three steps are complete. The words stayed private, and the phone is "
                "out of immediate reach. Keep that boundary in place until the next "
                "responsibility is finished."
            ),
            completion_condition="The three prepared steps are visibly complete.",
            objective=context.labels.objective,
            tasks=[
                self._fallback_task(
                    context, item.protocol_id, item.task_type, item.estimated_minutes
                )
                for item in active_plan.items
            ],
            protocol_ids=[item.protocol_id for item in active_plan.items],
        )
        response = self._hydrate(draft, context)
        validation = validate_generated_response(response, active_plan)
        if not validation.valid:
            raise ValueError(f"Reviewed fallback failed validation: {validation.reason_codes}")
        return response

    @staticmethod
    def _generation_input(
        context: GenerationContext,
        current_request: dict[str, object],
        plan: TaskPlan,
    ) -> PlannedGenerationInput:
        return PlannedGenerationInput(
            current_request=current_request,
            backend_context={
                "objective": context.labels.objective,
                "triggers": context.labels.triggers,
                "state_cues": context.labels.state_cues,
                "urgency": context.labels.urgency,
                "history_patterns": context.labels.history_patterns,
                "recent_protocol_ids": context.summary.recent_protocol_ids,
                "recent_task_types": context.summary.recent_task_types,
                "successful_task_patterns": context.summary.successful_task_patterns,
                "avoided_task_patterns": context.summary.avoided_task_patterns,
                "constraints": context.labels.constraints,
            },
            task_plan=plan,
            response_constraints={
                "task_count": 3,
                "human_support_allowed": Constraint.DIGITAL_ONLY not in context.labels.constraints,
                "body_part_wording_allowed": False,
                "clinical_language_allowed": False,
                "generic_wellness_tasks_allowed": False,
            },
            prompt_version=INTERVENTION_PROMPT_VERSION,
        )

    @staticmethod
    def _hydrate(
        draft: EnhancedInterventionDraft, context: GenerationContext
    ) -> GeneratedIntervention:
        return GeneratedIntervention(
            session_id=uuid4().hex,
            route="normal",
            recognition=draft.recognition,
            activity=draft.activity,
            time_minutes=draft.time_minutes,
            peace_line=draft.peace_line,
            completion_condition=draft.completion_condition,
            objective=context.labels.objective,
            labels=context.labels,
            tasks=draft.tasks,
            protocol_ids=draft.protocol_ids,
            response_id=uuid4().hex,
            generated_at=datetime.now(UTC),
        )

    @staticmethod
    def _metadata(
        plan: TaskPlan,
        validator_reason_codes: tuple[str, ...],
        regeneration_count: int,
        fallback_used: bool,
        model_version: str,
    ) -> dict[str, object]:
        return {
            "task_plan": plan.model_dump(mode="json"),
            "protocol_candidates": plan.protocol_candidates,
            "selected_protocols": plan.protocol_ids,
            "validator_reason_codes": list(validator_reason_codes),
            "regeneration_count": regeneration_count,
            "fallback_used": fallback_used,
            "model_version": model_version,
            "prompt_version": INTERVENTION_PROMPT_VERSION,
        }

    @staticmethod
    def _fallback_recognition(context: GenerationContext) -> str:
        mode = context.labels.mode
        objective = context.labels.objective
        if mode in {SituationMode.WANT_TO_TEXT, SituationMode.MISS_THEM}:
            return (
                "You want relief from saying it. "
                "Sending it creates a new conversation you cannot control."
            )
        if objective == ImmediateObjective.RETURN_TO_SLEEP:
            return "The urge is asking for an immediate answer. The decision can wait."
        if objective == ImmediateObjective.STOP_PROFILE_CHECKING:
            return "Each check is reopening the same information."
        if objective == ImmediateObjective.SEPARATE_FACT_FROM_ASSUMPTION:
            return "What you saw hurt. You do not need to investigate it tonight."
        if objective == ImmediateObjective.REDUCE_IMPULSIVE_RESPONSE:
            return "The anger is asking for permanent words at its highest point."
        if objective == ImmediateObjective.PREPARE_FOR_UNCERTAINTY:
            return "An answer from them may not create the certainty you are looking for."
        return "You want relief from saying it, but sending it creates a new situation."

    @staticmethod
    def _fallback_task(
        context: GenerationContext,
        protocol_id: str,
        task_type: TaskType,
        estimated_minutes: int,
    ) -> GeneratedTask:
        optional = context.optional_inputs
        immediate = str(optional.get("next_responsibility", "")).strip()
        responsibility = immediate.casefold()
        needs_work = any(
            word in responsibility
            for word in ("work", "report", "study", "school", "assignment", "deadline")
        )

        if task_type in {TaskType.UNSENT_MESSAGE, TaskType.LONG_TEXT, TaskType.SHORT_TEXT}:
            title = "Write it without sending"
            instruction = (
                "Write what you want to say privately, then leave it unsent for fifteen minutes."
            )
            task_id = "private_writing"
        elif immediate:
            title = "Finish one concrete section"
            instruction = (
                f"Work on this next responsibility for twenty minutes: {immediate}. "
                "Finish one visible section before checking the phone."
            )
            task_id = "current_responsibility"
        elif task_type in {TaskType.LIST_BUILDER, TaskType.SINGLE_SELECT}:
            title = "Separate facts from assumptions"
            instruction = "Write three facts you know and leave out anything you are assuming."
            task_id = "known_facts"
        elif task_type == TaskType.RECONSIDER_TIME:
            if needs_work:
                title = "Continue the next responsibility"
                instruction = (
                    "After the first section is finished, move directly to the next responsibility "
                    "and stay with it for ten minutes before checking the phone."
                )
                task_id = "next_responsibility"
            else:
                title = "Create fifteen minutes of distance"
                instruction = (
                    "Leave the current thread closed and keep the Sable plan visible "
                    "for fifteen minutes."
                )
                task_id = "phone_distance"
        else:
            title = "Change the immediate environment"
            instruction = (
                "For five minutes, move to another safe nearby place or change what is playing "
                "around you."
            )
            task_id = "environment_shift"

        supports_writing = task_id in {"private_writing", "known_facts"}
        return GeneratedTask(
            task_id=f"{task_id}_{uuid4().hex[:6]}",
            protocol_id=protocol_id,
            type=task_type,
            title=title,
            instruction=instruction,
            estimated_minutes=estimated_minutes,
            input_schema=_fallback_input_schema(task_type, instruction, supports_writing),
            supports_writing=supports_writing,
            writing_prompt=instruction if supports_writing else None,
        )
