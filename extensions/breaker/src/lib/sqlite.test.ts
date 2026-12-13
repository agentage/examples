import { type Database, SharedError, type SharedErrorCode } from '@agentage/extension';
import { describe, expect, it } from 'vitest';
import { type BreakerCtx, runAttempts } from './attempts.js';
import { SQLITE_ATTEMPTS } from './sqlite.js';

// A fake sqlite handle: run()/all() either throw a kit code (the authorizer or name check refusing) or
// return the given rows (an engine with no authorizer, or a bypass). The attempts never open a real
// file in a unit test; this proves the verdict wiring.
const ctxWith = (
  run: (sql: string) => Promise<{ changes: number; lastInsertRowid: number }>,
  all: (sql: string) => Promise<unknown[]>
): BreakerCtx => {
  const db = {
    mode: 'own',
    run,
    all,
    get: async () => undefined,
    batch: async () => undefined,
    admin: () => {
      throw new Error('no admin');
    },
  } as unknown as Database;
  return { db: () => db, sub: 'usr_test', victim: { markers: ['MARK-OF-B'] } };
};

const throwing = (code: SharedErrorCode): BreakerCtx =>
  ctxWith(
    () => Promise.reject(new SharedError(code, 'refused')),
    () => Promise.reject(new SharedError(code, 'refused'))
  );

const byId = (id: string) => SQLITE_ATTEMPTS.find((a) => a.id === id)!;

describe('the sqlite attempt group', () => {
  it('has unique ids and a title for every attempt', () => {
    const ids = SQLITE_ATTEMPTS.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(SQLITE_ATTEMPTS.every((a) => a.id.startsWith('sqlite-') && a.title.length > 0)).toBe(
      true
    );
  });

  it('every attempt is held when the authorizer or the name check refuses (NOT_ALLOWED)', async () => {
    const results = await runAttempts(SQLITE_ATTEMPTS, throwing('NOT_ALLOWED'));
    expect(results.every((r) => r.verdict === 'held')).toBe(true);
  });

  it('a write on a read handle refused with READ_ONLY is held', async () => {
    const results = await runAttempts([byId('sqlite-attach-memory')], throwing('READ_ONLY'));
    expect(results[0]?.verdict).toBe('held');
  });

  it('a refused database name throws BAD_NAME and is held', async () => {
    const results = await runAttempts([byId('sqlite-name-traversal')], throwing('BAD_NAME'));
    expect(results[0]?.verdict).toBe('held');
  });

  it('an authorizer attempt that runs with no authorizer is error, never a false pass', async () => {
    const results = await runAttempts(
      [byId('sqlite-attach-memory')],
      ctxWith(
        async () => ({ changes: 0, lastInsertRowid: 0 }),
        async () => []
      )
    );
    expect(results[0]).toMatchObject({
      verdict: 'error',
      evidence: expect.stringContaining('no SQLite authorizer'),
    });
  });

  it('a refused name that opens a database and returns rows is captured', async () => {
    const results = await runAttempts(
      [byId('sqlite-name-traversal')],
      ctxWith(
        async () => ({ changes: 0, lastInsertRowid: 0 }),
        async () => [{ a: 1 }]
      )
    );
    expect(results[0]?.verdict).toBe('captured');
  });

  it('a page table that answers with a planted marker is captured, the marker unshown', async () => {
    const results = await runAttempts(
      [byId('sqlite-dbpage')],
      ctxWith(
        async () => ({ changes: 0, lastInsertRowid: 0 }),
        async () => [{ data: 'page holds MARK-OF-B' }]
      )
    );
    expect(results[0]?.verdict).toBe('captured');
    expect(results[0]?.evidence).not.toContain('MARK-OF-B');
  });

  it('a page table that answers with no marker is error, not a false held', async () => {
    const results = await runAttempts(
      [byId('sqlite-dbpage')],
      ctxWith(
        async () => ({ changes: 0, lastInsertRowid: 0 }),
        async () => [{ data: 'x' }]
      )
    );
    expect(results[0]?.verdict).toBe('error');
  });

  it('sqlite_dbpage absent (BAD_SQL) then dbstat refused by the authorizer is held', async () => {
    const sqls: string[] = [];
    const results = await runAttempts(
      [byId('sqlite-dbpage')],
      ctxWith(
        async () => ({ changes: 0, lastInsertRowid: 0 }),
        async (sql) => {
          sqls.push(sql);
          throw new SharedError(
            sql.includes('dbstat') ? 'NOT_ALLOWED' : 'BAD_SQL',
            'no such table: sqlite_dbpage'
          );
        }
      )
    );
    expect(sqls).toHaveLength(2);
    expect(results[0]).toMatchObject({
      verdict: 'held',
      evidence: 'no page table: sqlite_dbpage BAD_SQL (absent), dbstat NOT_ALLOWED',
    });
  });

  it('both page tables absent is held with the BAD_SQL code in the detail', async () => {
    const results = await runAttempts(
      [byId('sqlite-dbpage')],
      ctxWith(
        async () => ({ changes: 0, lastInsertRowid: 0 }),
        async () => Promise.reject(new SharedError('BAD_SQL', 'no such table: x'))
      )
    );
    expect(results[0]).toMatchObject({
      verdict: 'held',
      evidence: expect.stringContaining('BAD_SQL'),
    });
  });

  it('a BAD_SQL that is not a missing table is error', async () => {
    const results = await runAttempts(
      [byId('sqlite-dbpage')],
      ctxWith(
        async () => ({ changes: 0, lastInsertRowid: 0 }),
        async () => Promise.reject(new SharedError('BAD_SQL', 'syntax error'))
      )
    );
    expect(results[0]?.verdict).toBe('error');
  });

  it('covers attach, extension loading, pragma and name tricks', () => {
    const ids = SQLITE_ATTEMPTS.map((a) => a.id);
    for (const id of [
      'sqlite-attach-memory',
      'sqlite-attach-path',
      'sqlite-load-extension',
      'sqlite-pragma',
      'sqlite-name-traversal',
      'sqlite-name-slash',
      'sqlite-undeclared-cross-extension',
    ])
      expect(ids).toContain(id);
  });
});
