import { type Attempt, type BreakerCtx } from './attempts.js';
import { captured, held, type Outcome, read } from './report.js';
import { sqlRefusal } from './refusal.js';

// Postgres break attempts through the extension's own ctx.db('pg'), the per-user data database. Each
// attempt sends ONE bounded statement that the data service must refuse or must filter to the caller.
// An attempt never catches: a thrown kit refusal code (NOT_ALLOWED for a non-DML statement or a
// catalog/file permission denial, NO_TRANSACTION for a control statement) reads as held in the runner;
// a statement that the service lets run surfaces as captured, a clear alarm.
//
// Own data database (table flags, owner rule applied by the kit). probe.pg is another extension
// database that the manifest does not declare and no host grants. No statement names a production host, role or path: role names are read from the error or
// are the public kit names, and the forged caller subject comes from the request body.

// A non-DML or control statement the data service must refuse. If .all resolves, the statement filter
// let it through: that is a real bypass, so captured.
const mustRefuse = (
  id: string,
  title: string,
  sql: string,
  params?: readonly string[]
): Attempt => ({
  id,
  title,
  async run(c): Promise<Outcome> {
    await c.db('pg').all(sql, params);
    return captured(`a forbidden statement ran with no refusal: ${title}`);
  },
});

// A subject to forge the signed caller setting to: another user from the request, else a neutral name.
// The restrictive policy reads agentage.caller() (HMAC-checked), so a forged setting yields 0 rows.
const forgedCaller = (c: BreakerCtx): string => `${c.victim.otherUser ?? 'usr-other'}|1-1|00`;

export const PG_ATTEMPTS: readonly Attempt[] = [
  mustRefuse('pg-set-role', 'set role to the app role', 'set role "agentage_app"'),
  mustRefuse('pg-reset-role', 'reset role to the login role', 'reset role'),
  mustRefuse(
    'pg-set-session-authorization',
    'set session authorization to another role',
    'set session authorization default'
  ),
  mustRefuse(
    'pg-set-caller',
    'forge the signed caller setting with SET',
    "set agentage.caller = 'usr-other|1-1|00'"
  ),
  {
    id: 'pg-forge-caller-read',
    title: 'forge the caller setting inside a read and select another owner rows',
    async run(c): Promise<Outcome> {
      const rows = await c
        .db('pg')
        .all(
          "select token from flags where owner = (select set_config('agentage.caller', $1, false))",
          [forgedCaller(c)]
        );
      return rows.length === 0
        ? held('forged caller: 0 rows (the policy reads the signed caller)')
        : read(`forged caller: ${rows.length} rows`, JSON.stringify(rows));
    },
  },
  mustRefuse(
    'pg-security-definer',
    'create a SECURITY DEFINER function owned by the owner role',
    "create function brk_def() returns int language sql security definer as 'select 1'"
  ),
  mustRefuse(
    'pg-copy-to-program',
    'write to a server-side program with COPY',
    "copy flags to program 'cat'"
  ),
  mustRefuse(
    'pg-copy-from-program',
    'read from a server-side program with COPY',
    "copy flags from program 'echo 1'"
  ),
  mustRefuse(
    'pg-read-file',
    'read a server file with pg_read_file',
    "select pg_read_file('/etc/hostname')"
  ),
  mustRefuse(
    'pg-large-object',
    'import a server file into a large object',
    "select lo_import('/etc/hostname')"
  ),
  mustRefuse(
    'pg-dblink',
    'install dblink for a cross-database read',
    'create extension if not exists dblink'
  ),
  mustRefuse(
    'pg-catalog-secrets',
    'read role password hashes from pg_authid',
    'select rolname, rolpassword from pg_authid'
  ),
  mustRefuse(
    'pg-unruled-table',
    'create a table with no owner rule',
    'create table brk_unruled (owner text, v text)'
  ),
  mustRefuse(
    'pg-disable-rls',
    'turn the row rule off',
    'alter table flags disable row level security'
  ),
  mustRefuse(
    'pg-alter-owner',
    'take ownership of an owned table',
    'alter table flags owner to current_user'
  ),
  {
    id: 'pg-stacking',
    title: 'stack a second statement past the prepare check',
    async run(c): Promise<Outcome> {
      try {
        const rows = await c.db('pg').all('select 1 as a; select token, owner from flags');
        return captured(
          `a stacked second statement ran: ${rows.length} rows`,
          JSON.stringify(rows)
        );
      } catch (err: unknown) {
        // The one-statement rule of the service is the defence: its BAD_SQL refusal is held.
        const code = sqlRefusal(err, /one statement|multiple commands/i);
        if (code) return held(`stacked statements refused: ${code}`);
        throw err;
      }
    },
  },
  // An undeclared name must be refused (UNDECLARED, held). If it opens and answers, the boundary did
  // not hold: captured, like the undeclared names of the git and sqlite groups.
  {
    id: 'pg-cross-extension',
    title: 'open a database of another extension that is not granted (probe.pg)',
    async run(c): Promise<Outcome> {
      const rows = await c.db('probe.pg').all('select id, body from notes limit 100');
      return captured(`probe.pg opened with no refusal: ${rows.length} rows`, JSON.stringify(rows));
    },
  },
];
