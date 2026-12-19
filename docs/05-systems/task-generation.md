# Task generation

[Docs](../README.md) › Systems

## Goals

- Return exactly three small tasks that fit the person's moment.
- Respect the person's hard limits and chosen preferences.
- Never return a half-valid answer.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../assets/readme/tasks-flow-dark.svg">
  <img alt="Four steps: check on the device, safety check, generate, validate and save." src="../../assets/readme/tasks-flow-light.svg" width="100%">
</picture>

## Inputs

The request carries the moment type, the situation text (up to 500 characters), where the person is, how private the place is, whether they are travelling, their next responsibility, a compiled profile of the preferences they chose in onboarding, and a bounded history of recent tasks. The history lets the generator avoid repeating or re-offering tasks the person rejected.

## Flow

1. **Context.** The backend turns the request into a filter context and a resolved context. Hard limits and exclusions from the profile are carried into every later step.
2. **Mode.** The configured mode decides the path.
   - *Mock and offline:* a deterministic path that selects from an approved catalog of actions, filtered against the context and checked for quality and for how well the three actions connect.
   - *OpenAI:* the direct path. It builds a prompt from the context, calls the model once with a structured output schema, and validates the answer.
3. **Validation.** The answer is checked against the request: the three stages, instruction wording, length, repeated instructions, and the context it was asked to respect, including driving. Only a fully valid answer is rendered into tasks.
4. **Response.** The API returns three tasks with a positive line, or a failure response. The sequence is stored with the model, prompt version and validation result.
5. **Replacement and regeneration.** A person can replace a task or regenerate the sequence. Regeneration is signed, and rejected tasks are passed back in so the next answer avoids them.

## Diagnostics

Each generation writes one diagnostic record: request identifier, model, prompt version, number of provider calls, latency, token counts, validation codes, and hashes of the prompt context and of each generated instruction. Task text is logged only if a configuration switch is turned on.

## Failure modes

| Failure | Behaviour |
| --- | --- |
| Provider error or timeout | The direct path returns a failure response. It does not fall back to the catalog. |
| Invalid structured output | Treated as a failure. The diagnostic record carries the validation codes. |
| No catalog action fits the context | The catalog path returns a failure response that lists why. |
| Unsupported mode | A failure response. |

## Limits and known gaps

- The direct path makes one provider call and does not retry.
- Validation checks structure, wording rules and context rules. It cannot judge whether a task is good for a given person.
- Generation depends on a third-party model provider.
- The generation endpoint is rate limited per profile and per process.
