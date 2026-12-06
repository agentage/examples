# CLAUDE.md - extensions/neighbor of agentage/examples

The owner half of the D125 proof (shared settings, secrets and databases); the human guide is
[README.md](README.md). It must never be released: keep its line in `.github/release-hold`. It
declares `databases` and no `uses`, so CI runs its docker gate: `ci.yml` gives each declared secret
an `off` value (`.github/scripts/secret-env.sh`) and builds the folder after `up`
(`.github/ci/neighbor.after-up.sh`); the folder needs its floor and its e2e row. Only `uses` makes
a folder local-only.

- Commands, in this folder: `npm ci`, `npm run verify`, `npx agentage extension check`.
- `src/agentage-env.d.ts` and `neighbor.mcpc.json` are generated (`npm run types`,
  `npx agentage extension check --write`): never edit them by hand.
- Code reads declared keys through the typed accessors, with no casts.
- The real proof: `scripts/shared-proof.sh <agentage cli> <node>` at the repo root.
