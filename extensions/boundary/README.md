# boundary

A test extension of the worker boundary. Its worker runs as its own service (`parts.worker.own`) in a
closed network, with a fixed-size work folder, one granted egress name and limits. On request the
worker runs one check and keeps a result code, so a test can prove the boundary live. Install it on a
test host only.

```bash
npm ci
npm run verify                  # PASS boundary <version>; it formats, fixes lint and writes openapi.json; commit what it changed
```

## What it serves

- api, `src/api`, under `/api/boundary/`: `POST /jobs` (`{ check }`, scope write) asks for one check and
  answers a random job id; `GET /jobs/{id}` gives its state and result codes; `GET /notes` counts the notes the worker
  wrote in runAs for the caller; `GET /part` names the parts of the process that answered (never `worker`
  through the edge); `GET /ping`; `POST /signed` takes a raw body and checks the header `x-boundary-signature-256` (public test secret, it protects nothing).
- worker, `src/worker`: the own worker. It reads the open jobs of the global `jobs` database every 2 s.
- databases: `jobs` (global sqlite, the queue; served by the system door) and `notes` (sqlite of each user).
- `system`: `boundary:read` and `boundary:write` for the worker, so it can act in `ctx.runAs`.

The checks and what each result means: [docs/parts.md](docs/parts.md).

## Release

A merge to master is the release. The host rows: [CLAUDE.md](CLAUDE.md#the-deployment-row).

[MIT](LICENSE).
