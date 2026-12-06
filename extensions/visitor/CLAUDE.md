# CLAUDE.md - extensions/visitor of agentage/examples

Local-only half of the D125 proof (shared settings, secrets and databases); the human guide is
[README.md](README.md). It must never reach an image or the estate: keep its line in
`.github/release-hold`. Only `uses` makes a folder local-only: `ci.yml` keeps a manifest with
`uses` out of the `local` job. `neighbor`, with `databases` and no `uses`, has a docker gate.

- Commands, in this folder: `npm ci`, `npm run verify`, `npx agentage extension check`.
- `src/agentage-env.d.ts` and `visitor.mcpc.json` are generated (`npm run types`,
  `npx agentage extension check --write`): never edit them by hand.
- Code reads declared keys through the typed accessors, with no casts.
- The real proof: `scripts/shared-proof.sh <agentage cli> <node>` at the repo root.
