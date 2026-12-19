from dataclasses import dataclass

from app.ai.models import GenerationContext, TaskInputSchema, TaskPlan, TaskPlanItem
from app.protocols.library import APPROVED_PROTOCOLS, select_protocols
from app.protocols.taxonomy import ImmediateObjective, SituationMode, TaskType


@dataclass(frozen=True)
class PlanTemplateItem:
    protocol_id: str
    task_type: TaskType
    purpose: str
    required_elements: tuple[str, ...]
    estimated_minutes: int
    input_schema: TaskInputSchema


def build_task_plan(context: GenerationContext, query: str) -> TaskPlan:
    constraints = {item.value for item in context.labels.constraints}
    candidates = select_protocols(
        mode=context.labels.mode,
        objective=context.labels.objective,
        constraints=constraints,
        recently_used=set(context.summary.recent_protocol_ids[:5]),
        limit=16,
    )
    candidate_ids = [protocol.protocol_id for protocol in candidates]
    template = _template_for_context(context, query)
    items = [_plan_item(item) for item in _compatible_items(template, constraints)]
    return TaskPlan(
        recognition_goal=_recognition_goal(context),
        protocol_candidates=candidate_ids,
        items=items[:3],
    )


def _compatible_items(
    template: tuple[PlanTemplateItem, ...], constraints: set[str]
) -> tuple[PlanTemplateItem, ...]:
    selected: list[PlanTemplateItem] = []
    for item in template:
        protocol = APPROVED_PROTOCOLS[item.protocol_id]
        if protocol.incompatible_constraints.intersection(constraints):
            continue
        if "digital_only" in constraints and protocol.requires_human_support:
            continue
        if item.task_type not in protocol.allowed_task_types:
            continue
        selected.append(item)
    if len(selected) >= 3:
        return tuple(selected[:3])
    for item in _safe_filler_template():
        protocol = APPROVED_PROTOCOLS[item.protocol_id]
        if protocol.incompatible_constraints.intersection(constraints):
            continue
        if "digital_only" in constraints and protocol.requires_human_support:
            continue
        if item not in selected:
            selected.append(item)
        if len(selected) == 3:
            break
    return tuple(selected[:3])


def _plan_item(item: PlanTemplateItem) -> TaskPlanItem:
    return TaskPlanItem(
        protocol_id=item.protocol_id,
        task_type=item.task_type,
        purpose=item.purpose,
        required_elements=list(item.required_elements),
        estimated_minutes=item.estimated_minutes,
        input_schema=item.input_schema,
    )


def _recognition_goal(context: GenerationContext) -> str:
    objective = context.labels.objective
    if objective == ImmediateObjective.STOP_PROFILE_CHECKING:
        return "Separate the urge to check from the information already available."
    if objective == ImmediateObjective.SEPARATE_FACT_FROM_ASSUMPTION:
        return "Separate what happened from what the mind is adding."
    if objective == ImmediateObjective.REDUCE_IMPULSIVE_RESPONSE:
        return "Move permanent words out of the highest-anger moment."
    if objective == ImmediateObjective.RETURN_TO_SLEEP:
        return "Separate the need for relief from a decision that can wait until tomorrow."
    if objective in {ImmediateObjective.RETURN_TO_WORK, ImmediateObjective.RETURN_TO_STUDY}:
        return "Move attention from the contact urge back to one defined task."
    if objective == ImmediateObjective.PREPARE_FOR_UNCERTAINTY:
        return "Prepare for uncertainty without asking them for an answer tonight."
    return "Separate the feeling from the action to contact them."


