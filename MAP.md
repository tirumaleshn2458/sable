# Documentation map

[Home](README.md) › Map

Every document, grouped by section.

```mermaid
flowchart LR
  S00["00 Overview"] --> S01["01 Architecture"]
  S01 --> S02["02 Data"]
  S01 --> S03["03 API"]
  S01 --> S05["05 Core systems"]
  S05 --> S04["04 Decisions"]
  S05 --> S06["06 Security"]
  S05 --> S07["07 Operations"]
  S00 --> S08["08 Product"]
```

| Section | Documents |
|---|---|
| **00 Overview** | [What Sable is](docs/00-overview/what-sable-is.md) · [Tech stack](docs/00-overview/tech-stack.md) |
| **01 Architecture** | [System architecture](docs/01-architecture/system-architecture.md) |
| **02 Data** | [Data and privacy boundaries](docs/02-data/data-and-privacy.md) |
| **03 API** | [API reference](docs/03-api/api-reference.md) |
| **04 Decisions** | [001 Local vault](docs/04-decisions/001-local-vault.md) · [002 Safety fails closed](docs/04-decisions/002-safety-fails-closed.md) · [003 Provider interface](docs/04-decisions/003-llm-provider-interface.md) · [004 Hosted model in production](docs/04-decisions/004-hosted-model-in-production.md) · [005 Cookie sessions with CSRF](docs/04-decisions/005-cookie-sessions-with-csrf.md) |
| **05 Core systems** | [Safety check](docs/05-systems/safety-check.md) · [Task generation](docs/05-systems/task-generation.md) · [Accounts and sessions](docs/05-systems/accounts-and-sessions.md) |
| **06 Integrations and security** | [Request protections](docs/06-integrations-security/request-protections.md) · [Model provider integration](docs/06-integrations-security/model-provider-integration.md) |
| **07 Infrastructure and operations** | [Deployment](docs/07-infra-ops/deployment.md) · [Testing strategy](docs/07-infra-ops/testing-strategy.md) · [Observability](docs/07-infra-ops/observability.md) |
| **08 Product** | [Features](docs/08-product/features.md) |
| **Reference** | [Known gaps](docs/known-gaps.md) · [Documentation standard](docs/STYLE.md) · [Glossary](GLOSSARY.md) · [Changelog](CHANGELOG.md) · [Setup](SETUP.md) · [Operations](OPERATIONS.md) · [Security](SECURITY.md) |
