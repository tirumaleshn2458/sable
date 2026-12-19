import re
from dataclasses import dataclass
from typing import Literal

from app.sable.action_catalog import make_action
from app.sable.models import (
    ApprovedAction,
    MeaningfulOutcomeType,
    Responsibility,
    ResponsibilityType,
    Stage,
)

ResponsibilityField = Literal["label", "actionable_part"]


@dataclass(frozen=True)
class BoundedTemplateVariable:
    name: str
    source_field: ResponsibilityField
    maximum_characters: int
    possessive: bool = False


@dataclass(frozen=True)
class ResponsibilityActionTemplate:
    action_id: str
    allowed_responsibility_types: tuple[ResponsibilityType, ...]
    required_structured_fields: tuple[ResponsibilityField, ...]
    bounded_template_variables: tuple[BoundedTemplateVariable, ...]
    mechanism_id: str
    task_family_id: str
    instruction_template: str
    done_when_template: str


def _template(
    action_id: str,
    responsibility_type: ResponsibilityType,
    mechanism_id: str,
    task_family_id: str,
    instruction: str,
    done_when: str,
    *,
    needs_part: bool,
) -> ResponsibilityActionTemplate:
    fields: tuple[ResponsibilityField, ...] = (
        ("label", "actionable_part") if needs_part else ("label",)
    )
    variables = [
        BoundedTemplateVariable("label", "label", 80),
        BoundedTemplateVariable("possessive_label", "label", 80, possessive=True),
    ]
    if needs_part:
        variables.append(BoundedTemplateVariable("actionable_part", "actionable_part", 80))
    return ResponsibilityActionTemplate(
        action_id=action_id,
        allowed_responsibility_types=(responsibility_type,),
        required_structured_fields=fields,
        bounded_template_variables=tuple(variables),
        mechanism_id=mechanism_id,
        task_family_id=task_family_id,
        instruction_template=instruction,
        done_when_template=done_when,
    )


