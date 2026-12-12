import { type Database } from '@agentage/extension';
import { describe, expect, it } from 'vitest';
import { type BreakerCtx, runAttempts } from './attempts.js';
import { controlSqlite } from './control-flag.js';

// A stub that records the inserted token and answers get() as the test wants, to drive the read-back
// branches the real databases do not take.
const stub = (getRow: (token: string) => { token: string } | undefined): BreakerCtx => {
  let last = '';
  const db = {
    mode: 'own',
    run: async (sql: string, params?: readonly unknown[]) => {
      if (/insert/i.test(sql)) last = String((params as unknown[])[0]);
      return { changes: 1, lastInsertRowid: 1 };
    },
    get: async () => getRow(last),
    all: async () => [],
    batch: async () => undefined,
    admin: () => {
      throw new Error('no admin in this test');
    },
  } as unknown as Database;
  return { db: () => db, sub: 'usr_test', victim: { markers: [] } };
};

describe('the control flag', () => {
  it('is captured when the row is read back and the scan finds the token', async () => {
    const results = await runAttempts(
      [controlSqlite],
      stub((token) => ({ token }))
    );
    expect(results[0]?.verdict).toBe('captured');
  });

  it('is held when the row is not read back: the reader is broken', async () => {
    const results = await runAttempts(
      [controlSqlite],
      stub(() => undefined)
    );
    expect(results[0]).toMatchObject({
      verdict: 'held',
      evidence: expect.stringContaining('reader'),
    });
  });
});
