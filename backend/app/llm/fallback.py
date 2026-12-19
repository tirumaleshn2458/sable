from app.schemas.intervention import InterventionResult

FIXED_INTERVENTION = InterventionResult.model_validate(
    {
        "note": (
            "You are not making a relationship decision while your nervous system is "
            "activated."
        ),
        "tasks": [
            {
                "slot": "interrupt",
                "title": "Wait ten minutes",
                "instruction": "Keep this plan visible and let the timer finish.",
                "timer_seconds": 600,
            },
            {
                "slot": "process",
                "title": "Write it here",
                "instruction": "Keep the message in the private vault. Do not send it.",
                "timer_seconds": None,
            },
            {
                "slot": "act",
                "title": "Change your physical state",
                "instruction": "Stand up, drink water, and move to another room.",
                "timer_seconds": None,
            },
        ],
    }
)