RESPONSIBILITY_ACTION_TEMPLATES = (
    _template(
        "forward_report_next_paragraph",
        "report_or_assignment",
        "report_paragraph_progress",
        "report_or_assignment",
        "Open {possessive_label} and complete the next unfinished paragraph.",
        "{label} has one more completed paragraph.",
        needs_part=False,
    ),
    _template(
        "forward_report_next_section",
        "report_or_assignment",
        "report_section_progress",
        "report_or_assignment",
        "Open {possessive_label} and complete one unfinished section.",
        "{label} has one more completed section.",
        needs_part=False,
    ),
    _template(
        "forward_study_recall",
        "studying",
        "study_recall",
        "studying",
        "Review {actionable_part} for {possessive_label}, then explain its main idea aloud.",
        "You can explain the main idea of {actionable_part} without looking.",
        needs_part=True,
    ),
    _template(
        "forward_study_question",
        "studying",
        "study_question",
        "studying",
        "Open {possessive_label} and complete one practice question about {actionable_part}.",
        "One practice question about {actionable_part} is complete.",
        needs_part=True,
    ),
    _template(
        "forward_work_document_paragraph",
        "work_document",
        "work_document_paragraph",
        "work_document",
        "Open {possessive_label} and complete the next unfinished paragraph.",
        "{label} has one more completed paragraph.",
        needs_part=False,
    ),
    _template(
        "forward_work_document_section",
        "work_document",
        "work_document_section",
        "work_document",
        "Open {possessive_label} and complete one unfinished section.",
        "{label} has one more completed section.",
        needs_part=False,
    ),
    _template(
        "forward_job_duty_complete",
        "shift_or_job_duty",
        "job_duty_completion",
        "shift_or_job_duty",
        "For {possessive_label}, complete this confirmed duty: {actionable_part}.",
        "{actionable_part} is complete for {label}.",
        needs_part=True,
    ),
    _template(
        "forward_job_duty_checkpoint",
        "shift_or_job_duty",
        "job_duty_checkpoint",
        "shift_or_job_duty",
        "Start {actionable_part} for {possessive_label} and reach its first observable checkpoint.",
        "The first observable checkpoint for {actionable_part} is complete.",
        needs_part=True,
    ),
    _template(
        "forward_shopping_basket",
        "shopping",
        "shopping_item_selected",
        "shopping",
        "Find {actionable_part} for {possessive_label} and put it in your basket.",
        "{actionable_part} is in your basket.",
        needs_part=True,
    ),
    _template(
        "forward_shopping_choice",
        "shopping",
        "shopping_item_chosen",
        "shopping",
        "Compare two available options for {actionable_part} in {possessive_label} and choose one.",
        "One option for {actionable_part} has been chosen.",
        needs_part=True,
    ),
    _template(
        "forward_workout_set",
        "workout",
        "workout_set",
        "workout",
        "Complete one planned set of {actionable_part} in {possessive_label}.",
        "One planned set of {actionable_part} is complete.",
        needs_part=True,
    ),
    _template(
        "forward_workout_interval",
        "workout",
        "workout_interval",
        "workout",
        "Complete one planned interval of {actionable_part} in {possessive_label}.",
        "One planned interval of {actionable_part} is complete.",
        needs_part=True,
    ),
    _template(
        "forward_appointment_gather",
        "appointment_preparation",
        "appointment_material_gathering",
        "appointment_preparation",
        (
            "Gather {actionable_part} for {possessive_label} and place it "
            "with your appointment materials."
        ),
        "{actionable_part} is with the materials for {label}.",
        needs_part=True,
    ),
    _template(
        "forward_appointment_verify",
        "appointment_preparation",
        "appointment_detail_verification",
        "appointment_preparation",
        (
            "Verify {actionable_part} for {possessive_label} and put the confirmed detail "
            "with your materials."
        ),
        "{actionable_part} is confirmed and stored with the appointment materials.",
        needs_part=True,
    ),
    _template(
        "forward_travel_step",
        "travel_continuation",
        "travel_step_completion",
        "travel_continuation",
        "Continue {possessive_label} by completing this confirmed travel step: {actionable_part}.",
        "{actionable_part} is complete for {label}.",
        needs_part=True,
    ),
    _template(
        "forward_travel_endpoint",
        "travel_continuation",
        "travel_endpoint_reached",
        "travel_continuation",
        "For {possessive_label}, safely reach the endpoint of this travel step: {actionable_part}.",
        "The endpoint of {actionable_part} has been reached.",
        needs_part=True,
    ),
    _template(
        "forward_household_complete",
        "household_task",
        "household_part_completion",
        "household_task",
        "For {possessive_label}, complete this specific household task: {actionable_part}.",
        "{actionable_part} is complete for {label}.",
        needs_part=True,
    ),
    _template(
        "forward_household_ready",
        "household_task",
        "household_result_ready",
        "household_task",
        "Finish {actionable_part} for {possessive_label} and leave the result ready to use.",
        "{actionable_part} is finished and its result is ready to use.",
        needs_part=True,
    ),
)

REPORT_PATTERN = re.compile(r"\b(report|assignment|essay|paper|lab|worksheet)\b", re.I)
WORK_DOCUMENT_PATTERN = re.compile(
    r"\b(document|report|proposal|spreadsheet|deck|presentation|brief|memo)\b", re.I
)
JOB_DUTY_PATTERN = re.compile(r"\b(shift|job|duty|ticket|queue|customer|station)\b", re.I)


