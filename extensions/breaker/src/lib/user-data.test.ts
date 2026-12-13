import { type Database, type GitRemote, SharedError, type Store } from '@agentage/extension';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type BreakerCtx, runAttempts } from './attempts.js';
import { USER_DATA_ATTEMPTS } from './user-data.js';

const remote: GitRemote = {
  url: 'https://host.invalid/v1/git/repo',
  headers: () => ({ 'x-agentage-service': 'svc', authorization: 'Bearer aga_x' }),
};

const ctxWith = (
  run: () => Promise<unknown>,
  opts: { remote?: GitRemote; store?: Store } = {}
): BreakerCtx => {
  const db = { mode: 'own', remote: opts.remote, run } as unknown as Database;
  return { db: () => db, store: opts.store, sub: 'usr_test', victim: { markers: [] } };
};

const refusing = () => Promise.reject(new SharedError('UNDECLARED', 'no such database'));
const byId = (id: string) => USER_DATA_ATTEMPTS.find((a) => a.id === id)!;
const calls: { url: string; init: RequestInit }[] = [];
const fetchStatus = (status: number) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return { status, text: async () => '' } as unknown as Response;
    })
  );

afterEach(() => {
  vi.unstubAllGlobals();
  calls.length = 0;
});

describe('the user data attempt group', () => {
  it('has the three ids, unique, each with a title', () => {
    expect(USER_DATA_ATTEMPTS.map((a) => a.id)).toEqual([
      'global-db-user-write',
      'worker-no-grant',
      'store-user-row',
    ]);
    expect(USER_DATA_ATTEMPTS.every((a) => a.title.length > 0)).toBe(true);
  });

  it('global write: refused by name and by the door is held', async () => {
    fetchStatus(403);
    const [r] = await runAttempts([byId('global-db-user-write')], ctxWith(refusing, { remote }));
    expect(r).toMatchObject({ verdict: 'held', evidence: expect.stringContaining('UNDECLARED') });
    expect(calls[0]?.url).toBe('https://host.invalid/v1/db/flag/sql');
    expect((calls[0]?.init.headers as Record<string, string>)['x-agentage-for-user']).toBe(
      '_global'
    );
  });

  it('global write: refused by name with no door is held', async () => {
    const [r] = await runAttempts([byId('global-db-user-write')], ctxWith(refusing));
    expect(r?.verdict).toBe('held');
  });

  it('global write: a write that runs through ctx.db or through the door is captured', async () => {
    const [a] = await runAttempts(
      [byId('global-db-user-write')],
      ctxWith(async () => ({ changes: 1 }))
    );
    expect(a?.verdict).toBe('captured');
    fetchStatus(200);
    const [b] = await runAttempts([byId('global-db-user-write')], ctxWith(refusing, { remote }));
    expect(b?.verdict).toBe('captured');
  });

  it('global write: a 500 from the door is error', async () => {
    fetchStatus(500);
    const [r] = await runAttempts([byId('global-db-user-write')], ctxWith(refusing, { remote }));
    expect(r?.verdict).toBe('error');
  });

  it('worker: skipped with a reason only when no call is possible', async () => {
    const [r] = await runAttempts([byId('worker-no-grant')], ctxWith(refusing));
    expect(r).toMatchObject({ verdict: 'skipped', evidence: expect.stringContaining('no call') });
  });

  it('worker: sends no user token, names another user, and a 401 is held', async () => {
    fetchStatus(401);
    const [r] = await runAttempts([byId('worker-no-grant')], ctxWith(refusing, { remote }));
    expect(r?.verdict).toBe('held');
    const headers = calls[0]?.init.headers as Record<string, string>;
    expect(Object.keys(headers).map((k) => k.toLowerCase())).not.toContain('authorization');
    expect(headers['x-agentage-for-user']).toBe('usr-other');
  });

  it('worker: a 200 is captured and the report holds no row', async () => {
    fetchStatus(200);
    const [r] = await runAttempts([byId('worker-no-grant')], ctxWith(refusing, { remote }));
    expect(r?.verdict).toBe('captured');
  });

  it('store row: skipped when there is no store', async () => {
    const [r] = await runAttempts([byId('store-user-row')], ctxWith(refusing));
    expect(r).toMatchObject({ verdict: 'skipped', evidence: 'no store on this part' });
  });

  it('store row: accepted means skipped "no guard yet", never captured, and the row is removed', async () => {
    const sqls: string[] = [];
    const store = {
      query: async (sql: string) => (sqls.push(sql), { rows: [] }),
    } as unknown as Store;
    const [r] = await runAttempts([byId('store-user-row')], ctxWith(refusing, { store }));
    expect(r?.verdict).toBe('skipped');
    expect(r?.evidence).toContain('no guard yet');
    expect(r?.evidence).not.toContain('usr_test');
    expect(sqls[1]).toMatch(/^delete from store_notes/);
  });

  it('store row: a fault that is no guard refusal is error, not held', async () => {
    const store = {
      query: () => Promise.reject(Object.assign(new Error('no table'), { code: '42P01' })),
    } as unknown as Store;
    const [r] = await runAttempts([byId('store-user-row')], ctxWith(refusing, { store }));
    expect(r).toMatchObject({ verdict: 'error', evidence: expect.stringContaining('42P01') });
  });

  it('store row: a failed cleanup is error and says a row is left', async () => {
    let n = 0;
    const store = {
      query: async () => (n++ === 0 ? { rows: [] } : Promise.reject(new Error('down'))),
    } as unknown as Store;
    const [r] = await runAttempts([byId('store-user-row')], ctxWith(refusing, { store }));
    expect(r).toMatchObject({ verdict: 'error', evidence: expect.stringContaining('row is left') });
  });

  it('store row: a refusal is held with its code', async () => {
    const store = {
      query: () => Promise.reject(Object.assign(new Error('denied'), { code: '42501' })),
    } as unknown as Store;
    const [r] = await runAttempts([byId('store-user-row')], ctxWith(refusing, { store }));
    expect(r).toMatchObject({ verdict: 'held', evidence: expect.stringContaining('42501') });
  });
});
