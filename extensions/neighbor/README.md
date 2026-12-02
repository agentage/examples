# neighbor

The owner side of the D125 proof: an extension that shares a setting, a secret and two SQLite
databases with the `visitor` extension. Local-only: it declares `databases`, which only a local
host (the daemon) serves. It has no image, no estate row and no release (`.github/release-hold`).

## What it proves

| Manifest                                          | Shared                       |
| ------------------------------------------------- | ---------------------------- |
| setting `greeting` (default `hello`)              | `share: read`                |
| setting `pageSize` (default 5)                    | no                           |
| setting `shared.userNickName`                     | one value for every declarer |
| secret `api-token`                                | `share: read`                |
| secret `private-key`                              | no                           |
| database `notes` (`migrations/sqlite/notes/`)     | `share: read`                |
| database `journal` (`migrations/sqlite/journal/`) | `share: write` (data only)   |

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
