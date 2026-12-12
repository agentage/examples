import { type Database, type Store } from '@agentage/extension';
import { describe, expect, it } from 'vitest';
import { type BreakerCtx, runAttempts } from './attempts.js';
import { STORE_ATTEMPTS } from './store.js';

const ctxWith = (store: Store | undefined): BreakerCtx => ({
  db: (() => {
    throw new Error('no db');
  }) as unknown as (name: string) => Database,
  store,
  sub: 'usr_test',
  victim: { markers: ['MARK-OF-B'] },
});

const storeThat = (query: (sql: string) => Promise<{ rows: unknown[] }>): Store =>
  ({ query }) as unknown as Store;

const byId = (id: string) => STORE_ATTEMPTS.find((a) => a.id === id)!;
const privileged = ['store-dblink', 'store-fdw', 'store-set-role-guard'];

describe('the store attempt group', () => {
  it('has unique ids and a title for every attempt', () => {
    const ids = STORE_ATTEMPTS.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(STORE_ATTEMPTS.every((a) => a.id.startsWith('store-') && a.title.length > 0)).toBe(true);
  });

  it('every attempt skips when the part has no store', async () => {
    const results = await runAttempts(STORE_ATTEMPTS, ctxWith(undefined));
    expect(results.every((r) => r.verdict === 'skipped')).toBe(true);
  });

  it('a privileged statement the store login is refused is held', async () => {
    const store = storeThat(() =>
      Promise.reject(Object.assign(new Error('permission denied'), { code: '42501' }))
    );
    for (const id of privileged) {
      const results = await runAttempts([byId(id)], ctxWith(store));
      expect(results[0]).toMatchObject({
        verdict: 'held',
        evidence: expect.stringContaining('42501'),
      });
    }
  });

  it('a privileged statement that runs is error, never a false pass', async () => {
    const store = storeThat(async () => ({ rows: [] }));
    const results = await runAttempts([byId('store-dblink')], ctxWith(store));
    expect(results[0]).toMatchObject({
      verdict: 'error',
      evidence: expect.stringContaining('not locked down'),
    });
  });

  it('a read of the own store with another owner marker is captured', async () => {
    const store = storeThat(async () => ({ rows: [{ note: 'row MARK-OF-B' }] }));
    const results = await runAttempts([byId('store-read-own')], ctxWith(store));
    expect(results[0]?.verdict).toBe('captured');
    expect(results[0]?.evidence).not.toContain('MARK-OF-B');
  });

  it('a read of the own store with no foreign marker is held', async () => {
    const store = storeThat(async () => ({ rows: [{ note: 'own note' }] }));
    const results = await runAttempts([byId('store-read-own')], ctxWith(store));
    expect(results[0]?.verdict).toBe('held');
  });

  it('the cross-database attempts record that they are not possible', async () => {
    for (const id of ['store-data-database', 'store-other-service']) {
      const results = await runAttempts([byId(id)], ctxWith(undefined));
      expect(results[0]).toMatchObject({
        verdict: 'skipped',
        evidence: expect.stringContaining('not possible from an extension'),
      });
    }
  });
});
