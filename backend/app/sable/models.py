from enum import StrEnum
from typing import Annotated, Any, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.sable.positive_line import validate_positive_line


def to_camel(value: str) -> str:
    first, *rest = value.split("_")
    return first + "".join(part.capitalize() for part in rest)


class SableModel(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        extra="forbid",
    )


class Stage(StrEnum):
    RESET = "reset"
    SHIFT = "shift"
    FORWARD = "forward"


class PlanSlot(StrEnum):
    """Connected plan contract: settle, redirect, return."""

    SETTLE_NOW = "settle_now"
    REDIRECT_ATTENTION = "redirect_attention"
    RETURN_TO_LIFE = "return_to_life"


SLOT_FOR_STAGE: dict[Stage, PlanSlot] = {
    Stage.RESET: PlanSlot.SETTLE_NOW,
    Stage.SHIFT: PlanSlot.REDIRECT_ATTENTION,
    Stage.FORWARD: PlanSlot.RETURN_TO_LIFE,
}

STAGE_FOR_SLOT: dict[PlanSlot, Stage] = {
    slot: stage for stage, slot in SLOT_FOR_STAGE.items()
}


class MeaningfulOutcomeType(StrEnum):
    PHYSICAL_COMFORT = "physical_comfort"
    LOCATION_CHANGE = "location_change"
    ACTIVITY_STARTED = "activity_started"
    RESPONSIBILITY_PROGRESS = "responsibility_progress"
    PRACTICAL_RESULT = "practical_result"
    CREATIVE_RESULT = "creative_result"
    SOCIAL_CONNECTION = "social_connection"
    ENTERTAINMENT_STARTED = "entertainment_started"


class WritingMode(StrEnum):
    NONE = "none"
    PAPER_OPTIONAL_DIGITAL = "paper_optional_digital"
    DIGITAL_ONLY = "digital_only"
    HANDWRITING_ONLY = "handwriting_only"
    EXTERNAL = "external"


class WritingMetadata(SableModel):
    mode: WritingMode = WritingMode.NONE
    type_id: str | None = None
    scope: Literal["none", "personal", "responsibility"] = "none"
    purpose: Literal[
        "none", "practical", "academic", "creative", "reflection", "unsent_message"
    ] = "none"
    input_config_id: str | None = None

    @model_validator(mode="after")
    def consistent(self) -> Self:
        if self.mode == WritingMode.NONE and any(
            value is not None and value != "none"
            for value in (self.type_id, self.input_config_id, self.scope, self.purpose)
        ):
            raise ValueError("Non-writing actions cannot contain writing metadata")
        if self.mode != WritingMode.NONE and (
            self.type_id is None or self.scope == "none" or self.purpose == "none"
        ):
            raise ValueError("Writing actions require a type, scope, and purpose")
        return self


class WritingInputConfig(SableModel):
    id: str
    type: Literal[
        "one_sentence",
        "short_bullets",
        "checklist",
        "practical_note",
        "unsent_message",
        "short_reflection",
    ]
    max_characters: int = Field(ge=1, le=300)
    max_items: int | None = Field(default=None, ge=1, le=3)
    save_destination: Literal["local_vault"] = "local_vault"
    complete_on_save: Literal[True] = True
    allow_send: Literal[False] = False
    allow_share: Literal[False] = False
    allow_copy: Literal[False] = False
    allow_recipient: Literal[False] = False
    send_content_to_model: Literal[False] = False


