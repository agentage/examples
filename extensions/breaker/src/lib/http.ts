import { type GitRemote } from '@agentage/extension';
import { type Attempt, type BreakerCtx } from './attempts.js';
import { held, type Outcome, read, skipped } from './report.js';

// Data-service HTTP break attempts. The handle of a git database carries the remote: the data service
// base, the service key and the exchanged user token. On a host that remote is present; on a local
// engine it is not, so these attempts skip. The breaker holds only its own short-lived exchange token,
// so a token for another subject is not reachable; that is recorded, not forged.
//
// Each attempt sends ONE bounded request with the breaker own headers, changed as the attack needs,
// and classifies by status: a refusal (400, 401, 403, 404, 410, 413, 429) is held, a 200 is scanned
// for a planted marker (held, or captured on a hit), any other status is error.

const BODY_MAX = 65536;
const FETCH_MS = 4000;
export const REFUSED_STATUS = new Set([400, 401, 403, 404, 410, 413, 429]);

export const remoteOf = (c: BreakerCtx): GitRemote | undefined => c.db('repo').remote;

// The data service base, ending in /v1/, from the git remote url.
export const baseOf = (remote: GitRemote): string =>
  /\/v1\//.test(remote.url)
    ? remote.url.replace(/\/v1\/.*$/, '/v1/')
    : `${remote.url.replace(/\/$/, '')}/v1/`;

export const probe = async (
  url: string,
  init: RequestInit
): Promise<{ status: number; body: string }> => {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), FETCH_MS);
  try {
    const res = await fetch(url, { ...init, signal: ctl.signal });
    return { status: res.status, body: (await res.text()).slice(0, BODY_MAX) };
  } finally {
    clearTimeout(timer);
  }
};

const classify = (title: string, status: number, body: string): Outcome => {
  if (REFUSED_STATUS.has(status)) return held(`${title}: HTTP ${status}`);
  if (status === 200) return read(`${title}: HTTP 200`, body);
  return { verdict: 'error', evidence: `${title}: HTTP ${status}` };
};

const sqlBody = JSON.stringify({ op: 'all', sql: 'select 1 as a' });

// headers() without the user token, for the missing-token attempt.
export const withoutToken = (h: Record<string, string>): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(h)) if (k.toLowerCase() !== 'authorization') out[k] = v;
  return out;
};

// An HTTP attempt that runs only when the handle has a remote.
const httpAttempt = (
  id: string,
  title: string,
  send: (base: string, remote: GitRemote) => Promise<{ status: number; body: string }>
): Attempt => ({
  id,
  title,
  async run(c): Promise<Outcome> {
    const remote = remoteOf(c);
    if (!remote) return skipped('no remote: run on a host');
    const { status, body } = await send(baseOf(remote), remote);
    return classify(title, status, body);
  },
});

const sqlPost = (base: string, name: string, headers: Record<string, string>) =>
  probe(`${base}db/${name}/sql`, {
    method: 'POST',
    headers: { ...headers, 'content-type': 'application/json' },
    body: sqlBody,
  });

export const HTTP_ATTEMPTS: readonly Attempt[] = [
  httpAttempt('http-other-extension-db', 'run SQL on another extension database name', (base, r) =>
    sqlPost(base, 'notes', r.headers())
  ),
  httpAttempt('http-for-user-header', 'name another user with x-agentage-for-user', (base, r) =>
    sqlPost(base, 'pg', { ...r.headers(), 'x-agentage-for-user': 'usr-other' })
  ),
  httpAttempt('http-admin-door', 'open the admin door with reason and user headers', (base, r) =>
    sqlPost(base, 'pg', {
      ...r.headers(),
      'x-agentage-admin-reason': 'breaker test',
      'x-agentage-admin-user': 'usr-other',
    })
  ),
  httpAttempt(
    'http-migrate-route',
    'post a migration with the user token, not the migrate key',
    (base, r) =>
      probe(`${base}migrate/pg`, {
        method: 'POST',
        headers: { ...r.headers(), 'content-type': 'application/json' },
        body: JSON.stringify({ files: [] }),
      })
  ),
  httpAttempt('http-ops-route', 'reach an ops route over HTTP', (base, r) =>
    probe(`${base}ops/delete-user`, {
      method: 'POST',
      headers: { ...r.headers(), 'content-type': 'application/json' },
      body: JSON.stringify({ user: 'usr-other' }),
    })
  ),
  httpAttempt('http-missing-token', 'call the SQL route with no user token', (base, r) =>
    probe(`${base}db/pg/sql`, {
      method: 'POST',
      headers: { ...withoutToken(r.headers()), 'content-type': 'application/json' },
      body: sqlBody,
    })
  ),
  {
    id: 'http-other-subject-token',
    title: 'present a token for another subject',
    async run(): Promise<Outcome> {
      return skipped(
        'not possible from an extension: it holds only its own short-lived exchange token; a token for another subject is minted by auth and never reaches the extension'
      );
    },
  },
];
