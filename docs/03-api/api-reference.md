# API reference

[Docs](../README.md) › API

## Purpose

The routes the clients call, grouped by job. Paths are relative to the API prefix. Request and response bodies are validated by typed models, and unknown shapes are rejected.

## Accounts and sessions

| Route | Job |
| --- | --- |
| POST register | Create an account and send a verification code |
| POST verify-email | Confirm the email |
| POST login | Sign in with email and password |
| POST google, POST apple | Sign in with a provider token |
| POST refresh | Exchange the refresh token for a new pair |
| POST logout, POST logout-all | End this session, or every session |
| POST change-password, POST reset-password | Password changes |
| GET me | The signed-in account |
| GET and PATCH profile | Read and update the profile |

## Safety and generation

| Route | Job |
| --- | --- |
| POST safety-check | Classify the situation text before anything is generated |
| POST extract-context | Turn the situation text into structured context |
| POST generate-sequence | Produce the three tasks |
| POST regenerate-sequence | Produce a replacement sequence |
| GET sequences/current, GET sequences/{id} | Read a sequence |
| POST sequences/{id}/save, close, supersede | Change a sequence's state |

## Interventions and sessions

| Route | Job |
| --- | --- |
| POST interventions, interventions/generate | Start and generate an intervention |
| POST interventions/{id}/open-tasks, finish | Move through its tasks |
| GET interventions/{id}/status | Current state |
| POST sessions/complete | Mark a session complete |

## History, progress and deletion

| Route | Job |
| --- | --- |
| GET me/history, GET me/history/{id} | Read past sessions |
| DELETE me/history, DELETE me/history/{id} | Delete past sessions |
| GET me/progress | Progress summary |
| POST vault/task-writing, DELETE vault | Save and clear task-writing entries |
| DELETE data | Delete the account's data |

## Health

| Route | Job |
| --- | --- |
| GET health | Reports the database state, the language model mode and model name, and the prompt version |

## Limits and known gaps

- This is a reference for readers, not generated from the code, and it can drift. Some development-only routes are left out.
