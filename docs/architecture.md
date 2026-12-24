# Architecture

Five example extensions. Each one shows a part of the kit. The test ones run on the `test` app host.

```mermaid
flowchart LR
  clients["CLI, browser, AI clients"] --> probe
  clients --> fixture
  clients --> boundary
  nightly["Nightly end-to-end run"] --> breaker
  probe --- ps[("Postgres store, lite, pg")]
  boundary --- bs[("SQLite: jobs, notes")]
  boundary -->|"egress check"| github["GitHub API"]
  breaker --- ks[("Postgres store, flag, pg, repo")]
  breaker -->|"token attempt"| probe
  cli["CLI on one machine"] --> neighbor
  neighbor --- ns[("SQLite: notes, journal")]
```

Each part checks its token itself. On a cloud host the auth service issues the tokens, and the databases under `agentage.databases` live in the data service.

| Extension  | Parts                                        | Stores                                                     | Calls                                                                                | Runs on             |
| ---------- | -------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------- |
| `probe`    | pages, ui, api, mcp, worker, store, cli, app | Postgres store; `lite` (SQLite), `pg` (Postgres)           | its data service                                                                     | `test`              |
| `fixture`  | pages, api, app                              | none                                                       | none                                                                                 | `test`              |
| `boundary` | api, worker                                  | `jobs` (global SQLite), `notes` (SQLite)                   | GitHub API and addresses that the boundary must refuse (worker)                      | `test`              |
| `breaker`  | api, store                                   | Postgres store; `flag`, `pg`, `repo`                       | its data service, its own api and the api of `probe`, all as attempts that must fail | `test`              |
| `neighbor` | mcp, cli                                     | `notes`, `journal` (SQLite); shares a setting and a secret | none                                                                                 | a local daemon only |

Routes, tools, settings and databases by name: [reference/extensions.md](reference/extensions.md). Rows and versions of the hosts live in `agentage/apphosts` (private).