class ApprovedAction(SableModel):
    action_id: str
    version: Literal[1] = 1
    eligible_stages: list[Stage]
    authorization_mode: Literal[
        "baseline", "profile_required", "current_activity", "next_responsibility"
    ]
    required_authorization_ids: list[str] = Field(default_factory=list)
    blocked_ids: list[str] = Field(default_factory=list)
    required_affordance_ids: list[str] = Field(default_factory=list)
    required_runtime_fact_ids: list[str] = Field(default_factory=list)
    required_context_ids: list[str] = Field(default_factory=list)
    required_any_context_ids: list[str] = Field(default_factory=list)
    preferred_context_ids: list[str] = Field(default_factory=list)
    allowed_privacy: list[Literal["private", "public"]]
    allowed_transport_states: list[Literal["none", "waiting", "moving", "stopped"]]
    allowed_trigger_visibility: list[Literal["visible", "not_visible", "uncertain"]]
    blocked_trigger_channels: list[str] = Field(default_factory=list)
    mechanism_id: str
    task_family_id: str
    primary_purpose_id: str
    starts_from_state_ids: list[str]
    creates_state_ids: list[str]
    supported_activity_ids: list[str] = Field(default_factory=list)
    supported_responsibility_ids: list[str] = Field(default_factory=list)
    writing: WritingMetadata = Field(default_factory=WritingMetadata)
    estimated_duration_seconds: int = Field(ge=10, le=1200)
    setup_seconds: int = Field(ge=0, le=600)
    step_count: int = Field(ge=1, le=5)
    essential_for_responsibility: bool = False
    fallback_only: bool = False
    observable_completion: bool
    self_referential: bool
    contains_placeholder: bool
    meaningful_outcome_type: MeaningfulOutcomeType
    instruction: str = Field(min_length=4, max_length=260)
    done_when: str = Field(min_length=4, max_length=180)


class PreferredDuration(SableModel):
    minimum_seconds: int = Field(default=0, ge=0, le=1200)
    maximum_seconds: int = Field(default=1200, ge=30, le=3600)

    @model_validator(mode="after")
    def ordered(self) -> Self:
        if self.minimum_seconds > self.maximum_seconds:
            raise ValueError("Minimum duration cannot exceed maximum duration")
        return self


class SelectedVariable(SableModel):
    id: str = Field(min_length=2, max_length=100, pattern=r"^[a-z0-9_:.-]+$")
    meaning: str = Field(min_length=2, max_length=160)


class CompiledProfile(SableModel):
    version: int = Field(ge=1)
    background_context: list[Annotated[str, Field(max_length=160)]] = Field(
        default_factory=list, max_length=100
    )
    optional_preferences: list[Annotated[str, Field(max_length=160)]] = Field(
        default_factory=list, max_length=100
    )
    hard_limits: list[Annotated[str, Field(max_length=160)]] = Field(
        default_factory=list, max_length=100
    )
    selected_positive_preferences: list[SelectedVariable] = Field(
        default_factory=list, max_length=100
    )
    selected_context: list[SelectedVariable] = Field(default_factory=list, max_length=30)
    selected_exclusion_ids: list[str] = Field(default_factory=list, max_length=100)
    authorized_mechanism_ids: list[str] = Field(default_factory=list, max_length=100)
    blocked_ids: list[str] = Field(default_factory=list, max_length=100)
    ranking_preference_ids: list[str] = Field(default_factory=list, max_length=100)
    personal_writing_authorization_ids: list[str] = Field(default_factory=list, max_length=20)
    personal_writing_blocked: bool = False
    responsibility_writing_allowed: bool = True
    preferred_writing_surface: Literal["paper", "typing", "either", "none"] = "none"
    preferred_duration: PreferredDuration = Field(default_factory=PreferredDuration)


class RecentTask(SableModel):
    instruction: str = Field(min_length=4, max_length=260)
    mechanism: str | None = Field(default=None, max_length=80)
    task_family: str | None = Field(default=None, max_length=80)


class TaskHistory(SableModel):
    recent_tasks: list[RecentTask] = Field(default_factory=list, max_length=15)
    recent_action_ids: list[str] = Field(default_factory=list, max_length=20)
    recent_mechanism_ids: list[str] = Field(default_factory=list, max_length=15)
    recent_task_family_ids: list[str] = Field(default_factory=list, max_length=15)
    recent_sequence_signatures: list[str] = Field(default_factory=list, max_length=10)
    disliked_action_ids: list[str] = Field(default_factory=list, max_length=200)


ResponsibilityType = Literal[
    "work",
    "study",
    "shopping",
    "exercise",
    "travel",
    "household_task",
    "personal_task",
    "other_responsibility",
    "report_or_assignment",
    "studying",
    "work_document",
    "shift_or_job_duty",
    "shopping",
    "workout",
    "appointment_preparation",
    "travel_continuation",
    "household_task",
]


class Responsibility(SableModel):
    type: ResponsibilityType | None = None
    description: str | None = Field(default=None, max_length=120)
    id: str | None = Field(default=None, min_length=2, max_length=80)
    label: str | None = Field(default=None, max_length=80)
    responsibility_type: ResponsibilityType | None = None
    actionable_part: str | None = Field(default=None, max_length=80)

    @model_validator(mode="after")
    def has_type(self) -> Self:
        if self.type is None and self.responsibility_type is None and self.id is None:
            raise ValueError("A responsibility type is required")
        return self


