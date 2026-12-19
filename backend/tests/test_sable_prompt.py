from app.sable.direct_planner import direct_prompt

OBVIOUS_LOGISTICS_SEQUENCES = (
    (
        "Open the car door.",
        "Walk to the gym entrance.",
        "Start your workout.",
    ),
    (
        "Sit at your desk.",
        "Open your laptop.",
        "Begin working.",
    ),
    (
        "Put on your shoes.",
        "Walk outside.",
        "Go to work.",
    ),
    (
        "Pick up your bag.",
        "Enter the building.",
        "Start studying.",
    ),
)

INTERVENTION_VALUE_SEQUENCES = (
    (
        "Close the conversation and lock your phone.",
        "Play one familiar song as you walk inside.",
        "Begin with two minutes of your warm-up.",
    ),
    (
        "Put the triggering photo out of view.",
        "Carry a glass of water to your desk.",
        "Write the next three sentences of your report.",
    ),
    (
        "Close the social media post.",
        "Wash your face with cool water.",
        "Reply to the first unanswered work email.",
    ),
)


def _sequence_block(label: str, index: int, tasks: tuple[str, ...]) -> str:
    return f"{label} {index}:\n" + "\n".join(f"- {task}" for task in tasks)


def test_prompt_prominently_requires_intervention_value() -> None:
    prompt = direct_prompt()
    required = (
        "INTERVENTION VALUE — NON-NEGOTIABLE",
        "Do not generate obvious logistical actions the user would naturally perform anyway",
        "The plan must reduce the emotional friction",
        "Would this action still be useful if the user already knew exactly where to go",
        "Each task must add real intervention value",
    )

    for text in required:
        assert text in prompt
    assert prompt.index(required[0]) < prompt.index("RESET\n")


def test_prompt_rejects_every_obvious_logistics_sequence_fixture() -> None:
    prompt = direct_prompt()

    for index, sequence in enumerate(OBVIOUS_LOGISTICS_SEQUENCES, 1):
        assert _sequence_block("Rejected sequence", index, sequence) in prompt


def test_prompt_preserves_every_intervention_value_sequence_fixture() -> None:
    prompt = direct_prompt()

    for index, sequence in enumerate(INTERVENTION_VALUE_SEQUENCES, 1):
        assert _sequence_block("Quality sequence", index, sequence) in prompt


def test_prompt_corrects_reset_shift_and_forward_independently() -> None:
    prompt = direct_prompt()
    stage_rules = (
        "Reset must not simply be the first logistical movement toward the responsibility.",
        "It must not merely describe travel to the obvious destination.",
        "Forward must identify one small, concrete, low-friction first unit.",
    )

    for rule in stage_rules:
        assert rule in prompt


def test_prompt_contains_the_complete_intervention_self_check() -> None:
    prompt = direct_prompt()
    questions = (
        "Is this more useful than telling the user what they already know?",
        "Does it add intervention value?",
        "Does it address the emotional obstacle?",
        "Does it reduce starting friction?",
        "Would the user likely do this automatically anyway?",
        "Is it merely describing navigation or routine logistics?",
        "Does Forward define a small, concrete first unit?",
        "Does Reset interrupt the trigger or emotional loop?",
        "Does Shift create a meaningful transition rather than just movement?",
        "Does the full sequence feel like an intervention rather than directions?",
    )

    for index, question in enumerate(questions, 1):
        assert f"{index}. {question}" in prompt


def test_prompt_preserves_existing_nonnegotiable_rules() -> None:
    prompt = direct_prompt()
    preserved = (
        "Return safety_hold",
        "Never ask the user a follow-up question.",
        "For every non-safety input, return tasks rather than declining",
        "Return exactly three tasks in this order: reset, shift, forward.",
        "Every done_when must describe an observable fact",
        "Do not invent a person, object, room, destination, responsibility, resource",
        "Do not contact, confront, monitor, or investigate the triggering person.",
        "Do not mention Sable, this plan, stage labels, screens, task cards, checkboxes",
        "Treat every entry in RECENT TASKS TO AVOID as a strict exclusion",
        "never decline solely because of task history",
        "Treat the phone only as an available tool",
        "Return JSON only, without explanation or markdown.",
    )

    for rule in preserved:
        assert rule in prompt


def test_prompt_never_offers_failure_for_an_ordinary_request() -> None:
    prompt = direct_prompt()

    assert "exactly one status: tasks or safety_hold" in prompt
    assert "tasks, safety_hold, or failure" not in prompt
    assert "return failure" not in prompt.casefold()
    assert "never decline solely because of task history" in prompt


def test_prompt_requires_one_restrained_sequence_level_positive_line() -> None:
    prompt = direct_prompt()
    required = (
        "POSITIVE GROUNDING LINE",
        "exactly one sequence-level positive_line",
        "one sentence of approximately 8–20 words",
        "acknowledge the pain without amplifying it",
        "Do not add a positive line to individual tasks",
        "Never generate a positive_line for safety_hold",
        "Set positive_line to null",
        'use "them" unless the user explicitly supplied another reference',
        'use "healing," "closure," "nervous system," "trauma,"',
    )
    for rule in required:
        assert rule in prompt
