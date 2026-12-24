# CLAUDE.md - agentage/examples

Public repo. Example extensions, one folder each under `extensions/`. The human guide is
[README.md](README.md). Each folder has its own `README.md` and `CLAUDE.md`: read the folder's
before you change it.

## Where facts live

- The extensions and the layout: `README.md` "What is in this repo"; parts and calls: `docs/architecture.md`.
- Routes, scopes, tools, settings, secret names and databases: `docs/reference/extensions.md` (generated; CI fails when it is stale).
- Release, pin, rollback, health, logs: `docs/operate.md`.
- What CI runs per extension, the `MIN_EXECUTED` floors, the one required job `ci-required`:
  `.github/workflows/ci.yml`.
- The release by merge, holds, the npm state: `docs/release.md`; proof `.github/workflows/release.yml`.
- The target design: the north star in the agentage product vault, `projects/architecture/`. Do not
  copy it into this repo.

## Rules

- No npm workspaces and no root `package.json`: each extension folder is a whole package with its own
  `package-lock.json` (the image build installs it). Run every npm and `agentage` command inside
  the folder.
- Never bump a version and never push a tag: a merge to master releases each changed folder with a
  date version `YYYY.MDD.N` and the tag `<id>@<version>`. A released version never changes.
- The extension folders pin the same version of `@agentage/extension`, `cli` and `components`; CI fails on a difference. `node .github/scripts/agentage-versions.mjs extension=x.y.z cli=x.y.z` bumps all folders at once.
- A new extension folder: see `README.md` "How to work on it". It needs a `MIN_EXECUTED` floor and a row in agentage/e2e.
  Exception: a local-only folder (it declares `uses`) has neither and a line in `.github/release-hold`;
  `ci.yml` keeps it out of the `local` job. A folder that declares `databases` and no `uses` keeps
  the docker gate (`probe`, `neighbor`, `breaker`), so it needs the floor and the row too.
  From 20 executed tests up, the floor is 90 percent of a green run (agentage/e2e `docs/workflows.md`, "Floors").
  `optional-widget-tests: true` runs the Playwright and axe tests only where a folder has `test:e2e`;
  `optional-widget-tests.test.sh` fails for a folder that uses Playwright and has no such script.
- A folder that declares `secrets` needs a value for each before `up --docker`. `ci.yml` passes
  `.github/scripts/secret-env.sh`, which prints an `off` value for each declared secret (`neighbor`).
- The docker gate of a folder with a cli part installs the folder on a daemon, which runs it built.
  `.github/ci/<id>.after-up.sh` is the hook of the kit workflow after `up`; `neighbor` builds there.
- `.github/release-hold` keeps a folder out of the release; each line names its reason. Remove the
  line only when that reason is gone.
- Merge a pull request that moves files with "rebase", so `git log --follow` keeps the history.
- Commands, in the extension folder: `npm ci`, `npm run verify`, `npx agentage extension check`, one test with `npx vitest run <file>`.
- Never publish, tag or dispatch the release by hand, and never commit a secret.
- UI (an `app`, `ui` or `pages` part) MUST be built from `@agentage/components`. Look in the catalog
  first: <https://components.agentage.io>. Compose from its components and pattern pages
  before you write local UI. Fix a missing or wrong component with a pull request in
  `agentage/components`, not with a local copy, and say the gap in the reply. Do not use
  `@agentage/design-system` in new work. A prototype or an HTML draft uses the same tokens and
  scale. Scale, props and names: the `CLAUDE.md` of `agentage/components`.
