# 004 Require the hosted model in pilot and production

[Docs](../README.md) › Decisions

## Status

Accepted.

## Context

The mock and terminal modes are for development. A pilot running on a mock would look healthy and give canned answers.

## Options

| Option | Result |
| --- | --- |
| Allow any mode everywhere | Easy to misconfigure a live deployment. |
| Refuse other modes outside development | The service will not start misconfigured. |

## Decision

In pilot and production the settings validator rejects any language model mode except OpenAI. It also requires the two signing secrets to be at least 32 characters and not the development defaults, requires access tokens to expire before refresh tokens, and rejects logging of generated task text.

## Consequences

- **Positive:** a bad deployment fails at startup instead of serving wrong answers.
- **Negative:** local pilot rehearsals need a real key.

## Revisit when

A second hosted provider is supported in production.
