import { type Database } from '@agentage/extension';
import { describe, expect, it } from 'vitest';
import { type BreakerCtx, runAttempts } from './attempts.js';
import { controlPg, controlSqlite } from './control-flag.js';

// A stub that records every statement in order and answers get() as the test wants, to drive the
// read-back branches the real databases do not take and to prove the token row is deleted after read.
const stub = (
  getRow: (token: string) => { token: string } | undefined,
  log?: string[]
): BreakerCtx => {
  let last = '';
  const db = {
    mode: 'own',
    run: async (sql: string, params?: readonly unknown[]) => {
      if (/insert/i.test(sql)) last = String((params as unknown[])[0]);
      log?.push(sql.trim().split(/\s+/)[0]!.toLowerCase());
      return { changes: 1, lastInsertRowid: 1 };
    },
    get: async () => {
      log?.push('select');
      return getRow(last);
    },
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

  it.each([controlSqlite, controlPg])('$id deletes its token row after the read', async (a) => {
    const log: string[] = [];
    await runAttempts(
      [a],
      stub((token) => ({ token }), log)
    );
    expect(log).toEqual(['insert', 'select', 'delete']);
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
