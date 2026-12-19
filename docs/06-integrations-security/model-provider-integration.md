# Model provider integration

[Docs](../README.md) › Integrations and security

## Goals

- Send the provider only what a call needs.
- Keep a provider failure from producing unsafe output.

## Flow

1. The situation text goes to the safety check. See [Safety check](../05-systems/safety-check.md).
2. If it passes, the text and the structured context go to generation. See [Task generation](../05-systems/task-generation.md).
3. The response must parse into the typed task model. On the intervention path, an invalid response gets one repair attempt, then a fixed, reviewed fallback set of tasks. On the sequence path, an invalid response is a failure.
4. Calls have a configured timeout between 1 and 60 seconds.

## Data that leaves the system

The situation text is sent to the provider for both calls. See [Data and privacy](../02-data/data-and-privacy.md).

## Failure modes

| Failure | Behaviour |
| --- | --- |
| Provider timeout or error | The sequence path returns a failure. The intervention path returns the reviewed fallback. |
| Terminal mode without a login | The service refuses to start. |

## Limits and known gaps

- A provider outage stops sequence generation. There is no second provider in production.
