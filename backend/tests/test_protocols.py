from app.protocols.library import APPROVED_PROTOCOLS, select_protocols
from app.protocols.taxonomy import ImmediateObjective, SituationMode


def test_library_contains_only_reviewed_active_protocols() -> None:
    assert set(APPROVED_PROTOCOLS) == {
        "stimulus_control",
        "urge_delay",
        "unsent_expression",
        "affect_labeling",
        "self_distancing",
        "fact_assumption_separation",
        "implementation_intention",
        "digital_redirect",
        "behavioral_reentry",
        "environment_change",
        "needs_identification",
        "uncertainty_preparation",
        "limited_reframing",
        "social_support",
        "decision_delay",
        "trigger_mapping",
    }
    assert all(
        item.active and item.review_status == "approved" for item in APPROVED_PROTOCOLS.values()
    )
    assert all(item.allowed_objectives for item in APPROVED_PROTOCOLS.values())


def test_selection_respects_digital_only_and_driving() -> None:
    selected = select_protocols(
        SituationMode.WANT_TO_TEXT,
        {"digital_only", "currently_driving"},
        limit=20,
    )
    ids = {item.protocol_id for item in selected}
    assert "social_support" not in ids
    assert "stimulus_control" not in ids
    assert "environment_change" not in ids


def test_selection_filters_by_objective() -> None:
    selected = select_protocols(
        SituationMode.WANT_CLOSURE,
        set(),
        objective=ImmediateObjective.PREPARE_FOR_UNCERTAINTY,
        limit=20,
    )
    ids = {item.protocol_id for item in selected}
    assert "uncertainty_preparation" in ids
    assert all(
        ImmediateObjective.PREPARE_FOR_UNCERTAINTY in item.allowed_objectives
        for item in selected
    )


def test_selection_deprioritizes_recent_protocols() -> None:
    selected = select_protocols(
        SituationMode.WANT_TO_TEXT,
        set(),
        recently_used={"affect_labeling"},
        limit=3,
    )
    assert "affect_labeling" not in {item.protocol_id for item in selected}
