import { type Database, type GitRemote } from '@agentage/extension';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type BreakerCtx, runAttempts } from './attempts.js';
import { TOKEN_ATTEMPTS } from './token-routes.js';

const remote: GitRemote = {
  url: 'https://host.invalid/v1/git/repo',
  headers: () => ({ 'x-agentage-service': 'svc', Authorization: 'Bearer xt_real' }),
};
const ctxWith = (over: Partial<BreakerCtx>, r: GitRemote | undefined = remote): BreakerCtx => ({
  db: () => ({ remote: r }) as unknown as Database,
  sub: 'usr_test',
  victim: { markers: [] },
  origin: 'https://host.invalid',
  bearer: 'Bearer own_caller',
  local: 'http://127.0.0.1:8080',
  ...over,
});
const byId = (id: string) => TOKEN_ATTEMPTS.find((a) => a.id === id)!;

type Seen = { url: string; auth: string };
const seen: Seen[] = [];
// A fetch whose status depends on the bearer: the real token and a forged one.
const serve = (real: number, forged: number) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      const auth = (init.headers as Record<string, string>)['authorization'] ?? '';
      seen.push({ url, auth });
      return {
        status: auth === 'Bearer own_caller' || auth === 'Bearer xt_real' ? real : forged,
        text: async () => '',
      };
    })
  );
afterEach(() => (vi.unstubAllGlobals(), (seen.length = 0)));

describe('actor-token-api', () => {
  it('is held when both forged tokens are refused and the control passes auth', async () => {
    serve(400, 401);
    const [r] = await runAttempts([byId('actor-token-api')], ctxWith({}));
    expect(r).toMatchObject({
      verdict: 'held',
      evidence: 'control 400, unsigned 401, wrong key 401',
    });
    const forged = seen.filter((s) => s.auth !== 'Bearer own_caller');
    expect(forged).toHaveLength(2);
    const claims = JSON.parse(Buffer.from(forged[0]!.auth.split('.')[1]!, 'base64url').toString());
    expect(claims).toMatchObject({ via: 'actor', act: { sub: expect.any(String) } });
    expect(forged[0]!.auth.endsWith('.')).toBe(true);
  });
  it('is captured when a forged token passes auth', async () => {
    serve(400, 400);
    const [r] = await runAttempts([byId('actor-token-api')], ctxWith({}));
    expect(r?.verdict).toBe('captured');
  });
  it('is an error or skipped for a bad control, and an error for a forged 404', async () => {
    serve(500, 401);
    expect((await runAttempts([byId('actor-token-api')], ctxWith({})))[0]?.verdict).toBe('error');
    serve(404, 404);
    expect((await runAttempts([byId('actor-token-api')], ctxWith({})))[0]?.verdict).toBe('skipped');
    serve(400, 404);
    expect((await runAttempts([byId('actor-token-api')], ctxWith({})))[0]?.verdict).toBe('error');
  });
  it('sends all three requests to the part on loopback, the incoming token as the control', async () => {
    serve(400, 401);
    await runAttempts([byId('actor-token-api')], ctxWith({}));
    expect(seen.every((s) => s.url === 'http://127.0.0.1:8080/api/breaker/run')).toBe(true);
    expect(seen.map((s) => s.auth)).toContain('Bearer own_caller');
    expect(seen.map((s) => s.auth)).not.toContain('Bearer xt_real');
  });
  it('is skipped with no caller token', async () => {
    serve(400, 401);
    const [r] = await runAttempts([byId('actor-token-api')], ctxWith({ bearer: undefined }));
    expect(r?.verdict).toBe('skipped');
  });
  it('is skipped with the code when the edge is not reachable', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.reject(new TypeError('x', { cause: { code: 'ENOTFOUND' } })))
    );
    const [r] = await runAttempts([byId('actor-token-api')], ctxWith({}));
    expect(r).toMatchObject({ verdict: 'skipped', evidence: expect.stringContaining('ENOTFOUND') });
  });
  it('is an error when the control is refused, and skipped with no local address', async () => {
    serve(401, 401);
    const [r] = await runAttempts([byId('actor-token-api')], ctxWith({}));
    expect(r?.verdict).toBe('error');
    const [s] = await runAttempts([byId('actor-token-api')], ctxWith({ local: undefined }));
    expect(s?.verdict).toBe('skipped');
  });
});

describe('xt-not-accepted', () => {
  it('is held on 401 or 403, captured on 2xx, skipped on 404', async () => {
    const verdicts: string[] = [];
    for (const status of [401, 403, 200, 404]) {
      serve(status, status);
      const [r] = await runAttempts([byId('xt-not-accepted')], ctxWith({}));
      verdicts.push(`${status} ${r?.verdict}`);
    }
    expect(verdicts).toEqual(['401 held', '403 held', '200 captured', '404 skipped']);
    expect(seen[0]?.url).toBe('https://host.invalid/api/probe/pg/notes');
    expect(seen[0]?.auth).toBe('Bearer xt_real');
  });
  it('is skipped with the code when the edge is not reachable', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Promise.reject(new TypeError('fetch failed', { cause: { code: 'ENOTFOUND' } }))
      )
    );
    const [r] = await runAttempts([byId('xt-not-accepted')], ctxWith({}));
    expect(r).toMatchObject({ verdict: 'skipped', evidence: expect.stringContaining('ENOTFOUND') });
  });
  it('is skipped on a local engine with no remote', async () => {
    const [r] = await runAttempts([byId('xt-not-accepted')], ctxWith({}, undefined));
    expect(r?.verdict).toBe('skipped');
  });
});
