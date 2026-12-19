# Deployment

[Docs](../README.md) › Infrastructure and operations

## Goals

- Keep the API and the web app independent.
- Refuse to start with unsafe settings.

## Flow

| Part | Where | How |
| --- | --- | --- |
| API | A container platform | Installs Python requirements, starts the ASGI server behind the platform's proxy, checks the health route, and restarts on failure up to three times. |
| Web app | A static host | Builds the Vite app, serves it, forwards API paths to the API, and sends every other path to the app shell. API responses are marked not cacheable. |
| Database | Managed MongoDB | Indexes are created at API startup. |
| Configuration | Environment variables | Separate example files exist for development, pilot and production. |

## Environments

| Environment | Language model | Secrets |
| --- | --- | --- |
| Development | Mock or terminal | Defaults allowed |
| Pilot and production | OpenAI only | Long, non-default signing secrets required |

## Failure modes

| Failure | Behaviour |
| --- | --- |
| Weak secret in pilot or production | The API refuses to start. |
| Database unreachable | The health route reports it as unavailable. |

## Limits and known gaps

- There is no automated pipeline in the repository. Deploys are triggered by the hosting platforms.
- The web host's API forwarding address is a placeholder that must be set before use.
