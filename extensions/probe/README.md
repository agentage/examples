# probe

The probe is an agentage extension with one of every part kind: pages, ui, api, mcp, worker, store, cli, app and agents. It shows the shape that every extension copies, and it proves the kit on each release.

## Quick start

You need Node 22 or newer, npm 10 or newer and git. Run the commands in this folder.

```bash
npm ci
npm run verify
npx agentage extension check      # PASS probe <version> conforms
```

Use `npx agentage` here: the lock file pins the cli version.

## Parts

Each part is one folder that does one job and exports `create(ctx)`. The ui part exports a `widgets` map and the app part a root component.

| Part   | Source                  | Serves                                                                                |
| ------ | ----------------------- | ------------------------------------------------------------------------------------- |
| pages  | `src/pages`             | `/`: `probe {version} · {commit}`                                                     |
| ui     | `src/ui`                | `/ui/{version}/probe.js`, `harness.html`                                              |
| api    | `src/api`               | `GET /api/probe/echo`, `GET /api/probe/ticks`, `POST /api/probe/emit`, `openapi.json` |
| mcp    | `src/mcp`               | `POST /mcp`: tool `probe_echo`                                                        |
| worker | `src/worker`            | job `tick`, one row in `ticks` per minute                                             |
| store  | `migrations/`, `seeds/` | postgres                                                                              |
| cli    | `src/cli`               | `agentage ping [msg]`                                                                 |
| app    | `src/app`               | the shell page `/probe`                                                               |
| agents | `src/agents`            | agent `probe/echo`, one tool: `probe_echo`                                            |

All routes and scopes: [extensions reference](../../docs/reference/extensions.md#probe). Details of each part: [docs/parts.md](docs/parts.md).

The setting `mcp.listing` says who may list the MCP tools. `open` (the default) lists them with no token. `token` asks for a token.

## The `lite` database

`lite` is a SQLite database with one file for each user, declared under `agentage.databases` with its schema in `migrations/sqlite/lite/`. Locally the host applies the schema when it opens the file of a user. In the cloud the migrate job stores the files in the data service, and a user's file runs them when it opens next.

That needs kit 0.27.0 in the lock: with an older kit no file reaches the data service, and each call is `BAD_SQL`. The store entry never applies them. The code reaches the database through `ctx.db('lite')` and names no user: the host opens the file of the caller.

The api part serves `POST /api/probe/lite/entries`, `GET /api/probe/lite/entries` and `GET /api/probe/lite/whoami`.

A failed call answers `503 UNAVAILABLE` with `Retry-After` when it did not run (the data service cannot be reached, the database is locked), and `500 INTERNAL` with the message of the kit for every other failure: a fault of the package (a missing table, bad SQL), or a timeout. A timeout carries no `Retry-After`: its answer does not tell if a write landed.

A message of SQLite holds no value of a parameter.

## The `pg` database

`pg` is a postgres database with its own rows for each user, declared under `agentage.databases` with its schema in `migrations/postgres/pg/`. The kit adds the `owner` column and the row rule to each table, so no query names a user. The api part serves `POST /api/probe/pg/notes`, `GET /api/probe/pg/notes` and `DELETE /api/probe/pg/notes/:id`.

A host whose data service does not list `pg` answers `503 UNAVAILABLE` on these routes; the start and `/health` are not affected. Other failures answer as for `lite`.

## Checks

```bash
npm run verify                     # type-check, lint, format, tests with coverage, build
npx agentage extension check       # the kit's check rules
npx agentage extension up --docker # needs Docker; each part's /health is asserted
npm run test:e2e                   # needs Chromium: npx playwright install chromium
```

`up` starts the whole extension on ports 4280 and 4281, and `npx agentage extension down` removes it. Details: [docs/develop.md](docs/develop.md). The shared end-to-end gate lives in a private repo, so only maintainers run it.

## Acceptance

`npm run accept` walks the flow of a user with the cli: it starts its own daemon, installs this folder in dev mode, lists it, runs the first agent, reads the run, and checks that an endless run stops at its limit. It prints one `PASS` or `FAIL` line for each step and exits 0 only when every step passed. It uses test engines only, so it calls no model. Build first:

```bash
npm ci
npm run build
npm run accept
```

The agent steps need a cli that has the `agent` command.

| Env variable           | Meaning                                     | Default                      |
| ---------------------- | ------------------------------------------- | ---------------------------- |
| `AGENTAGE_BIN`         | the cli to test with                        | `node_modules/.bin/agentage` |
| `AGENTAGE_DAEMON_PORT` | the port of the own daemon; it must be free | `4299`                       |

The script sets `AGENTAGE_CONFIG_DIR` to a temp folder, so it never uses your own daemon, and it stops its daemon at the end. It is not part of `npm run verify` or of CI.

## Release

A merge to master that changes this folder releases it, with the version `YYYY.MDD.N` and the tag `probe@<version>`. See the [repo README](../../README.md#how-a-change-is-released). A change to this README, to `CLAUDE.md` or to `docs/` releases nothing.

## More

- [CLAUDE.md](CLAUDE.md): the rules for an agent that changes this folder.
- [agentage/kit](https://github.com/agentage/kit): the kit `@agentage/extension` that runs each part.

MIT. See [LICENSE](LICENSE).
