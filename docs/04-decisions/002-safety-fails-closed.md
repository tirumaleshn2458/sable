# 002 Safety fails closed

[Docs](../README.md) › Decisions

## Status

Accepted.

## Context

Task generation should not run on text that has not been screened. The screen depends on a model provider that can fail or answer badly.

## Options

| Option | Result |
| --- | --- |
| Fail open: continue when the check cannot run | The person always gets tasks, including when the text was never screened. |
| Fail closed: stop when the check cannot run | Unscreened text never reaches generation. Everyone is held during an outage. |

## Decision

A provider error and an unreadable provider answer both produce a hold with a concern result. No tasks are generated.

## Consequences

- **Positive:** there is no path to generation without a completed screen.
- **Negative:** a provider outage blocks everyone, including people who would have passed.

## Revisit when

Outages become frequent enough that people are held more often than the risk they guard against would justify.
