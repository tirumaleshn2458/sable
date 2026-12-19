# Request protections

[Docs](../README.md) › Integrations and security

## Goals

- Reject oversized and abusive requests early.
- Give browsers a strict default policy.

## Flow

| Layer | Behaviour |
| --- | --- |
| Body size | Requests over 16 KiB are refused with 413, by header and by bytes actually read. |
| Allowed hosts | Requests for other host names are refused when a host list is configured. |
| Cross-origin | Only listed origins, with credentials, and only GET, POST, PATCH, DELETE and OPTIONS. |
| Response headers | No-sniff, no framing, no referrer, no camera, microphone or location, and a content policy that allows only the app's own origin. |
| Rate limits | An in-memory limiter keyed by profile or address. Safety check and sequence generation allow 20 per minute, context extraction and regeneration allow 30, and registration allows 5. |

## Failure modes

| Failure | Behaviour |
| --- | --- |
| Limiter state lost on restart | Counters reset. |
| Several API processes | Each keeps its own counters, so the effective limit is higher. |

## Limits and known gaps

- The limiter is in process memory. It does not protect a multi-process deployment.
- Rate limits cover the routes listed above, not every route.
