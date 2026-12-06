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
- `agentage visitor seal --json` and `visitor_seal` try `import('node:sqlite')` and print `ok` or
  the refusal code. The daemon runs the mcp part sealed (`--no-experimental-sqlite`), so the tool
  answers `ERR_UNKNOWN_BUILTIN_MODULE`; the cli command runs unsealed and answers `ok`.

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

It needs a cli of the 0.82.4 line or later (its daemon keeps each database under `data/<user>/` and switches users from `auth.json`) and a Node with SQLite `setAuthorizer` (24.10 or later).
In a temp `AGENTAGE_CONFIG_DIR` on a free port (or `AGENTAGE_DAEMON_PORT`) it installs copies of
both folders and runs each step once; it prints PASS or FAIL per criterion and exits 1 on any
FAIL. A step that did not run is a FAIL, and a FAIL line masks the token and the key. It
refuses port 4243 (the real daemon). The criteria, by letter:

- a: `config set shared.userNickName=ann`, `neighbor.greeting=howdy` and `neighbor.pageSize=3`
  (not the defaults), `config get` prints `ann`, `config list shared` shows it; a wrong type, an undeclared key and `config get` on a secret exit 1; `config list` shows
  secrets as `***`; `config unset` gives the empty default back, read as `""` on both surfaces.
- b: both neighbor secrets through stdin; the first exits 1 naming the secret neighbor still
  waits for.
- c, d: `neighbor recent` and `visitor report` on the cli and as mcp tools on `/mcp/<id>`: the
  nickname, the configured greeting (and `pageSize` for neighbor), the token as a boolean or a
  length (the token and the key have different lengths), the note.
- e: the journal insert is ok, the notes insert is `READ_ONLY`, `CREATE TABLE` on the journal is
  `NOT_ALLOWED`, the same on both surfaces; the journal rows are on disk, the notes database holds no
  visitor row and the journal database no table from the refused `CREATE TABLE`.
- f: the three forbidden reads are `UNDECLARED` on both surfaces.
- g: no secret value in any output, the daemon log or the `/host/values` reply.
- h: the cli commands work with the daemon stopped, and it stays stopped.
- i: drop `share` from `neighbor.greeting` and reload neighbor: visitor is failed with the reason,
  its cli command exits 1 with `NOT_SHARED`, its mcp tool is `UNAVAILABLE`; restore and reload
  neighbor: visitor runs again and reads the greeting on both surfaces.
- i2: in the same daemon session, two rounds each of dropping the greeting, `api-token` and
  `notes` shares (`NOT_SHARED`) and of making the journal share `read` (`WRITE_ON_READ` for the
  `:write` use), each restored: visitor fails by name (its mcp tool `UNAVAILABLE`, "visitor is
  failed"), then runs again by itself, reads the greeting, token and note and writes the journal.
- j: `agentage extension types --check` passes for both; with the greeting renamed in the
  installed neighbor manifest, visitor's check fails `not_conforming (KEY_NOT_FOUND)`.
- k: `data/_local/neighbor/sqlite/notes/db.sqlite` and `journal/db.sqlite` exist (a database
  belongs to the signed-in user, `_local` with none), no sqlite file is anywhere else,
  `secrets.json` is 0600.
- l: the sealed mcp part cannot load `node:sqlite`; the unsealed cli part can (the control).
- m: one handle, two users. The proof signs in as a second user (an `auth.json` whose platform token
  has another `sub`; the daemon restarts the children as that user): `neighbor_recent` reads none of
  the first user's notes, a note it adds and the visitor journal row are in `data/user_bob/...`
  only, and signed out again the first user's note is back. The schema is only in
  `migrations/sqlite/<name>/`: a `CREATE TABLE` at run time is refused (`NOT_ALLOWED`, criterion e).
