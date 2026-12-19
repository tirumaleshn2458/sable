# Testing strategy

[Docs](../README.md) › Infrastructure and operations

## Goals

- Catch regressions before they reach a person who is already struggling.
- Run every check with one command.

## Layers

| Layer | Tooling | Covers |
| --- | --- | --- |
| API | pytest | Accounts, sessions, safety, generation, repositories, configuration, static serving |
| Language model | pytest with the mock provider | Prompt content, parsing, repair, the direct generation flow |
| Web | Vitest, Playwright | Components, and end-to-end flows in a browser |
| Mobile | Jest | Screens and logic |
| Static checks | ruff, mypy, ESLint, TypeScript | Style and types |

One script runs the web checks, then the API checks.

## Limits and known gaps

- Tests use the mock provider, so no test measures the quality of real model output.
- No pipeline runs the tests automatically on each change.