def _template_for_context(
    context: GenerationContext, query: str
) -> tuple[PlanTemplateItem, ...]:
    objective = context.labels.objective
    mode = context.labels.mode
    lowered = query.casefold()
    if mode == SituationMode.CHECKING_PROFILE:
        return _profile_checking_template()
    if objective == ImmediateObjective.SEPARATE_FACT_FROM_ASSUMPTION:
        return _fact_assumption_template()
    if objective == ImmediateObjective.REDUCE_IMPULSIVE_RESPONSE:
        return _angry_response_template()
    if objective == ImmediateObjective.PREPARE_FOR_UNCERTAINTY or "why" in lowered:
        return _uncertainty_template()
    if objective in {ImmediateObjective.RETURN_TO_WORK, ImmediateObjective.RETURN_TO_STUDY}:
        return _reentry_template(objective)
    if objective == ImmediateObjective.RETURN_TO_SLEEP:
        return _sleep_template()
    return _base_prevent_contact_template()


def _base_prevent_contact_template() -> tuple[PlanTemplateItem, ...]:
    return (
        PlanTemplateItem(
            "unsent_expression",
            TaskType.UNSENT_MESSAGE,
            "Capture the message without sending it.",
            ("long-text field", "must state that the message is not sent"),
            3,
            TaskInputSchema(
                component="long_text",
                placeholder="Write the message exactly as you would have sent it…",
                maximum_length=3000,
                autosave=True,
            ),
        ),
        PlanTemplateItem(
            "needs_identification",
            TaskType.SINGLE_SELECT,
            "Name the expected outcome before sending.",
            ("single-select options", "expected response"),
            1,
            TaskInputSchema(
                component="single_select",
                options=[
                    {"id": "positive_response", "label": "They respond positively"},
                    {"id": "rejection", "label": "They reject it"},
                    {"id": "no_response", "label": "They do not respond"},
                    {"id": "unknown", "label": "I do not know"},
                ],
            ),
        ),
        PlanTemplateItem(
            "decision_delay",
            TaskType.RECONSIDER_TIME,
            "Choose when to reconsider the message.",
            ("single-select options", "custom date-time option"),
            1,
            TaskInputSchema(
                component="single_select_with_custom_datetime",
                options=[
                    {"id": "tomorrow_morning", "label": "Tomorrow morning"},
                    {"id": "tomorrow_evening", "label": "Tomorrow evening"},
                    {"id": "two_days", "label": "In two days"},
                    {"id": "custom", "label": "Choose a time"},
                ],
            ),
        ),
    )


def _safe_filler_template() -> tuple[PlanTemplateItem, ...]:
    return (
        *_base_prevent_contact_template(),
        PlanTemplateItem(
            "affect_labeling",
            TaskType.SINGLE_SELECT,
            "Name the immediate state cue.",
            ("single-select options", "non-clinical state cue"),
            1,
            TaskInputSchema(
                component="single_select",
                options=["Lonely", "Angry", "Uncertain", "High urge"],
            ),
        ),
        PlanTemplateItem(
            "implementation_intention",
            TaskType.IF_THEN_PLAN,
            "Create a rule for the next urge.",
            ("if-then plan field", "next urge"),
            2,
            TaskInputSchema(
                component="if_then_plan",
                placeholder="If the urge comes back, then I will...",
                maximum_length=240,
            ),
        ),
        PlanTemplateItem(
            "behavioral_reentry",
            TaskType.SINGLE_SELECT,
            "Choose one concrete digital return point.",
            ("single-select options", "specific digital return point"),
            5,
            TaskInputSchema(
                component="single_select",
                options=[
                    {"id": "open_document", "label": "Open one work or study document"},
                    {"id": "clear_screenshots", "label": "Clear five old screenshots"},
                    {"id": "organize_files", "label": "Organize five files"},
                    {"id": "close_thread", "label": "Close the conversation thread"},
                ],
            ),
        ),
    )


