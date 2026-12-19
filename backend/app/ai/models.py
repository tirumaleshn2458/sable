from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.protocols.taxonomy import (
    Constraint,
    HistoryPattern,
    ImmediateObjective,
    SituationMode,
    StateCue,
    TaskType,
    TriggerType,
    Urgency,
)
from app.schemas.intervention import validate_content

SafetyClassification = Literal["clear", "elevated", "emergency"]
SafetyRoute = Literal["normal", "emergency"]
CompletionAction = Literal["complete", "skip"]
VALIDATOR_VERSION = "2026-07-19.sable-validator.v2"


def default_completion_actions() -> list[CompletionAction]:
    return ["complete", "skip"]


class StructuredSafetyResult(BaseModel):
    model_config = ConfigDict(extra="forbid")

    classification: SafetyClassification
    confidence: float = Field(ge=0, le=1)
    reason_codes: list[str] = Field(default_factory=list, max_length=10)
    route: SafetyRoute
    model_version: str | None = None
    assessed_at: datetime | None = None

    @model_validator(mode="after")
    def route_matches_classification(self) -> "StructuredSafetyResult":
        if self.classification == "emergency" and self.route != "emergency":
            raise ValueError("Emergency classifications must use the emergency route")
        if self.classification in {"clear", "elevated"} and self.route != "normal":
            raise ValueError("Non-emergency classifications must use the normal route")
        return self


class LabelSet(BaseModel):
    model_config = ConfigDict(extra="forbid")

    mode: SituationMode
    objective: ImmediateObjective
    triggers: list[TriggerType] = Field(default_factory=list, max_length=4)
    state_cues: list[StateCue] = Field(default_factory=list, max_length=4)
    urgency: Urgency
    history_patterns: list[HistoryPattern] = Field(default_factory=list, max_length=6)
    constraints: list[Constraint] = Field(default_factory=list, max_length=8)


class ContextSummary(BaseModel):
    model_config = ConfigDict(extra="forbid")

    profile_id: str
    country_code: str | None
    session_count: int
    recent_modes: list[str] = Field(default_factory=list, max_length=10)
    recent_protocol_ids: list[str] = Field(default_factory=list, max_length=10)
    recent_task_types: list[TaskType] = Field(default_factory=list, max_length=10)
    successful_task_patterns: list[TaskType] = Field(default_factory=list, max_length=10)
    avoided_task_patterns: list[str] = Field(default_factory=list, max_length=10)
    completed_task_count: int = Field(ge=0)
    skipped_task_count: int = Field(ge=0)
    bounded_history_count: int = Field(ge=0)


class GenerationContext(BaseModel):
    model_config = ConfigDict(extra="forbid")

    labels: LabelSet
    summary: ContextSummary
    optional_inputs: dict[str, Any] = Field(default_factory=dict)


class TaskInputSchema(BaseModel):
    model_config = ConfigDict(extra="forbid")

    component: Literal[
        "action",
        "short_text",
        "long_text",
        "single_select",
        "multi_select",
        "timer",
        "urge_scale",
        "if_then_plan",
        "digital_reminder",
        "single_select_with_custom_datetime",
        "human_or_digital_choice",
    ]
    placeholder: str | None = Field(default=None, max_length=160)
    default_value: str | None = Field(default=None, max_length=300)
    minimum_length: int | None = Field(default=None, ge=0, le=3000)
    maximum_length: int | None = Field(default=None, ge=1, le=3000)
    default_seconds: int | None = Field(default=None, ge=10, le=1200)
    minimum_seconds: int | None = Field(default=None, ge=10, le=1200)
    maximum_seconds: int | None = Field(default=None, ge=10, le=1200)
    options: list[dict[str, str] | str] | None = Field(default=None, min_length=1, max_length=8)
    autosave: bool | None = None


class TaskPlanItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    protocol_id: str = Field(min_length=2, max_length=80)
    task_type: TaskType
    purpose: str = Field(min_length=4, max_length=220)
    required_elements: list[str] = Field(min_length=1, max_length=6)
    estimated_minutes: int = Field(ge=1, le=20)
    input_schema: TaskInputSchema


class TaskPlan(BaseModel):
    model_config = ConfigDict(extra="forbid")

    recognition_goal: str = Field(min_length=8, max_length=220)
    protocol_candidates: list[str] = Field(default_factory=list, max_length=16)
    items: list[TaskPlanItem] = Field(min_length=3, max_length=3)

    @property
    def protocol_ids(self) -> list[str]:
        return [item.protocol_id for item in self.items]


class PlannedGenerationInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    current_request: dict[str, Any]
    backend_context: dict[str, Any]
    task_plan: TaskPlan
    response_constraints: dict[str, Any]
    prompt_version: str
    validator_version: str = VALIDATOR_VERSION


class GeneratedTask(BaseModel):
    model_config = ConfigDict(extra="forbid")

    task_id: str = Field(min_length=4, max_length=80)
    slot: Literal["interrupt", "process", "act"] | None = None
    kind: Literal["timer", "vault", "action"] = "action"
    duration_seconds: int | None = Field(default=None, ge=60, le=1200)
    protocol_id: str = Field(min_length=2, max_length=80, exclude=True)
    type: TaskType = Field(exclude=True)
    title: str = Field(min_length=2, max_length=80)
    instruction: str = Field(min_length=4, max_length=260)
    task_kind: Literal["real_world_action"] = "real_world_action"
    supports_writing: bool = False
    writing_prompt: str | None = Field(default=None, max_length=180)
    replacement_allowed: bool = True
    completed: bool = False
    required: bool = Field(default=False, exclude=True)
    estimated_minutes: int = Field(ge=1, le=20, exclude=True)
    input_schema: TaskInputSchema = Field(exclude=True)
    completion_actions: list[CompletionAction] = Field(
        default_factory=default_completion_actions,
        min_length=2,
        max_length=2,
        exclude=True,
    )

    @field_validator("title", "instruction")
    @classmethod
    def content_rules(cls, value: str) -> str:
        return validate_content(value)


class EnhancedInterventionDraft(BaseModel):
    model_config = ConfigDict(extra="forbid")

    route: Literal["normal"] = "normal"
    recognition: str = Field(min_length=8, max_length=400)
    activity: str | None = Field(default=None, min_length=2, max_length=40)
    time_minutes: int | None = Field(default=None, ge=2, le=5)
    peace_line: str | None = Field(default=None, min_length=8, max_length=320)
    completion_condition: str | None = Field(default=None, min_length=4, max_length=240)
    objective: ImmediateObjective
    tasks: list[GeneratedTask] = Field(min_length=3, max_length=3)
    protocol_ids: list[str] = Field(min_length=3, max_length=3)

    @field_validator("recognition")
    @classmethod
    def recognition_rules(cls, value: str) -> str:
        return validate_content(value)


class GeneratedIntervention(BaseModel):
    model_config = ConfigDict(extra="forbid")

    session_id: str = Field(min_length=8, max_length=80)
    route: Literal["normal"] = "normal"
    recognition: str = Field(min_length=8, max_length=400)
    activity: str | None = Field(default=None, min_length=2, max_length=40)
    time_minutes: int | None = Field(default=None, ge=2, le=5)
    peace_line: str | None = Field(default=None, min_length=8, max_length=320)
    completion_condition: str | None = Field(default=None, min_length=4, max_length=240)
    objective: ImmediateObjective = Field(exclude=True)
    labels: LabelSet = Field(exclude=True)
    tasks: list[GeneratedTask] = Field(min_length=3, max_length=3)
    protocol_ids: list[str] = Field(min_length=3, max_length=3, exclude=True)
    response_id: str = Field(min_length=8, max_length=80)
    generated_at: datetime

    @field_validator("recognition")
    @classmethod
    def recognition_rules(cls, value: str) -> str:
        return validate_content(value)
