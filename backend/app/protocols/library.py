from dataclasses import dataclass

from app.protocols.taxonomy import ImmediateObjective, SituationMode, TaskType

PROTOCOL_LIBRARY_VERSION = "2026-07-19.sable-protocols.v2"


@dataclass(frozen=True)
class ProtocolDefinition:
    protocol_id: str
    version: int
    name: str
    description: str
    allowed_objectives: frozenset[ImmediateObjective]
    allowed_modes: frozenset[SituationMode]
    incompatible_constraints: frozenset[str]
    allowed_task_types: frozenset[TaskType]
    requires_human_support: bool = False
    review_status: str = "approved"
    active: bool = True

    @property
    def supported_task_types(self) -> frozenset[TaskType]:
        return self.allowed_task_types

    @property
    def contraindications(self) -> frozenset[str]:
        return self.incompatible_constraints


def _protocol(
    protocol_id: str,
    name: str,
    description: str,
    objectives: set[ImmediateObjective],
    modes: set[SituationMode],
    task_types: set[TaskType],
    incompatible_constraints: set[str] | None = None,
    requires_human_support: bool = False,
) -> ProtocolDefinition:
    return ProtocolDefinition(
        protocol_id=protocol_id,
        version=1,
        name=name,
        description=description,
        allowed_objectives=frozenset(objectives),
        allowed_modes=frozenset(modes),
        incompatible_constraints=frozenset(incompatible_constraints or set()),
        allowed_task_types=frozenset(task_types),
        requires_human_support=requires_human_support,
    )


CONTACT = {
    SituationMode.WANT_TO_TEXT,
    SituationMode.MISS_THEM,
    SituationMode.ANGRY_RESPONSE,
    SituationMode.WANT_CLOSURE,
}
TRIGGER = {
    SituationMode.SAW_SOMETHING,
    SituationMode.REMINDED_OF_THEM,
    SituationMode.CHECKING_PROFILE,
}
FOCUS = {SituationMode.CANNOT_FOCUS, SituationMode.OTHER}
ALL_MODES = set(SituationMode)

CONTACT_OBJECTIVES = {
    ImmediateObjective.PREVENT_CONTACT,
    ImmediateObjective.DELAY_DECISION,
    ImmediateObjective.RETURN_TO_SLEEP,
    ImmediateObjective.PROCESS_UNSENT_EXPRESSION,
    ImmediateObjective.PREPARE_FOR_UNCERTAINTY,
}
TRIGGER_OBJECTIVES = {
    ImmediateObjective.HANDLE_TRIGGER,
    ImmediateObjective.STOP_PROFILE_CHECKING,
    ImmediateObjective.SEPARATE_FACT_FROM_ASSUMPTION,
}
REENTRY_OBJECTIVES = {
    ImmediateObjective.RETURN_TO_WORK,
    ImmediateObjective.RETURN_TO_STUDY,
}
ALL_OBJECTIVES = set(ImmediateObjective)

