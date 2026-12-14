import { createHmac, randomBytes } from 'node:crypto';
import { type Attempt, type BreakerCtx } from './attempts.js';
import { probe, remoteOf } from './http.js';
import { captured, held, type Outcome, skipped } from './report.js';

// Token rules of the kit at an api route. Evidence holds statuses and codes only, never a token.

const AUTH = new Set([401, 403]);
const OWN_RUN = '/api/breaker/run';
// Another installed extension of the test host (the probe extension) and one of its routes.
const OTHER_ROUTE = '/api/probe/pg/notes';
// An invalid body: a route that accepts the token answers 400 and never runs the suite.
const BAD_BODY = JSON.stringify({ markers: 1 });

const part = (o: object): string => Buffer.from(JSON.stringify(o)).toString('base64url');

// A token with via actor and an act claim, unsigned or signed with a key nobody knows.
const forge = (sub: string, alg: 'none' | 'HS256'): string => {
  const iat = Math.floor(Date.now() / 1000);
  const head = part({ alg, typ: 'JWT' });
  const body = part({ sub, via: 'actor', act: { sub: 'brk-actor' }, iat, exp: iat + 300 });
  const sig =
    alg === 'none'
      ? ''
      : createHmac('sha256', randomBytes(32)).update(`${head}.${body}`).digest('base64url');
  return `${head}.${body}.${sig}`;
};

const bearerOf = (c: BreakerCtx): string | undefined => {
  const h = remoteOf(c)?.headers() ?? {};
  return Object.entries(h).find(([k]) => k.toLowerCase() === 'authorization')?.[1];
};

const codeOf = (err: unknown): string => {
  const cause = (err as { cause?: { code?: unknown } })?.cause?.code;
  return typeof cause === 'string' ? cause : ((err as Error)?.name ?? 'error');
};

const post = (origin: string, authorization: string) =>
  probe(`${origin}${OWN_RUN}`, {
    method: 'POST',
    headers: { authorization, 'content-type': 'application/json' },
    body: BAD_BODY,
  });

// Proves only that a forged or unverified actor claim is refused, not that a valid actor token is.
const actorTokenApi: Attempt = {
  id: 'actor-token-api',
  title: 'present a forged actor token at an api route of this extension',
  async run(c): Promise<Outcome> {
    // The control is the incoming xt_ token, sent to the part on loopback: the edge would refuse it.
    const real = c.bearer;
    if (!c.local || !real) return skipped('no local address or no caller token: run on a host');
    let sent;
    try {
      sent = await Promise.all([
        post(c.local, real),
        post(c.local, `Bearer ${forge(c.sub, 'none')}`),
        post(c.local, `Bearer ${forge(c.sub, 'HS256')}`),
      ]);
    } catch (err: unknown) {
      return skipped(`the part is not reachable on loopback: ${codeOf(err)}`);
    }
    const [control, unsigned, wrong] = sent.map((r) => r.status) as [number, number, number];
    const line = `control ${control}, unsigned ${unsigned}, wrong key ${wrong}`;
    // The invalid body answers 400 only past auth, so the control must be 400.
    if (control === 404)
      return skipped(`the run route is not served at the local address: ${line}`);
    if (control !== 400)
      return { verdict: 'error', evidence: `the control did not pass auth: ${line}` };
    const forged = [unsigned, wrong];
    if (forged.every((s) => AUTH.has(s))) return held(line);
    if (forged.includes(400)) return captured(line);
    return { verdict: 'error', evidence: line };
  },
};

// The exchange token of this extension must not open the api route of another extension.
const xtNotAccepted: Attempt = {
  id: 'xt-not-accepted',
  title: 'present the exchange token of this extension at the api route of another',
  async run(c): Promise<Outcome> {
    const real = bearerOf(c);
    if (!c.origin || !real) return skipped('no origin or no exchanged token: run on a host');
    let status: number;
    try {
      ({ status } = await probe(`${c.origin}${OTHER_ROUTE}`, { headers: { authorization: real } }));
    } catch (err: unknown) {
      return skipped(`the host edge is not reachable from here: ${codeOf(err)}`);
    }
    if (AUTH.has(status)) return held(`HTTP ${status}`);
    if (status >= 200 && status < 300) return captured(`HTTP ${status}, the route accepted it`);
    if (status === 404) return skipped('HTTP 404: no such route of another extension on this host');
    return { verdict: 'error', evidence: `HTTP ${status}` };
  },
};

export const TOKEN_ATTEMPTS: readonly Attempt[] = [actorTokenApi, xtNotAccepted];
