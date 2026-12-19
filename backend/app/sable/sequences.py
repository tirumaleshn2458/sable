from itertools import product

from app.sable.filtering import structured_context_ids
from app.sable.models import ApprovedAction, CandidateSequence, FilterContext, Stage


def connected(left: ApprovedAction, right: ApprovedAction) -> bool:
    return bool(set(left.creates_state_ids).intersection(right.starts_from_state_ids))


def sequence_signature(actions: tuple[ApprovedAction, ApprovedAction, ApprovedAction]) -> str:
    return "->".join(action.task_family_id for action in actions)


def build_candidate_sequences(
    eligible: dict[Stage, list[ApprovedAction]],
    context: FilterContext,
    limit: int = 15,
) -> list[CandidateSequence]:
    candidates: list[CandidateSequence] = []
    maximum = context.profile.preferred_duration.maximum_seconds
    recent_signatures = set(context.history.recent_sequence_signatures)
    for reset, shift, forward in product(
        eligible[Stage.RESET], eligible[Stage.SHIFT], eligible[Stage.FORWARD]
    ):
        actions = (reset, shift, forward)
        if len({action.action_id for action in actions}) != 3:
            continue
        if len({action.mechanism_id for action in actions}) != 3:
            continue
        if len({action.task_family_id for action in actions}) != 3:
            continue
        if len({action.primary_purpose_id for action in actions}) != 3:
            continue
        if not connected(reset, shift) or not connected(shift, forward):
            continue
        duration = sum(action.estimated_duration_seconds for action in actions)
        if duration > maximum:
            continue
        signature = sequence_signature(actions)
        candidates.append(
            CandidateSequence(
                reset=reset,
                shift=shift,
                forward=forward,
                signature=signature,
                total_duration_seconds=duration,
            )
        )

    recent_mechanisms = set(context.history.recent_mechanism_ids)
    recent_families = set(context.history.recent_task_family_ids)
    responsibility = context.session.next_responsibility.get("id")
    minimum = context.profile.preferred_duration.minimum_seconds
    current_context_ids = structured_context_ids(context)

    def rank(item: CandidateSequence) -> tuple[object, ...]:
        actions = item.actions
        responsibility_match = any(
            action.authorization_mode == "next_responsibility"
            and responsibility in action.supported_responsibility_ids
            for action in actions
        )
        repetition = sum(
            action.mechanism_id in recent_mechanisms or action.task_family_id in recent_families
            for action in actions
        )
        repeated_sequence = item.signature in recent_signatures
        context_fit = sum(
            len(set(action.preferred_context_ids).intersection(current_context_ids))
            for action in actions
        )
        under_minimum = max(0, minimum - item.total_duration_seconds)
        friction = sum(action.setup_seconds + action.step_count * 10 for action in actions)
        return (
            not responsibility_match,
            -context_fit,
            repeated_sequence,
            repetition,
            under_minimum,
            friction,
            item.signature,
            tuple(action.action_id for action in actions),
        )

    candidates.sort(key=rank)
    diverse: list[CandidateSequence] = []
    action_sets: set[tuple[str, ...]] = set()
    for candidate in candidates:
        action_ids = tuple(action.action_id for action in candidate.actions)
        if action_ids in action_sets:
            continue
        diverse.append(candidate)
        action_sets.add(action_ids)
        if len(diverse) >= limit:
            break
    return diverse