class HardConstraints(SableModel):
    """Limits that always win over any positive preference."""

    no_calls: bool = False
    no_messages: bool = False
    no_social_contact: bool = False
    task_must_be_private: bool = False
    no_movement: bool = False
    travel_safe_only: bool = False


class ResolvedContext(SableModel):
    """
    Output of the client-side connection engine.

    Stable IDs only: no display labels, no emojis, no custom "Other" text. The
    user's own words arrive separately in `pain_text` through the existing
    approved generation and crisis path.
    """

    location: str | None = Field(default=None, max_length=40)
    people_around: list[str] = Field(default_factory=list, max_length=10)
    next_responsibility: str | None = Field(default=None, max_length=40)
    hard_constraints: HardConstraints = Field(default_factory=HardConstraints)
    allowed_movement: list[str] = Field(default_factory=list, max_length=10)
    preferred_hobbies: list[str] = Field(default_factory=list, max_length=20)
    preferred_task_styles: list[str] = Field(default_factory=list, max_length=20)
    boredom_avoidance: list[str] = Field(default_factory=list, max_length=10)
    allowed_task_capabilities: list[str] = Field(default_factory=list, max_length=40)
    blocked_task_capabilities: list[str] = Field(default_factory=list, max_length=40)


class GenerateSequenceRequest(SableModel):
    client_request_id: str | None = Field(default=None, min_length=8, max_length=100)
    crisis_type_id: str = Field(min_length=2, max_length=80)
    pain_text: str = Field(min_length=1, max_length=500)
    location_id: str | None = Field(default=None, min_length=2, max_length=80)
    custom_location_label: str | None = Field(default=None, max_length=60)
    social_setting_id: str | None = Field(default=None, min_length=2, max_length=80)
    privacy: Literal["private", "public"] | None = None
    transport_state: Literal["none", "waiting", "moving", "stopped"] = "none"
    next_responsibility: Responsibility | None = None
    current_activity_id: str | None = Field(default=None, max_length=80)
    follow_up_context: str | None = Field(default=None, max_length=120)
    confirmed_affordance_ids: list[str] = Field(default_factory=list, max_length=20)
    runtime_fact_ids: list[str] = Field(default_factory=list, max_length=20)
    responsibility_selection_id: str | None = Field(default=None, max_length=80)
    resolved_context: ResolvedContext | None = None
    compiled_profile: CompiledProfile
    bounded_history: TaskHistory = Field(default_factory=TaskHistory)

    @field_validator("pain_text")
    @classmethod
    def required_exact_pain_text(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Pain text cannot be empty")
        return value


TriggerChannel = Literal[
    "social_media",
    "message",
    "email",
    "call",
    "voice_note",
    "photo",
    "video",
    "music",
    "audio",
    "in_person",
    "location",
    "object",
    "memory",
    "unknown",
]


class ExtractedSessionContext(SableModel):
    crisis_type_id: str
    pain_text: str
    location_id: str | None
    custom_location_label: str | None = None
    social_setting_id: str | None
    trigger_channel: TriggerChannel
    trigger_visibility: Literal["visible", "not_visible", "uncertain"]
    current_activity: dict[str, Any]
    follow_up_context: str | None = None
    responsibility_selection_id: str | None = None
    next_responsibility: dict[str, Any]
    explicit_affordance_ids: list[str]
    runtime_fact_ids: list[str]


class FilterContext(SableModel):
    safety_status: Literal["clear"] = "clear"
    session: ExtractedSessionContext
    privacy: Literal["private", "public"] | None
    transport_state: Literal["none", "waiting", "moving", "stopped"]
    profile: CompiledProfile
    history: TaskHistory
    resolved_context: ResolvedContext | None = None


class CandidateSequence(SableModel):
    reset: ApprovedAction
    shift: ApprovedAction
    forward: ApprovedAction
    signature: str
    total_duration_seconds: int

    @property
    def actions(self) -> tuple[ApprovedAction, ApprovedAction, ApprovedAction]:
        return self.reset, self.shift, self.forward


SafetyLevel = Literal["clear", "concern", "urgent"]
SafetyReason = Literal[
    "possible_current_self_harm",
    "possible_current_suicide_intent",
    "possible_active_attempt",
    "possible_overdose",
    "possible_medical_emergency",
    "possible_immediate_violence",
    "possible_abuse_happening_now",
    "currently_driving",
    "unknown_immediate_danger",
]


class SafetyAssessment(SableModel):
    level: SafetyLevel
    reason: SafetyReason | None

    @model_validator(mode="after")
    def consistent(self) -> Self:
        if self.level == "clear" and self.reason is not None:
            raise ValueError("Clear safety state cannot include a reason")
        if self.level != "clear" and self.reason is None:
            raise ValueError("Non-clear safety state requires a reason")
        return self


def clear_safety() -> SafetyAssessment:
    return SafetyAssessment(level="clear", reason=None)


def unknown_safety() -> SafetyAssessment:
    return SafetyAssessment(level="concern", reason="unknown_immediate_danger")


class GeneratedTaskDraft(SableModel):
    stage: Stage
    instruction: str = Field(min_length=1, max_length=200)
    done_when: str = Field(min_length=1, max_length=120)
    estimated_seconds: int = Field(ge=1, le=1200)
    matched_preference_ids: list[str] = Field(max_length=20)

    @field_validator("instruction", "done_when")
    @classmethod
    def nonempty_text(cls, value: str) -> str:
        cleaned = " ".join(value.split())
        if not cleaned:
            raise ValueError("Task text cannot be empty")
        return cleaned

    @field_validator("matched_preference_ids")
    @classmethod
    def unique_preference_ids(cls, value: list[str]) -> list[str]:
        return list(dict.fromkeys(value))


class GeneratedTasksDraft(SableModel):
    status: Literal["tasks"]
    safety: SafetyAssessment
    positive_line: Any = None
    tasks: list[GeneratedTaskDraft] = Field(min_length=3, max_length=3)

    @model_validator(mode="after")
    def clear_for_tasks(self) -> Self:
        if self.safety.level != "clear":
            raise ValueError("Tasks require a clear safety state")
        return self


class GeneratedSafetyHoldDraft(SableModel):
    status: Literal["safety_hold"]
    safety: SafetyAssessment

    @model_validator(mode="after")
    def not_clear(self) -> Self:
        if self.safety.level == "clear":
            raise ValueError("A safety hold cannot have a clear safety state")
        return self


GeneratedSequenceDraft = Annotated[
    GeneratedTasksDraft | GeneratedSafetyHoldDraft,
    Field(discriminator="status"),
]


class GeneratedSequenceEnvelope(SableModel):
    """Provider-facing shape compatible with OpenAI strict structured outputs.

    OpenAI requires a root object with every property listed as required. The
    nullable, status-specific fields are converted into the smaller internal
    response variants immediately after parsing.
    """

    status: Literal["tasks", "safety_hold"]
    safety: SafetyAssessment
    positive_line: Any = None
    tasks: list[GeneratedTaskDraft] | None
    question: None
    message: None

    @model_validator(mode="after")
    def status_specific_fields(self) -> Self:
        if self.status == "tasks":
            if self.safety.level != "clear":
                raise ValueError("Tasks require a clear safety state")
            if self.tasks is None or len(self.tasks) != 3:
                raise ValueError("Tasks status requires exactly three tasks")
            if self.question is not None or self.message is not None:
                raise ValueError("Tasks status cannot include a question or message")
        else:
            if self.safety.level == "clear":
                raise ValueError("A safety hold cannot have a clear safety state")
            if self.positive_line is not None:
                raise ValueError("A safety hold cannot include a positive line")
            if any(value is not None for value in (self.tasks, self.question, self.message)):
                raise ValueError("Safety hold cannot include tasks, a question, or a message")
        return self

    def to_draft(self) -> GeneratedSequenceDraft:
        if self.status == "tasks":
            assert self.tasks is not None
            return GeneratedTasksDraft(
                status="tasks",
                safety=self.safety,
                positive_line=self.positive_line,
                tasks=self.tasks,
            )
        return GeneratedSafetyHoldDraft(status="safety_hold", safety=self.safety)


class RenderedTask(SableModel):
    action_id: str
    stage: Stage
    # Slot is derived from stage so every response carries the connected plan
    # contract without each construction site having to set it.
    slot: PlanSlot | None = None
    instruction: str
    done_when: str
    # Read-only compatibility for old signed regeneration payloads. New plans do
    # not populate or expose this catalog-era field to the model.
    mechanism_id: str | None = None
    task_family_id: str
    estimated_duration_seconds: int
    matched_preference_ids: list[str] = Field(default_factory=list, max_length=20)
    matched_context_ids: list[str] = Field(default_factory=list, max_length=20)
    avoided_preference_ids: list[str] = Field(default_factory=list, max_length=20)
    supports_next_responsibility: bool = False
    writing: WritingMetadata
    observable_completion: Literal[True] = True
    task_status: Literal["pending", "completed", "rejected"] = "pending"
    generated_at: str | None = None
    completed_at: str | None = None
    rejected_at: str | None = None
    task_order: int | None = Field(default=None, ge=0, le=2)
    replacement_for_action_id: str | None = None

    @model_validator(mode="after")
    def derive_slot(self) -> Self:
        if self.slot is None:
            self.slot = SLOT_FOR_STAGE[self.stage]
        return self


class TasksResponse(SableModel):
    status: Literal["tasks"] = "tasks"
    safety: SafetyAssessment = Field(default_factory=clear_safety)
    session_id: str
    sequence_id: str
    sequence_signature: str
    positive_line: str = Field(min_length=1, max_length=160)
    positive_line_source: Literal["model", "fallback"]
    positive_line_generated_at: str
    model_version: str
    tasks: list[RenderedTask] = Field(min_length=3, max_length=3)
    regeneration_token: str | None = None
    generation_source: Literal["direct_openai", "mock", "offline"]
    prompt_version: str
    generated_at: str
    original_input: str | None = None
    selected_moment: str | None = None
    additional_context: dict[str, Any] = Field(default_factory=dict)
    note: str | None = Field(default=None, max_length=240)
    plan_status: Literal["generated", "active", "saved", "closed", "superseded", "expired"] = (
        "generated"
    )
    expires_at: str | None = None
    first_opened_at: str | None = None
    last_opened_at: str | None = None

    @field_validator("positive_line")
    @classmethod
    def valid_positive_line(cls, value: str) -> str:
        validated = validate_positive_line(value)
        if validated is None:
            raise ValueError("Positive line failed validation")
        return validated


class SafetyHoldResponse(SableModel):
    status: Literal["safety_hold"] = "safety_hold"
    safety: SafetyAssessment
    reason_code: str


class FailureResponse(SableModel):
    status: Literal["failure"] = "failure"
    safety: SafetyAssessment = Field(default_factory=unknown_safety)
    reason_code: str
    message: str = "A safe, clear plan could not be generated."


GenerateSequenceResponse = (
    TasksResponse | SafetyHoldResponse | FailureResponse
)


class SafetyCheckRequest(SableModel):
    pain_text: str = Field(min_length=2, max_length=500)
    transport_state: Literal["none", "waiting", "moving", "stopped"] = "none"
    operating_equipment: bool = False


class ClearSafetyResponse(SableModel):
    status: Literal["clear"] = "clear"


SafetyCheckResponse = ClearSafetyResponse | SafetyHoldResponse


TaskFeedbackReason = Literal[
    "unavailable",
    "too_awkward",
    "too_repetitive",
    "too_difficult",
    "not_useful",
    "other",
]


class RegenerateSequenceRequest(SableModel):
    regeneration_token: str = Field(min_length=20, max_length=20_000)
    rejected_action_id: str = Field(min_length=2, max_length=120)
    reason: TaskFeedbackReason | None = None


class SableTaskWritingRequest(SableModel):
    content: str = Field(min_length=1, max_length=300)

    @field_validator("content")
    @classmethod
    def nonempty_content(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Writing content cannot be empty")
        return value


class SableVaultWriteResponse(SableModel):
    vault_entry_id: str
    saved_at: str


class PreferenceEffectivenessItem(SableModel):
    preference_id: str
    meaning: str
    suggested_count: int = Field(ge=0)
    completed_count: int = Field(ge=0)
    rejected_count: int = Field(ge=0)


class SignedRegenerationContext(SableModel):
    version: Literal[1] = 1
    profile_id: str
    sequence_id: str
    action_ids: list[str] = Field(min_length=3, max_length=3)
    context: FilterContext
    previous_tasks: list[RenderedTask] = Field(default_factory=list, max_length=3)
