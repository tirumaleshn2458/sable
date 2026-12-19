# Observability

[Docs](../README.md) › Infrastructure and operations

## Goals

- Know whether the service is up and which mode it runs in.

## Flow

The health route reports database state, language model mode, model name and prompt version. A setting for logging generated task text exists and is refused outside local development.

## Limits and known gaps

- There is no application logging, metrics, tracing or alerting in the code.
- Beyond the health route, visibility depends on what the hosting platforms provide.
