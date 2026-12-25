# Parts

Each part of the probe, its source, what it serves, and its scopes and limits. A scope is the
permission a token must carry: `probe:read` or `probe:write`. The full contracts are
[`openapi.json`](../openapi.json) for the api part and [`probe.mcpc.json`](../probe.mcpc.json) for
the mcp part.

The kit is the library [`@agentage/extension`](https://github.com/agentage/kit). It owns the servers, ports,
`/health` and discovery. It also owns the response format, the store connection, the scheduler and
the command line.

## pages

Source: [`src/pages`](../src/pages/index.ts).

- `/` shows `probe {version} · {commit}`.

## ui

Source: [`src/ui`](../src/ui/index.ts). The widget is `<probe-echo>`, written in React on
`@agentage/widget`.

- `/ui/{version}/probe.js` serves the widget bundle.
- `harness.html` is a test page for the widget.

## app

Source: [`src/app`](../src/app/index.tsx). One root component for the shell, built by the
kit into `dist/app` (`agentage-extension app`, the last step of `npm run build`). It imports only
`react`, `@agentage/extension/app` and `@agentage/components` components by subpath: no `fetch(`, no
`localStorage`, no stylesheet import.

- The nav row: `agentage.app` in `package.json`, title `Probe`, icon `radar`, order 10.
- Ping calls `useAppHost().api('/echo?msg=hi')` (the `X-Agentage-App: probe` header) and shows
  `pong hi`; Notify sends one notice; Details calls `openTab('details')`, and the Details tab
  of the right panel shows `probe details` (a `PanelTab`); the Draft input keeps its value in `useAppState('draft')`.
- `npm run build` leaves `src/app` out of `tsc`; `extension up` builds it on each save and reloads
  only the app.

## api

Source: [`src/api`](../src/api/index.ts).

- `GET /api/probe/echo?msg=` needs `probe:read`. `msg` is 1 to 200 characters. The setting `echo.prefix` (default empty) is put before `msg` with one space: prefix `hey` and `msg=hi` answer `hey hi`.
- `GET /api/probe/ticks?limit=&cursor=` returns ticks, newest first. The default limit is 50. A limit
  above 200 is clamped to 200.
- `GET /api/probe/ticks` needs no token.
- `POST /api/probe/emit` needs `probe:write`. With `exit`, the part answers 202 and then stops
  cleanly. The estate starts it again. Local `up` does not, so call it last.
- `emit` also accepts `fail`. It throws after the log, span and event rows are written. The
  answer is 500 with the error code `INTERNAL`.
- `POST /api/probe/lite/entries` needs `probe:write` and takes `{ "label": "text" }` with 1 to 100 characters. It answers 201 with the `id` of the new row.
- `GET /api/probe/lite/entries` needs `probe:read` and returns the newest 100 rows.
- `GET /api/probe/lite/whoami` needs `probe:read` and returns the number of rows of the caller.
- The three `lite` routes use the `lite` database, one SQLite file for each user. No query names a user.
- A failed call of `ctx.db()` on these routes answers `503 UNAVAILABLE` with `Retry-After` when the call did not run (`UNAVAILABLE`, `BUSY`), and `500 INTERNAL` with the message of the kit for every other failure (`TIMEOUT`, `BAD_SQL`, ...), with no `Retry-After`.
- `POST /api/probe/pg/notes` needs `probe:write` and takes `{ "body": "text" }` with 1 to 500 characters. It answers 201 with the `id` of the new row.
- `GET /api/probe/pg/notes` needs `probe:read` and returns the newest 100 rows of the caller.
- `DELETE /api/probe/pg/notes/:id` needs `probe:write`. It answers 404 when the caller has no such row.
- The three `pg` routes use the `pg` database, a postgres database for each user (table `notes`). No query names a user. On a host whose data service does not list `pg` they answer `503 UNAVAILABLE` with `Retry-After`; the other routes and `/health` stay up.
- `openapi.json` describes these routes.

## mcp

Source: [`src/mcp`](../src/mcp/index.ts).

- `POST /mcp` serves the tool `probe_echo`. It needs `probe:read`.
- `msg` is up to 200 characters. The tool answers `pong <msg>`.
- The tool list is in [`probe.mcpc.json`](../probe.mcpc.json).

## worker

Source: [`src/worker`](../src/worker/index.ts).

- The job `tick` runs every minute. Each run writes one row in `ticks`.
- The job `actor` runs every minute and polls the store for 50 s (each 2 s). It answers each open ask of
  `actor_asks` for the user who asked: `grant` is `ctx.grantFor(sub)`; `write` inserts the note
  `actor <run>` and `read` lists the newest 100 notes of the user's `pg` database, each inside `ctx.runAs(sub, { run })`.
  The result holds counts, the run ids of the `actor ` notes and the code of a refusal
  (`CONSENT_NEEDED`, `FORBIDDEN`, `UNAVAILABLE`, ...), never another note body.
- The manifest grant is `system: { scopes: [probe:read, probe:write], parts: [worker] }`. A host gives
  the actor key only when its config grants it (agentage/apphosts `build.json` `actors`); with no key
  every ask answers `UNAVAILABLE`.

## actor (api)

- `POST /api/probe/actor/asks` needs `probe:write` and takes `{ "op": "grant" | "write" | "read", "run": "<id>" }`
  (`run` follows the run id rule of auth). It answers 201 with the `id` of the ask of the caller.
- `GET /api/probe/actor/asks/:id` needs `probe:read` and returns `{ id, state: open | done, result }`;
  404 for an ask of another user.
- `actor_asks` names the user (`agentage.hostData`): op, run id and result codes only; a row goes after one hour.

## store

Source: [`migrations/`](../migrations), [`seeds/`](../seeds).

- The store is postgres.
- The api image's `node dist/store/migrate.js` applies the migrations and seeds.
- `migrations/sqlite/` is not the store's: the store entry never applies it. Locally the host applies each file when it opens the database of a user (`lite`). In the cloud the migrate job stores the files in the data service, and a user's file runs them when it opens next. That needs kit 0.27.0 in the lock of the release.

## cli

Source: [`src/cli`](../src/cli/index.ts).

- `agentage ping [msg]` prints `pong`. With a message it prints `pong <msg>`.

## agents

- One file for each agent in `src/agents/{name}.agent.md`: front matter (`name`, `title`, `description`, `tools`, `model`, `limits`, `surface`), then the prompt.
- `tools` names tools of this extension. `limits` holds `turns`, `seconds` and `credits`.
- `probe/echo` calls the tool `probe_echo` one time and answers with its result.
- A local host lists the agents in its host document and runs them: `agentage agent run probe/echo <question>`.
