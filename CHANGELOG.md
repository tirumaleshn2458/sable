# Changelog

[Home](README.md) › Changelog

What changed while this project was prepared for publication. The project's earlier history is not part of this repository, so no earlier dates are claimed.

| When | Milestone |
|---|---|
| Dec 2026 | Repository published with an MIT license for the code and CC BY 4.0 for the documentation |
| Dec 2026 | Credentials removed from the project files before publication. The sample data script now reads its password from the environment |
| Dec 2026 | Design documentation written: overview, architecture, data, API, systems, five decisions, security, operations and known gaps |
| Dec 2026 | Setup guide added for Windows, macOS and Linux. The old overview moved to the operations guide |
| Dec 2026 | The mobile launch screen label was corrected to show the project's name |

## Corrections before publication

| Area | Change | Why |
|---|---|---|
| Privacy notes | The README, architecture and security notes now say that the situation text goes to the model provider and is stored, and that account vault entries are plain text | Earlier notes said only coarse buckets and metadata were sent and stored, which the code does not do ([data and privacy](docs/02-data/data-and-privacy.md)) |
| Mobile README | A claim that the app has no account, analytics or cloud vault was replaced with a pointer to the security notes | It contradicted the code |
| Failure behavior | The model provider documentation now says the intervention path falls back to a reviewed fixed task set after one repair attempt, while the sequence path returns a failure | An earlier draft said a provider failure returns no tasks on every path |
