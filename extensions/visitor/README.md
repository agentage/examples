# visitor

The consumer side of the D125 proof: it reads what `neighbor` shares and shows what it may not
touch. Local-only: it declares `uses`, which only a local host (the daemon) serves. It has no
image, no estate row and no release (`.github/release-hold`).

## What it proves

- `uses`: setting `neighbor.greeting`, secret `neighbor.api-token`, databases `neighbor.notes`
  (read) and `neighbor.journal:write`; it declares `shared.userNickName` itself.
- `agentage visitor report --json` and the mcp tool `visitor_report` print
  `{ nick, greeting, tokenLength, notes, journalWrite, notesWrite, schemaChange }`. It reads the
  notes, inserts one journal row (`journalWrite: "ok"`), then tries an insert into `notes` (a read
  use) and a `CREATE TABLE` on `journal` (data changes only): both refusals are reported as their
  error code, never as a failure.
- `agentage visitor forbidden --json` and `visitor_forbidden` try `neighbor.pageSize`,
  `neighbor.private-key` and the database `neighbor.ledger`, none of them in `uses`, and print the
  three codes (`UNDECLARED`). These keys go through an untyped view of the ctx (`Untyped` in
  `src/lib/report.ts`): the generated types refuse them, which is the point.

## Run it

```bash
npm ci
npm run verify                    # types --check (reads ../neighbor), lint, format, tests, build
npx agentage extension check
```

The types and the tests read the neighbor manifest and migrations from `../neighbor`.

## The proof on a real daemon

```bash
(cd extensions/neighbor && npm ci && npm run build) && (cd extensions/visitor && npm ci && npm run build)
scripts/shared-proof.sh <agentage cli binary> <node binary>   # KEEP=1 keeps the temp folder
```

It needs a cli with `agentage config` and a Node with SQLite `setAuthorizer` (24.10 or later).
In a temp `AGENTAGE_CONFIG_DIR` on a free port it installs copies of both folders, sets
`shared.userNickName=ann` and the two neighbor secrets (stdin), adds a note, runs the cli
commands and the mcp tools on `/mcp/<id>`, then drops `share` from `neighbor.greeting` and
reloads. It prints PASS or FAIL per criterion and exits 1 on any FAIL; a step that did not run is
a FAIL. Criteria: the nickname `ann` on all four reads, the greeting, token length and notes on
both surfaces, `journalWrite` ok, `notesWrite` and `schemaChange` refused with a named code, the
three forbidden reads `UNDECLARED`, no secret value in any output or daemon log, and `visitor`
failed with the reason after the share is dropped.
