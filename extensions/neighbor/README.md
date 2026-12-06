# neighbor

The owner side of the D125 proof: an extension that shares a setting, a secret and two SQLite
databases with the `visitor` extension. It declares `databases` and no `uses`, so CI runs its docker
gate: `up --docker` with an `off` value for each of its two secrets, then the gate with its floor
and its e2e row. Only its release is held: no estate row and no release (`.github/release-hold`).
Only `uses` makes a folder local-only (`visitor`).

## What it proves

| Manifest                                          | Shared                                     |
| ------------------------------------------------- | ------------------------------------------ |
| setting `greeting` (default `hello`)              | `share: read`                              |
| setting `pageSize` (default 5)                    | no                                         |
| setting `shared.userNickName`                     | one value for every declarer               |
| secret `api-token`                                | `share: read`                              |
| secret `private-key`                              | no                                         |
| database `notes` (`migrations/sqlite/notes/`)     | `type: sqlite`, `share: read`              |
| database `journal` (`migrations/sqlite/journal/`) | `type: sqlite`, `share: write` (data only) |

- Both databases are per user (`data/<user>/neighbor/sqlite/<name>/db.sqlite`, `_local` with no
  sign-in) and have no `global` key. The schema is only in `migrations/`; the code never creates a table.
- cli: `agentage neighbor add <text>` inserts a note; `agentage neighbor recent --json` prints
  `{ nick, greeting, pageSize, hasToken, notes }`. `hasToken` is a boolean, never the value.
- mcp: `neighbor_recent` (the same payload) and `neighbor_add`.

## Run it

```bash
npm ci
npm run verify                    # types --check, lint, format, tests, build (types, tsc)
npx agentage extension check
```

`npm run build` writes `src/agentage-env.d.ts` with `agentage-extension types`; commit it. The
proof on a real daemon is `scripts/shared-proof.sh` at the repo root.
