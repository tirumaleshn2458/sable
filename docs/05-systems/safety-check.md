# Safety check

[Docs](../README.md) › Systems

## Goals

- Screen what a person writes before any task is generated.
- Treat an unavailable or unreadable check as a failed check.
- Keep the check separate from task generation, so a safety result never depends on the generation prompt.

## Flow

1. **Local check.** The client runs a pattern-based check on the text before sending anything. The web app and the mobile app each carry their own copy.
2. **Gate.** The safety endpoint requires a signed-in session that has passed the adult gate and finished onboarding. It is rate limited per profile.
3. **Hard holds.** Before any model is called, the endpoint holds the request in two cases: the client says the person is operating equipment, or the text indicates the person is driving. Both return an urgent result.
4. **Model classification.** Otherwise the text goes to the selected provider for a transient classification. A concern result returns a hold with a route to higher support.
5. **Generation repeats the driving check.** The generation endpoint checks for driving again and records the hold, so a client that skips the safety call cannot reach generation in that state.

## Results

| Outcome | Reason | Effect |
| --- | --- | --- |
| Pass | Classifier found no concern | The client may request tasks. |
| Hold, urgent | Operating equipment or driving | No tasks. An urgent hold is shown. |
| Hold, concern | Classifier flagged a concern | No tasks. The person is routed to support. |
| Hold, concern | Provider failed | No tasks. See [Safety fails closed](../04-decisions/002-safety-fails-closed.md). |
| Hold, concern | Provider returned an unreadable result | No tasks. |

## Failure modes

| Failure | Behaviour |
| --- | --- |
| Provider outage | Every request is held until the provider returns. |
| Classifier misses a concern | The person receives tasks. The local check and the generation prompt are the only other screens. |
| Local check bypassed | The server still screens the text. |

## Limits and known gaps

- The pattern check and the driving check are keyword and pattern based. They do not understand meaning.
- The classifier is a model. Its misses and false alarms have not been measured in this repository.
- The in-memory rate limiter is per process.
