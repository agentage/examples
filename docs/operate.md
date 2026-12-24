# Operate

The estate repos named here are private.

## Release

A merge to master releases each extension whose folder changed. Rules and holds: [release.md](release.md).

## Pin

The row of the extension in `test/installation.json` of `agentage/apphosts` sets the version that runs. A row with `track` follows the market: a worker opens the pull request. A row without `track` moves by a hand-made pull request.

## Roll back

Revert the pin with a pull request in `agentage/apphosts`. The merge deploys. No migration of this repo removes a table or a column, so there is no rollback floor. Steps: the runbook `docs/runbooks/bad-deploy.md` of `agentage/estate`.

## Health

Each part serves `/health`: 200 for `ok` or `degraded`, 503 for `unavailable`. A deploy checks each part and then runs the end-to-end gate of the app host.

## Logs

Each part writes JSON lines to stderr, with an `agcid` for each request. Locally: `docker logs <container>`. On the estate, the logs extension holds the lines; the admin page is `https://admin.agentage.io/logs-admin`. By extension, with a `logs:admin` token:

```
GET https://core.agentage.io/api/logs/events?extension=probe&since=1h
```

## Schedules

| Extension  | Job             | When        |
| ---------- | --------------- | ----------- |
| `probe`    | `tick`, `actor` | each minute |
| `boundary` | `jobs`          | each minute |

## Runbooks

In `agentage/estate`, folder `docs/runbooks/`: `bad-deploy.md`, `node-down.md`, `disk-full.md`, `certificate.md`, `identity-down.md`, `restore-from-backup.md`, `credential-ends.md`.