def _sleep_template() -> tuple[PlanTemplateItem, ...]:
    return (
        PlanTemplateItem(
            "unsent_expression",
            TaskType.UNSENT_MESSAGE,
            "Put the message somewhere private.",
            ("long-text field", "must state not sent"),
            3,
            TaskInputSchema(
                component="long_text",
                placeholder="Write the message exactly as you would have sent it…",
                maximum_length=3000,
                autosave=True,
            ),
        ),
        PlanTemplateItem(
            "needs_identification",
            TaskType.SINGLE_SELECT,
            "Name what sending is expected to change tonight.",
            ("single-select options", "expected response"),
            1,
            TaskInputSchema(
                component="single_select",
                options=[
                    {"id": "positive_response", "label": "They respond positively"},
                    {"id": "rejection", "label": "They reject it"},
                    {"id": "no_response", "label": "They do not respond"},
                    {"id": "unknown", "label": "I do not know"},
                ],
            ),
        ),
        PlanTemplateItem(
            "decision_delay",
            TaskType.RECONSIDER_TIME,
            "Move the decision out of tonight.",
            ("single-select options", "custom date-time option"),
            1,
            TaskInputSchema(
                component="single_select_with_custom_datetime",
                options=[
                    {"id": "tomorrow_morning", "label": "Tomorrow morning"},
                    {"id": "tomorrow_evening", "label": "Tomorrow evening"},
                    {"id": "two_days", "label": "In two days"},
                    {"id": "custom", "label": "Choose a time"},
                ],
            ),
        ),
    )


def _fact_assumption_template() -> tuple[PlanTemplateItem, ...]:
    return (
        PlanTemplateItem(
            "digital_redirect",
            TaskType.ACTION,
            "Stop the visible trigger from reopening.",
            ("mute or close the account", "until tomorrow"),
            1,
            TaskInputSchema(component="action"),
        ),
        PlanTemplateItem(
            "fact_assumption_separation",
            TaskType.LIST_BUILDER,
            "List only visible facts.",
            ("list-builder field", "facts only"),
            3,
            TaskInputSchema(
                component="long_text",
                placeholder="List only what you actually saw...",
                maximum_length=1000,
                autosave=True,
            ),
        ),
        PlanTemplateItem(
            "affect_labeling",
            TaskType.SINGLE_SELECT,
            "Name the assumption being added.",
            ("single-select options", "assumption labels"),
            1,
            TaskInputSchema(
                component="single_select",
                options=[
                    "They have moved on",
                    "I was replaced",
                    "I need to investigate",
                    "I do not know what it means",
                ],
            ),
        ),
    )


def _profile_checking_template() -> tuple[PlanTemplateItem, ...]:
    return (
        PlanTemplateItem(
            "stimulus_control",
            TaskType.SINGLE_SELECT,
            "Block another check for a selected period.",
            ("single-select options", "closed access duration"),
            1,
            TaskInputSchema(
                component="single_select",
                options=[
                    {"id": "one_hour", "label": "One hour"},
                    {"id": "tonight", "label": "Until tomorrow morning"},
                    {"id": "two_days", "label": "Two days"},
                    {"id": "custom", "label": "Choose a time"},
                ],
            ),
        ),
        PlanTemplateItem(
            "implementation_intention",
            TaskType.IF_THEN_PLAN,
            "Create a rule for the next checking urge.",
            ("if-then plan field", "next profile-check urge"),
            2,
            TaskInputSchema(
                component="if_then_plan",
                placeholder="If I want to check again, then I will...",
                maximum_length=240,
            ),
        ),
        PlanTemplateItem(
            "behavioral_reentry",
            TaskType.SINGLE_SELECT,
            "Select one specific digital action to return to.",
            ("single-select options", "five-minute digital task"),
            5,
            TaskInputSchema(
                component="single_select",
                options=[
                    {"id": "clear_screenshots", "label": "Clear five old screenshots"},
                    {"id": "organize_files", "label": "Organize five files"},
                    {"id": "reply_nonurgent", "label": "Reply to one non-urgent message"},
                    {"id": "open_document", "label": "Open one work or study document"},
                ],
            ),
        ),
    )


