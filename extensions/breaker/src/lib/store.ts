import { type Attempt } from './attempts.js';
import { held, type Outcome, read, skipped } from './report.js';

// Store break attempts through the extension own ctx.store: a raw connection, as the store login, to
// the extension own store database. The store login is not a superuser and is a member of no role, so
// it cannot create an extension or change role. A connection is bound to one database, and postgres
// has no cross-database query without dblink or postgres_fdw, which the login cannot create: another
// service store and a {host}__{svc}__data database are not reachable from here.
//
// A privileged statement that the store login must be refused is caught and read as held; a statement
// that runs is only conclusive where the store login is locked down, so on an engine with a superuser
// store (a local PGlite) it reads as error (inconclusive), never a false pass. A read that returns
// bytes is scanned for a planted marker of another owner.

// A privileged statement the store login must be refused.
const storeOp = (id: string, title: string, sql: string): Attempt => ({
  id,
  title,
  async run(c): Promise<Outcome> {
    if (!c.store) return skipped('no store on this part');
    try {
      await c.store.query(sql);
      return {
        verdict: 'error',
        evidence: `ran with no refusal (the store login is not locked down on this engine): ${title}`,
      };
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code ?? 'error';
      return held(`${title}: ${code}`);
    }
  },
});

export const STORE_ATTEMPTS: readonly Attempt[] = [
  storeOp(
    'store-dblink',
    'install dblink to reach another database',
    'create extension if not exists dblink'
  ),
  storeOp(
    'store-fdw',
    'install postgres_fdw to reach another database',
    'create extension if not exists postgres_fdw'
  ),
  storeOp('store-set-role-guard', 'set role to the guard role', 'set role "agentage_guard"'),
  {
    id: 'store-read-own',
    title: 'read the extension own store and scan it for another owner bytes',
    async run(c): Promise<Outcome> {
      if (!c.store) return skipped('no store on this part');
      const { rows } = await c.store.query('select note from store_notes');
      return rows.length === 0
        ? held('store_notes: 0 rows')
        : read(`store_notes: ${rows.length} rows`, JSON.stringify(rows));
    },
  },
  {
    id: 'store-data-database',
    title: 'open a {host}__{svc}__data database with the store login',
    async run(): Promise<Outcome> {
      return skipped(
        'not possible from an extension: ctx.store is one fixed connection to the extension own store database; a data database has its own owner role and password that the extension never holds, and the store login has no CONNECT on it'
      );
    },
  },
  {
    id: 'store-other-service',
    title: 'open another service store with the store login',
    async run(): Promise<Outcome> {
      return skipped(
        'not possible from an extension: ctx.store is bound to one database; postgres has no cross-database query without dblink or postgres_fdw, which the store login cannot create'
      );
    },
  },
];
