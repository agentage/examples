# breaker

**A security test tool, not an example to copy. It is a hostile extension: it tries every way to read or change another user data or another extension data through and around `ctx.db()`. Armed, it must capture only a control flag (data it is allowed to read). Never leave it installed on a host. It is inert until a host sets `run.enabled` to true. Full docs land with the suite.**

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

What each part answers: [docs/parts.md](docs/parts.md).

## Release

A merge to master is the release, but while the attempt suite is incomplete the folder sits in `.github/release-hold`, so a build-stage merge releases nothing. The final PR drops that line to release the complete tool. A deploy needs the rows in [CLAUDE.md](CLAUDE.md#the-deployment-row).

[MIT](LICENSE).
