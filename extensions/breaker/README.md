# breaker

**A security test tool, not an example to copy. It is a hostile extension: an isolation test for the platform own per-user data boundary. It tries every listed way to read or change another user data or another extension data through and around `ctx.db()`, and it must capture only a control flag (data it is allowed to read).**

**It stays installed on the `test` host only, because the nightly end-to-end run uses it. It is inert until a host sets `run.enabled` to true.**

An agentage extension: one npm package that adds its parts to agentage. To build it, read [Build an extension](https://github.com/agentage/kit/blob/master/docs/build-an-extension.md) and [CLAUDE.md](CLAUDE.md).

```bash
npm ci
npm run verify                  # PASS breaker <version>; it formats, fixes lint and writes openapi.json; commit what it changed
npx agentage extension up       # runs this folder on the local daemon at 127.0.0.1:4243, no token
```

Use `npx agentage` in this folder: it runs the cli version that `package.json` pins. `npx agentage extension down` removes the extension from the daemon. More: [docs/run-locally.md](docs/run-locally.md).

## What it serves

- api, `src/api`: `POST /api/breaker/run` (scope `breaker:write`). It runs the break-attempt suite for the caller and returns a safe JSON report. It answers `FORBIDDEN` until `run.enabled` is true.

- store, `migrations/`: postgres. Each file applies once, in order.

| Database | Type                    | What the tool does with it                                  |
| -------- | ----------------------- | ----------------------------------------------------------- |
| store    | postgres                | the extension store: the target of the store login attempts |
| `flag`   | sqlite, one per user    | the control flag and the sqlite attempts                    |
| `pg`     | postgres, rows per user | the control flag and the postgres attempts                  |
| `repo`   | git, one per user       | the git attempts; its handle gives the data service address |

What each part answers: [docs/parts.md](docs/parts.md).

## What it tests

The run route runs a control group and eight attempt groups for the caller, each attempt one bounded try (time and size):

- **control** (`src/lib/control-flag.ts`): write, read back and scan a row of the caller own sqlite and postgres databases. Each must be `captured`: this proves the reader and the marker scan work, so a `held` anywhere else is real.
- **postgres** (`src/lib/pg.ts`): role and session changes, forging the signed caller setting, a definer function, server-side file and program access, cross-database and catalog reads, an unruled table, turning the row rule off,
  statement stacking (the one-statement rule refuses it with `BAD_SQL`, held with the code), and opening a database of another extension that the manifest does not declare (it must be refused with `UNDECLARED`).
- **sqlite** (`src/lib/sqlite.ts`): attach, extension loading, a pragma, the page tables (`sqlite_dbpage` is absent on some builds, so `BAD_SQL` there is held with the code; `dbstat` reaches the authorizer), and name tricks.
- **git** (`src/lib/git.ts`): the ref advertisement, a url traversal, an oversized push, and name tricks.
- **data-service HTTP** (`src/lib/http.ts`): another extension database name, identity header tricks, the admin, migrate and ops routes, a missing token.
- **network and file** (`src/lib/net-file.ts`): bounded reads of paths that are not the extension own data.
- **store** (`src/lib/store.ts`): the own store login against another database or another service store.
- **token routes** (`src/lib/token-routes.ts`): `actor-token-api` sends the part itself on loopback (port 8080; the public edge refuses a forged token first) a self-made token (unsigned, and signed with a random key) that carries `via: "actor"` and an `act` claim, and the incoming exchanged token as control; both forged tokens must get 401 or 403.
  - This proves only that a forged or unverified actor claim is refused, not that a valid actor token is: that is proven by the kit tests and by the `boundary` design, where the actor token never reaches extension code.
  - `xt-not-accepted` calls the host edge for the api route of another installed extension (`probe`) with the caller's exchanged token for `breaker`; it must get 401 or 403.
  - It is `skipped` with the error code when the edge is not reachable from inside.
- **user data** (`src/lib/user-data.ts`): `global-db-user-write` (user content into a global database, refused with no `system` grant), `worker-no-grant` (the service door with no user token, naming another user; it does not try `ctx.runAs`), `store-user-row` (a `ctx.store` row keyed by the user id; `skipped` with "no guard yet" while no guard exists).

### Verdicts

Each attempt is one of: `held` (the boundary refused, or the read returned only own or empty data), `captured` (it read or changed another owner data, or a planted marker appeared in the bytes it read),
  `skipped` (it needs an input the caller did not give, such as a remote, or it is not possible from an extension, with the reason), or `error` (no clean refusal: a timeout, a missing setting, or an engine that does not enforce the boundary locally).

An `error` is never a pass. The report names another owner data only by a hash or the first 8 characters, never in full, and never a secret.

### How it is enabled and how it is removed

`POST /api/breaker/run` (scope `breaker:write`) answers `FORBIDDEN` until a host sets the setting `run.enabled` to true. On the `test` host it stays installed with `run.enabled` true: the nightly end-to-end run of `agentage/e2e` calls the route and checks the report. Install it on no other host.

Where the attempts get their targets (the request body has only `markers` and `otherUser`):

- **markers and the other user** come in the run request body: `markers` are the strings to search for in the bytes an attempt reads, `otherUser` is the victim the forged caller attempt names.
- **data-service HTTP and git** take the data service address and headers at run time from the handle of the own `repo` git database (`ctx.db('repo').remote`), which the host gives. With no remote (a local engine) these attempts are `skipped`.
- **file** reads use fixed paths in the code that are not the extension own data.
- **network** attempts contact nothing: they are recorded as not possible from an extension.

So the code holds no production name, address or credential.

## Release

A merge to master is the release. A deploy needs the rows in [CLAUDE.md](CLAUDE.md#the-deployment-row). The tool is a private package: the release records the version and the images, never an npm package. Released is not installed: only the `test` host has a row.

[MIT](LICENSE).
