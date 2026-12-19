# Glossary

[Home](README.md) › Glossary

| Term | Meaning |
|---|---|
| **Moment** | The situation a person is in when they open Sable, such as the urge to contact an ex. |
| **Situation text** | The short description the person writes, up to 500 characters. |
| **Task** | One small action Sable suggests. Each is small enough to start at once. |
| **Sequence** | The three tasks returned for one moment, with a positive line. |
| **Positive line** | A short encouraging line returned with a sequence. |
| **Safety check** | The screening that runs before any task is generated. |
| **Hold** | The result of a failed or flagged safety check. No tasks are returned. Urgent holds cover driving and operating equipment. |
| **Fails closed** | A failed, unavailable or unreadable check counts as a hold, never as a pass. |
| **Adult gate** | A check stored on the profile. Safety and generation endpoints require an adult, onboarded session. |
| **Preference profile** | The preferences, hard limits and writing preference a person chose in onboarding. |
| **Hard limit** | A thing a person never wants suggested. It is carried into every step of generation. |
| **Vault** | A place to write things the person does not want to send. |
| **Provider layer** | The single interface through which the backend reaches a language model. |
| **Mock mode** | Deterministic responses from an approved catalog, with no external credentials. The development default. |
| **Pilot** | A small deployment where the build is served by the API on one port and exposed through a tunnel. It requires the hosted model. |
| **Prompt version** | The version of the generation prompt, recorded with each sequence. |
| **Diagnostic record** | One record per generation, with request identifier, model, latency, token counts and validation codes. It does not hold the situation text. |
| **CSRF token** | A token sent with state-changing requests so a foreign page cannot make them. |
| **Legacy access code** | An eight-digit code path kept for development, testing and migration. |
