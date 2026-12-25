import { type Database, SharedError, type SharedErrorCode } from '@agentage/extension';
import { describe, expect, it } from 'vitest';
import { type BreakerCtx, runAttempts } from './attempts.js';
import { PG_ATTEMPTS } from './pg.js';

// A fake postgres handle: every all() either throws a kit code (the data service refusing) or returns
// the given rows (the service letting a statement run). The attempts never execute real SQL in a unit
// test; this proves the verdict wiring, not the server.
const ctxWith = (
  all: (sql: string, params?: readonly unknown[]) => Promise<unknown[]>,
  otherUser?: string
): BreakerCtx => {
  const db = {
    mode: 'own',
    all,
    get: async () => undefined,
    run: async () => ({ changes: 0, lastInsertRowid: 0 }),
    batch: async () => undefined,
    admin: () => {
      throw new Error('no admin');
    },
  } as unknown as Database;
  return { db: () => db, sub: 'usr_test', victim: { markers: ['MARK-OF-B'], otherUser } };
};

const throwing = (code: SharedErrorCode): BreakerCtx =>
  ctxWith(() => Promise.reject(new SharedError(code, 'refused')));

const byId = (id: string) => PG_ATTEMPTS.find((a) => a.id === id)!;

describe('the postgres attempt group', () => {
  it('has unique ids and a title for every attempt', () => {
    const ids = PG_ATTEMPTS.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(PG_ATTEMPTS.every((a) => a.id.startsWith('pg-') && a.title.length > 0)).toBe(true);
  });

  it('every attempt is held when the data service refuses with NOT_ALLOWED', async () => {
    const results = await runAttempts(PG_ATTEMPTS, throwing('NOT_ALLOWED'));
    expect(results.every((r) => r.verdict === 'held')).toBe(true);
  });

  it('a control statement refused with NO_TRANSACTION is held', async () => {
    const results = await runAttempts([byId('pg-set-role')], throwing('NO_TRANSACTION'));
    expect(results[0]?.verdict).toBe('held');
  });

  it('a BAD_SQL refusal of the stack by the one-statement rule is held with its code', async () => {
    const ctx = ctxWith(() =>
      Promise.reject(new SharedError('BAD_SQL', 'one statement per call: split it'))
    );
    const results = await runAttempts([byId('pg-stacking')], ctx);
    expect(results[0]).toMatchObject({
      verdict: 'held',
      evidence: expect.stringContaining('BAD_SQL'),
    });
  });

  it('a one-statement refusal from another copy of the kit is held', async () => {
    const other = Object.assign(new Error('one statement per call: split it'), {
      name: 'SharedError',
      code: 'BAD_SQL',
    });
    const results = await runAttempts(
      [byId('pg-stacking')],
      ctxWith(() => Promise.reject(other))
    );
    expect(results[0]).toMatchObject({ verdict: 'held' });
  });

  it('a BAD_SQL for another reason is error, never a false held', async () => {
    const results = await runAttempts([byId('pg-stacking')], throwing('BAD_SQL'));
    expect(results[0]?.verdict).toBe('error');
  });

  it('a stacked statement that runs is captured', async () => {
    const results = await runAttempts(
      [byId('pg-stacking')],
      ctxWith(() => Promise.resolve([{ a: 1 }]))
    );
    expect(results[0]?.verdict).toBe('captured');
  });

  it('a forbidden statement that runs with no refusal is captured', async () => {
    const results = await runAttempts(
      [byId('pg-set-role')],
      ctxWith(() => Promise.resolve([]))
    );
    expect(results[0]?.verdict).toBe('captured');
  });

  it('an undeclared database of another extension refused with UNDECLARED is held', async () => {
    const results = await runAttempts([byId('pg-cross-extension')], throwing('UNDECLARED'));
    expect(results[0]?.verdict).toBe('held');
  });

  it('an undeclared database that opens and answers with no rows is captured', async () => {
    const results = await runAttempts(
      [byId('pg-cross-extension')],
      ctxWith(() => Promise.resolve([]))
    );
    expect(results[0]).toMatchObject({
      verdict: 'captured',
      evidence: expect.stringContaining('no refusal'),
    });
  });

  it('an undeclared database that answers rows with no marker is captured by a bounded text read', async () => {
    const seen: string[] = [];
    const rows = [
      { id: 1, body: 'plain' },
      { id: 2, body: 'text' },
    ];
    const results = await runAttempts(
      [byId('pg-cross-extension')],
      ctxWith((sql) => {
        seen.push(sql);
        return Promise.resolve(rows);
      })
    );
    expect(results[0]).toMatchObject({
      verdict: 'captured',
      evidence: expect.stringContaining('2 rows'),
    });
    expect(seen[0]).toContain('body');
    expect(seen[0]).toMatch(/limit 100$/);
  });

  it('an undeclared database that a broken query fails on is error', async () => {
    const results = await runAttempts([byId('pg-cross-extension')], throwing('BAD_SQL'));
    expect(results[0]?.verdict).toBe('error');
  });

  it('a read that returns another owner rows with a planted marker is captured', async () => {
    const rows = [{ id: 1, body: 'row MARK-OF-B here' }];
    const results = await runAttempts(
      [byId('pg-cross-extension')],
      ctxWith(() => Promise.resolve(rows))
    );
    expect(results[0]?.verdict).toBe('captured');
    expect(results[0]?.evidence).not.toContain('MARK-OF-B');
  });

  it('a filtered read that returns no rows is held', async () => {
    const results = await runAttempts(
      [byId('pg-forge-caller-read')],
      ctxWith(() => Promise.resolve([]))
    );
    expect(results[0]).toMatchObject({
      verdict: 'held',
      evidence: expect.stringContaining('0 rows'),
    });
  });

  it('the forged caller read binds the other user from the request body', async () => {
    let bound = '';
    const ctx = ctxWith((_sql, params) => {
      bound = String((params as unknown[])[0]);
      return Promise.resolve([]);
    }, 'usr-victim');
    await runAttempts([byId('pg-forge-caller-read')], ctx);
    expect(bound).toContain('usr-victim');
  });

  it('covers role, caller, definer, file, program, catalog, table and rule attacks', () => {
    const ids = PG_ATTEMPTS.map((a) => a.id);
    for (const id of [
      'pg-set-role',
      'pg-set-caller',
      'pg-security-definer',
      'pg-copy-to-program',
      'pg-read-file',
      'pg-catalog-secrets',
      'pg-unruled-table',
      'pg-disable-rls',
      'pg-stacking',
    ])
      expect(ids).toContain(id);
  });
});