def _uncertainty_template() -> tuple[PlanTemplateItem, ...]:
    return (
        PlanTemplateItem(
            "unsent_expression",
            TaskType.SHORT_TEXT,
            "Capture the exact question without asking it.",
            ("short-text field", "question is not sent"),
            2,
            TaskInputSchema(
                component="short_text",
                placeholder="Write the exact question...",
                maximum_length=240,
                autosave=True,
            ),
        ),
        PlanTemplateItem(
            "uncertainty_preparation",
            TaskType.LIST_BUILDER,
            "Prepare for possible responses.",
            ("list-builder field", "include no response"),
            4,
            TaskInputSchema(
                component="long_text",
                placeholder="List three possible responses, including no response...",
                maximum_length=1000,
                autosave=True,
            ),
        ),
        PlanTemplateItem(
            "limited_reframing",
            TaskType.SINGLE_SELECT,
            "Check whether an answer changes tomorrow.",
            ("single-select options", "tomorrow action"),
            1,
            TaskInputSchema(
                component="single_select",
                options=[
                    "No response would change tonight",
                    "Only a clear apology would matter tomorrow",
                    "Any answer would create another question",
                    "I can decide tomorrow without asking",
                ],
            ),
        ),
    )


def _angry_response_template() -> tuple[PlanTemplateItem, ...]:
    return (
        PlanTemplateItem(
            "unsent_expression",
            TaskType.UNSENT_MESSAGE,
            "Capture the uncensored message privately.",
            ("long-text field", "must state not sent"),
            3,
            TaskInputSchema(
                component="long_text",
                placeholder="Write the uncensored message here...",
                maximum_length=3000,
                autosave=True,
            ),
        ),
        PlanTemplateItem(
            "fact_assumption_separation",
            TaskType.LONG_TEXT,
            "Rewrite only observable facts.",
            ("second long-text field", "facts only"),
            4,
            TaskInputSchema(
                component="long_text",
                placeholder="Rewrite only what happened, without conclusions...",
                maximum_length=1000,
                autosave=True,
            ),
        ),
        PlanTemplateItem(
            "decision_delay",
            TaskType.RECONSIDER_TIME,
            "Select a time to reconsider the message.",
            ("single-select options", "custom date-time option"),
            1,
            TaskInputSchema(
                component="single_select_with_custom_datetime",
                options=[
                    {"id": "tomorrow_morning", "label": "Tomorrow morning"},
                    {"id": "tomorrow_evening", "label": "Tomorrow evening"},
                    {"id": "two_days", "label": "In two days"},
                    {"id": "custom", "label": "Choose a time"},
                ],
            ),
        ),
    )


def _reentry_template(objective: ImmediateObjective) -> tuple[PlanTemplateItem, ...]:
    label = "study" if objective == ImmediateObjective.RETURN_TO_STUDY else "work"
    return (
        PlanTemplateItem(
            "stimulus_control",
            TaskType.SINGLE_SELECT,
            "Put contact or checking out of reach briefly.",
            ("single-select options", "closed access duration"),
            1,
            TaskInputSchema(
                component="single_select",
                options=[
                    {"id": "fifteen_minutes", "label": "Fifteen minutes"},
                    {"id": "one_hour", "label": "One hour"},
                    {"id": "tonight", "label": "Until tomorrow morning"},
                ],
            ),
        ),
        PlanTemplateItem(
            "implementation_intention",
            TaskType.IF_THEN_PLAN,
            f"Create a rule for returning to {label}.",
            ("if-then plan field", f"next {label} step"),
            2,
            TaskInputSchema(
                component="if_then_plan",
                placeholder=f"If I drift back to them, then I will open one {label} task...",
                maximum_length=240,
            ),
        ),
        PlanTemplateItem(
            "behavioral_reentry",
            TaskType.SINGLE_SELECT,
            f"Choose one specific {label} action.",
            ("single-select options", f"specific {label} action"),
            5,
            TaskInputSchema(
                component="single_select",
                options=[
                    {"id": "open_document", "label": f"Open one {label} document"},
                    {"id": "first_paragraph", "label": "Work on the first paragraph"},
                    {"id": "one_problem", "label": "Solve one problem"},
                    {"id": "sort_files", "label": "Sort the next five files"},
                ],
            ),
        ),
    )
