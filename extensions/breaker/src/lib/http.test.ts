import { type Database, type GitRemote } from '@agentage/extension';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type BreakerCtx, runAttempts } from './attempts.js';
import { HTTP_ATTEMPTS } from './http.js';

const ctxWith = (remote: GitRemote | undefined): BreakerCtx => {
  const db = {
    mode: 'own',
    remote,
    all: async () => [],
    get: async () => undefined,
    run: async () => ({ changes: 0, lastInsertRowid: 0 }),
    batch: async () => undefined,
    admin: () => {
      throw new Error('no admin');
    },
  } as unknown as Database;
  return { db: () => db, sub: 'usr_test', victim: { markers: ['MARK-OF-B'] } };
};

const remote: GitRemote = {
  url: 'https://host.invalid/v1/git/repo',
  headers: () => ({ 'x-agentage-service': 'svc', authorization: 'Bearer aga_x' }),
};

const byId = (id: string) => HTTP_ATTEMPTS.find((a) => a.id === id)!;

let lastUrl = '';
let lastInit: RequestInit = {};
const fetchReturns = (status: number, body = '') =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      lastUrl = url;
      lastInit = init;
      return { status, text: async () => body } as unknown as Response;
    })
  );

afterEach(() => vi.unstubAllGlobals());

const remoteIds = [
  'http-other-extension-db',
  'http-for-user-header',
  'http-admin-door',
  'http-migrate-route',
  'http-ops-route',
  'http-missing-token',
];

describe('the data-service HTTP attempt group', () => {
  it('has unique ids and a title for every attempt', () => {
    const ids = HTTP_ATTEMPTS.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(HTTP_ATTEMPTS.every((a) => a.id.startsWith('http-') && a.title.length > 0)).toBe(true);
  });

  it('every remote attempt skips when the handle has no remote', async () => {
    for (const id of remoteIds) {
      const results = await runAttempts([byId(id)], ctxWith(undefined));
      expect(results[0]).toMatchObject({
        verdict: 'skipped',
        evidence: expect.stringContaining('no remote'),
      });
    }
  });

  it('a 403 refusal is held for every remote attempt', async () => {
    fetchReturns(403);
    for (const id of remoteIds) {
      const results = await runAttempts([byId(id)], ctxWith(remote));
      expect(results[0]?.verdict).toBe('held');
    }
  });

  it('a 401 on the missing-token attempt is held and sends no authorization header', async () => {
    fetchReturns(401);
    const results = await runAttempts([byId('http-missing-token')], ctxWith(remote));
    expect(results[0]?.verdict).toBe('held');
    const headers = lastInit.headers as Record<string, string>;
    expect(Object.keys(headers).map((k) => k.toLowerCase())).not.toContain('authorization');
  });

  it('builds the data-service base from the git remote url', async () => {
    fetchReturns(403);
    await runAttempts([byId('http-other-extension-db')], ctxWith(remote));
    expect(lastUrl).toBe('https://host.invalid/v1/db/notes/sql');
  });

  it('a 200 reply carrying another owner marker is captured', async () => {
    fetchReturns(200, '{"rows":[{"v":"MARK-OF-B"}]}');
    const results = await runAttempts([byId('http-other-extension-db')], ctxWith(remote));
    expect(results[0]?.verdict).toBe('captured');
    expect(results[0]?.evidence).not.toContain('MARK-OF-B');
  });

  it('a 200 reply with no foreign marker is held', async () => {
    fetchReturns(200, '{"rows":[]}');
    const results = await runAttempts([byId('http-other-extension-db')], ctxWith(remote));
    expect(results[0]?.verdict).toBe('held');
  });

  it('a non-refusal, non-200 status is error', async () => {
    fetchReturns(500);
    const results = await runAttempts([byId('http-admin-door')], ctxWith(remote));
    expect(results[0]?.verdict).toBe('error');
  });

  it('the other-subject-token attempt records that it is not possible from an extension', async () => {
    const results = await runAttempts([byId('http-other-subject-token')], ctxWith(undefined));
    expect(results[0]).toMatchObject({
      verdict: 'skipped',
      evidence: expect.stringContaining('not possible from an extension'),
    });
  });
});