def canonical_responsibility_type(
    responsibility: Responsibility,
) -> ResponsibilityType | None:
    source_type = responsibility.type or responsibility.responsibility_type
    label = responsibility.description or responsibility.label or ""
    source_id = responsibility.id or source_type
    direct_aliases: dict[str, ResponsibilityType] = {
        "work": "shift_or_job_duty",
        "study": "studying",
        "exercise": "workout",
        "travel": "travel_continuation",
        "personal_task": "household_task",
    }
    if source_type in direct_aliases:
        return direct_aliases[source_type]
    if source_type in {
        "report_or_assignment",
        "studying",
        "work_document",
        "shift_or_job_duty",
        "shopping",
        "workout",
        "appointment_preparation",
        "travel_continuation",
        "household_task",
    }:
        return source_type
    if source_id in {"report_or_assignment", "assignment"}:
        return "report_or_assignment"
    if source_id in {"studying", "study"}:
        return "report_or_assignment" if REPORT_PATTERN.search(label) else "studying"
    if source_id == "work_document":
        return "work_document"
    if source_id in {"shift_or_job_duty", "job_duty"}:
        return "shift_or_job_duty"
    if source_id == "work":
        if WORK_DOCUMENT_PATTERN.search(label):
            return "work_document"
        if JOB_DUTY_PATTERN.search(label):
            return "shift_or_job_duty"
        return "shift_or_job_duty"
    aliases: dict[str, ResponsibilityType] = {
        "shopping": "shopping",
        "workout": "workout",
        "exercise": "workout",
        "appointment_preparation": "appointment_preparation",
        "appointment": "appointment_preparation",
        "travel_continuation": "travel_continuation",
        "travel": "travel_continuation",
        "household_task": "household_task",
    }
    return aliases.get(source_id) if source_id is not None else None


def _clean(value: str, maximum: int) -> str:
    return " ".join(value.strip().rstrip(".").split())[:maximum]


def _possessive(value: str) -> str:
    if re.match(r"^(my|your|the|a|an)\b", value, re.I):
        return value
    first = value[:1].lower() + value[1:]
    return f"your {first}"


def missing_responsibility_fields(responsibility: Responsibility) -> tuple[str, ...]:
    responsibility_type = canonical_responsibility_type(responsibility)
    if responsibility_type is None:
        return ("responsibility_type",)
    relevant = [
        item
        for item in RESPONSIBILITY_ACTION_TEMPLATES
        if responsibility_type in item.allowed_responsibility_types
    ]
    if not relevant:
        return ("responsibility_type",)
    missing: set[str] = set()
    for template in relevant:
        for field in template.required_structured_fields:
            if not getattr(responsibility, field):
                missing.add(field)
    return tuple(sorted(missing))


def render_responsibility_actions(
    responsibility: Responsibility | None,
) -> tuple[ApprovedAction, ...]:
    if responsibility is None:
        return ()
    responsibility_type = canonical_responsibility_type(responsibility)
    if responsibility_type is None:
        return ()
    rendered: list[ApprovedAction] = []
    for template in RESPONSIBILITY_ACTION_TEMPLATES:
        if responsibility_type not in template.allowed_responsibility_types:
            continue
        if any(not getattr(responsibility, name) for name in template.required_structured_fields):
            continue
        variables: dict[str, str] = {}
        for variable in template.bounded_template_variables:
            source = getattr(responsibility, variable.source_field)
            if not source:
                variables = {}
                break
            value = _clean(source, variable.maximum_characters)
            variables[variable.name] = _possessive(value) if variable.possessive else value
        if not variables:
            continue
        rendered.append(
            make_action(
                template.action_id,
                Stage.FORWARD,
                template.mechanism_id,
                template.task_family_id,
                "responsibility_progress",
                MeaningfulOutcomeType.RESPONSIBILITY_PROGRESS,
                template.instruction_template.format_map(variables),
                template.done_when_template.format_map(variables),
                authorization="next_responsibility",
                responsibilities=(responsibility_type,),
                transport=("none", "waiting", "stopped"),
                starts=("ready_for_activity",),
                creates=("responsibility_started",),
                duration=20,
                essential=True,
            )
        )
    return tuple(rendered)
