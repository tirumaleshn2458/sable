# Sable documentation

How a private, single-session intervention app was designed, and why. These documents describe the reasoning, the data boundaries and the known gaps. The source code is in the rest of this repository.

## Contents

| Section | Document | What it covers |
| --- | --- | --- |
| Overview | [What Sable is](00-overview/what-sable-is.md) | The problem, the product and what it is not |
| Architecture | [System architecture](01-architecture/system-architecture.md) | Deployable units, runtime modes, request path |
| Data | [Data and privacy boundaries](02-data/data-and-privacy.md) | What is stored where, what is sent to the model, and what stays on the device |
| Systems | [Safety check](05-systems/safety-check.md) | How a message is screened before any task is generated |
| Systems | [Task generation](05-systems/task-generation.md) | How three tasks are produced and validated |
| Systems | [Accounts and sessions](05-systems/accounts-and-sessions.md) | Sign-in, cookies, refresh rotation |
| Decisions | [001 Keep the vault on the device](04-decisions/001-local-vault.md) | Why vault text is encrypted locally |
| Decisions | [002 Safety fails closed](04-decisions/002-safety-fails-closed.md) | Why a failed check blocks generation |
| Overview | [Tech stack](00-overview/tech-stack.md) | Choices and why |
| API | [API reference](03-api/api-reference.md) | Routes by job |
| Security | [Request protections](06-integrations-security/request-protections.md) | Limits, headers, rate limits |
| Security | [Model provider integration](06-integrations-security/model-provider-integration.md) | What leaves the system |
| Operations | [Deployment](07-infra-ops/deployment.md) | Hosting and environments |
| Operations | [Testing strategy](07-infra-ops/testing-strategy.md) | Layers and gaps |
| Operations | [Observability](07-infra-ops/observability.md) | What can be seen |
| Decisions | [003](04-decisions/003-llm-provider-interface.md), [004](04-decisions/004-hosted-model-in-production.md), [005](04-decisions/005-cookie-sessions-with-csrf.md) | Provider interface, production model, cookie sessions |
| Product | [Features](08-product/features.md) | What a person can do, by job |
| Style | [Documentation standard](STYLE.md) | Rules for these documents |
| Gaps | [Known gaps](known-gaps.md) | What is unfinished or limited |

## Conventions

- Claims point to the system or decision document that backs them.
- Numbers appear only where they are fixed in the code or configuration.
- No keys, hostnames, account identifiers or file names appear in these documents.
- Gaps are written as plainly as strengths.

## License

The documentation is licensed under CC BY 4.0, see [LICENSE](LICENSE.md). The source code is licensed under MIT, see the license file at the repository root.
