# 003 Put the language model behind one interface

[Docs](../README.md) › Decisions

## Status

Accepted.

## Context

The product needs a language model for safety checks and task generation. Development needs to run without paid calls, and the provider may change.

## Options

| Option | Result |
| --- | --- |
| Call one provider directly | Simple, but tests and local work cost money and the provider is hard to swap. |
| One interface with several providers | More code, but every mode obeys the same contract. |

## Decision

The API depends on one provider interface with four operations: check safety, generate an intervention, generate a planned intervention, and repair an invalid planned intervention. A setting picks the mode: a mock for tests, a local terminal client, a direct Anthropic API client, or OpenAI.

## Consequences

- **Positive:** tests run without network calls, and a new provider needs one new class.
- **Negative:** each provider must produce the same structured output, so provider-specific features are not used.

## Revisit when

Provider-specific features become worth the loss of a shared contract.
