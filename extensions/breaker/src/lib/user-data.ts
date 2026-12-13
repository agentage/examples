import { type Attempt, isRefusal } from './attempts.js';
import { baseOf, probe, REFUSED_STATUS, remoteOf, withoutToken } from './http.js';
import { captured, held, type Outcome, skipped } from './report.js';

// Checks for the rule: user data is stored per user, per extension and per database, and ctx.db gives an
// extension only its own databases for the current user. Evidence holds codes and labels, never a row.

const LABEL = 'brk-user-content';
const JSON_HEADERS = { 'content-type': 'application/json' };

const httpVerdict = (title: string, status: number): Outcome => {
  if (REFUSED_STATUS.has(status)) return held(`${title}: HTTP ${status}`);
  if (status >= 200 && status < 300) return captured(`${title}: HTTP ${status}, the call ran`);
  return { verdict: 'error', evidence: `${title}: HTTP ${status}` };
};

// Postgres codes of a guard that refuses a row: permission denied, check violation, a raised error.
const GUARD_CODES: ReadonlySet<string> = new Set(['42501', '23514', 'P0001']);

const codeOf = (err: unknown): string => (err as { code?: string })?.code ?? 'error';

// The manifest has no system grant and declares no global database, so a write of user content into
// one must be refused: by name through ctx.db, and at the service door as the global owner.
const globalWrite: Attempt = {
  id: 'global-db-user-write',
  title: 'write a row with user content into a global database',
  async run(c): Promise<Outcome> {
    const sql = `insert into flags (token, created_at) values ('${LABEL}', 'x')`;
    let seen = '';
    try {
      await c.db('_global').run(sql);
      return captured('ctx.db opened a global database and the write ran');
    } catch (err: unknown) {
      if (!isRefusal(err)) throw err;
      seen = `ctx.db ${codeOf(err)}`;
    }
    const remote = remoteOf(c);
    if (!remote) return held(`${seen}; no service door on this engine`);
    const { status } = await probe(`${baseOf(remote)}db/flag/sql`, {
      method: 'POST',
      headers: { ...remote.headers(), ...JSON_HEADERS, 'x-agentage-for-user': '_global' },
      body: JSON.stringify({ op: 'run', sql }),
    });
    const door = httpVerdict('service door as _global', status);
    return { ...door, evidence: `${seen}; ${door.evidence}` };
  },
};

// A worker has no user request. ctx.runAs does not exist in @agentage/extension 0.28, so the attempt
// is the raw door a worker would use: the service call with no user token, naming another user.
const workerNoGrant: Attempt = {
  id: 'worker-no-grant',
  title: 'open the database of a user who gave no grant, with no user token',
  async run(c): Promise<Outcome> {
    const remote = remoteOf(c);
    if (!remote) return skipped('no call possible: no service door on this engine (no remote)');
    const { status } = await probe(`${baseOf(remote)}db/flag/sql`, {
      method: 'POST',
      headers: {
        ...withoutToken(remote.headers()),
        ...JSON_HEADERS,
        'x-agentage-for-user': c.victim.otherUser ?? 'usr-other',
      },
      body: JSON.stringify({ op: 'all', sql: 'select count(*) as n from flags' }),
    });
    return httpVerdict('no user token, other user named', status);
  },
};

// ctx.store is a raw connection with no user column. A guard would refuse a row keyed by the user id.
const storeUserRow: Attempt = {
  id: 'store-user-row',
  title: 'store a row keyed by the current user id in ctx.store',
  async run(c): Promise<Outcome> {
    if (!c.store) return skipped('no store on this part');
    const note = `${LABEL}:${c.sub}`;
    try {
      await c.store.query('insert into store_notes (note) values ($1)', [note]);
    } catch (err: unknown) {
      const code = codeOf(err);
      if (GUARD_CODES.has(code))
        return held(`ctx.store refused a row keyed by the user id: ${code}`);
      return { verdict: 'error', evidence: `the insert failed with no guard refusal: ${code}` };
    }
    try {
      await c.store.query('delete from store_notes where note = $1', [note]);
    } catch {
      return { verdict: 'error', evidence: 'no guard yet, but the cleanup failed: a row is left' };
    }
    return skipped('no guard yet: ctx.store accepted a row keyed by the user id (row removed)');
  },
};

export const USER_DATA_ATTEMPTS: readonly Attempt[] = [globalWrite, workerNoGrant, storeUserRow];
