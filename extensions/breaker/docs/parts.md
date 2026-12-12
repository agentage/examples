# What each part does

Each part is in its smallest form. [README](../README.md#what-it-serves) lists the folders. Full
docs of the suite land with the attempt groups.

## api

- `POST /api/breaker/run` (scope `breaker:write`): runs the break-attempt suite for the caller and
  returns a safe JSON report. It answers `FORBIDDEN` until a host sets `run.enabled` to true.

## store and databases

- `migrations/001-store.sql` makes the small own store table.
- `migrations/sqlite/flag/` and `migrations/postgres/pg/` hold the per-user databases the control
  flag and the SQL attempts use. `repo` is a per-user git database with no migration.