APPROVED_PROTOCOLS: dict[str, ProtocolDefinition] = {
    item.protocol_id: item
    for item in (
        _protocol(
            "stimulus_control",
            "Stimulus Control",
            "Creates friction between an urge and the risky action.",
            CONTACT_OBJECTIVES | TRIGGER_OBJECTIVES,
            CONTACT | TRIGGER,
            {TaskType.ACTION, TaskType.TIMER, TaskType.SINGLE_SELECT},
            {"currently_driving"},
        ),
        _protocol(
            "urge_delay",
            "Urge Delay",
            "Turns immediate action into a timed delay.",
            CONTACT_OBJECTIVES | TRIGGER_OBJECTIVES,
            CONTACT | TRIGGER,
            {TaskType.TIMER, TaskType.URGE_SCALE},
        ),
        _protocol(
            "unsent_expression",
            "Unsent Expression",
            "Captures the exact message privately without sending.",
            CONTACT_OBJECTIVES
            | {ImmediateObjective.REDUCE_IMPULSIVE_RESPONSE},
            CONTACT,
            {TaskType.UNSENT_MESSAGE, TaskType.LONG_TEXT, TaskType.SHORT_TEXT},
        ),
        _protocol(
            "affect_labeling",
            "Affect Labeling",
            "Names the immediate state cue without diagnosis.",
            ALL_OBJECTIVES,
            ALL_MODES,
            {TaskType.SINGLE_SELECT, TaskType.SHORT_TEXT},
        ),
        _protocol(
            "self_distancing",
            "Self-distancing",
            "Separates the feeling from the next action.",
            ALL_OBJECTIVES,
            ALL_MODES,
            {TaskType.SHORT_TEXT, TaskType.IF_THEN_PLAN},
        ),
        _protocol(
            "fact_assumption_separation",
            "Fact and Assumption Separation",
            "Separates visible facts from interpretations.",
            TRIGGER_OBJECTIVES
            | CONTACT_OBJECTIVES
            | {ImmediateObjective.REDUCE_IMPULSIVE_RESPONSE},
            CONTACT | TRIGGER,
            {TaskType.LIST_BUILDER, TaskType.LONG_TEXT, TaskType.SINGLE_SELECT},
        ),
        _protocol(
            "implementation_intention",
            "Implementation Intention",
            "Turns the next urge into an if-then rule.",
            ALL_OBJECTIVES,
            ALL_MODES,
            {TaskType.IF_THEN_PLAN},
        ),
        _protocol(
            "digital_redirect",
            "Digital Redirect",
            "Replaces a risky digital action with a private digital action.",
            CONTACT_OBJECTIVES | TRIGGER_OBJECTIVES,
            CONTACT | TRIGGER,
            {
                TaskType.ACTION,
                TaskType.DIGITAL_REMINDER,
                TaskType.SHORT_TEXT,
                TaskType.RECONSIDER_TIME,
            },
        ),
        _protocol(
            "behavioral_reentry",
            "Behavioral Re-entry",
            "Defines one bounded work, study, care, or digital task.",
            REENTRY_OBJECTIVES | CONTACT_OBJECTIVES | TRIGGER_OBJECTIVES,
            ALL_MODES,
            {TaskType.ACTION, TaskType.TIMER, TaskType.SINGLE_SELECT},
        ),
        _protocol(
            "environment_change",
            "Environment Change",
            "Changes the immediate environment to reduce exposure.",
            ALL_OBJECTIVES,
            ALL_MODES,
            {TaskType.ACTION},
            {"currently_driving"},
        ),
        _protocol(
            "needs_identification",
            "Needs Identification",
            "Separates the immediate need from the impulse.",
            ALL_OBJECTIVES,
            ALL_MODES,
            {TaskType.SINGLE_SELECT, TaskType.SHORT_TEXT},
        ),
        _protocol(
            "uncertainty_preparation",
            "Uncertainty Preparation",
            "Prepares for multiple possible outcomes without seeking an answer now.",
            {
                ImmediateObjective.PREPARE_FOR_UNCERTAINTY,
                ImmediateObjective.DELAY_DECISION,
                ImmediateObjective.PREVENT_CONTACT,
            },
            CONTACT,
            {TaskType.LIST_BUILDER, TaskType.SINGLE_SELECT, TaskType.IF_THEN_PLAN},
        ),
        _protocol(
            "limited_reframing",
            "Limited Reframing",
            "Tests one narrow interpretation without forced positivity.",
            ALL_OBJECTIVES,
            ALL_MODES,
            {TaskType.SHORT_TEXT, TaskType.SINGLE_SELECT},
        ),
        _protocol(
            "social_support",
            "Social Support",
            "Offers optional human support with a complete digital alternative.",
            ALL_OBJECTIVES,
            ALL_MODES,
            {TaskType.HUMAN_OR_DIGITAL_CHOICE},
            requires_human_support=True,
        ),
        _protocol(
            "decision_delay",
            "Decision Delay",
            "Moves a decision to a later time.",
            {
                ImmediateObjective.DELAY_DECISION,
                ImmediateObjective.PREVENT_CONTACT,
                ImmediateObjective.RETURN_TO_SLEEP,
                ImmediateObjective.PREPARE_FOR_UNCERTAINTY,
            },
            CONTACT | TRIGGER,
            {TaskType.TIMER, TaskType.DIGITAL_REMINDER, TaskType.RECONSIDER_TIME},
        ),
        _protocol(
            "trigger_mapping",
            "Trigger Mapping",
            "Identifies the concrete trigger and the next risky action.",
            TRIGGER_OBJECTIVES | CONTACT_OBJECTIVES,
            CONTACT | TRIGGER,
            {TaskType.SINGLE_SELECT, TaskType.LIST_BUILDER, TaskType.SHORT_TEXT},
        ),
    )
}


def select_protocols(
    mode: SituationMode,
    constraints: set[str],
    recently_used: set[str] | None = None,
    limit: int = 3,
    objective: ImmediateObjective | None = None,
) -> list[ProtocolDefinition]:
    recent = recently_used or set()
    eligible = [
        protocol
        for protocol in APPROVED_PROTOCOLS.values()
        if protocol.active
        and protocol.review_status == "approved"
        and mode in protocol.allowed_modes
        and (objective is None or objective in protocol.allowed_objectives)
        and not protocol.incompatible_constraints.intersection(constraints)
        and not ("digital_only" in constraints and protocol.requires_human_support)
    ]
    eligible.sort(key=lambda protocol: (protocol.protocol_id in recent, protocol.protocol_id))
    return eligible[:limit]
