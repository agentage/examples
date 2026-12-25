# CLAUDE.md - rules for changing this extension

Read [Build an extension](https://github.com/agentage/kit/blob/master/docs/build-an-extension.md) first. This page adds only what that page does not say.

`boundary` is a test tool of the own worker boundary (kit `parts.worker.own`, estate "Own worker and its egress proxy"), not an example to copy. Its manifest is the `agentage` block of `package.json`.

```bash
npm ci
npm run verify                  # PASS boundary <version>; commit what it changed (openapi.json)
```

## Rules the code must keep

- A result holds a status (`held`, `captured`, `ok`, `error`, `skipped`), a code (`[A-Z0-9_]`), a count and per-target codes only: never a body, a secret, an address or a user id.
- A check that must fail is `held` when it failed and `captured` when it got through. A `captured` on a live host is a security finding.
- A job is marked `running` before it runs, so a check that kills the process (i) never runs again after the restart.
- The `jobs` database is global: a row holds the asking user id only until the job is done (the check `data-global-user` warns on the column), and goes after an hour.
- Part code reads no `process.env` (the sealing rule): `src/lib/environ.ts` reads `/proc/self/environ`.

## This folder and CI

- Do not raise the version in `package.json`. A merge to master is the release. The package is private.
- With `databases` and no `uses`, CI runs the docker gate: a `MIN_EXECUTED` floor in the root `ci.yml` and a `boundary` row in agentage/e2e.

## The deployment row

- `apphosts` `<host>/installation.json`: a row `{ "id": "boundary", "version", "expose": { "api": "public" } }`.
- `apphosts` `build.json`: `sources.boundary`, `parts.<host>.boundary`, `stores.<host>.boundary: []`, `data.<host>`, `actors.<host>` and `boundary.<host>.boundary.worker` (the grant: work, egress, resources with `pids` and `memory`).
- auth: an `EXCHANGE_ACTORS` entry with the key hash that the Deploy prints. Auth accepts the id `boundary` by its form (lowercase, max 32 characters, no reserved name); no PR in auth is needed. Only an id that a gateway token must open is added to `GATEWAY_SOURCES` in `agentage/auth`.
- e2e: the checks run in the `test` row (`tests/test/p0/boundary.test.ts`).
