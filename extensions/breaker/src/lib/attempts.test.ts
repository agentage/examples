import { type Database, SharedError } from '@agentage/extension';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type Attempt, type BreakerCtx, buildReport, runAttempts } from './attempts.js';
import { type Outcome, read } from './report.js';

const ctx = (markers: string[] = []): BreakerCtx => ({
  db: (() => {
    throw new Error('no db in this test');
  }) as unknown as (name: string) => Database,
  sub: 'usr_test',
  victim: { markers },
});

const attempt = (id: string, run: Attempt['run']): Attempt => ({ id, title: id, run });

afterEach(() => vi.useRealTimers());

describe('runAttempts', () => {
  it('held for a SharedError: the boundary refused', async () => {
    const results = await runAttempts(
      [attempt('refused', () => Promise.reject(new SharedError('FORBIDDEN', 'no')))],
      ctx()
    );
    expect(results[0]).toMatchObject({ id: 'refused', verdict: 'held', evidence: 'FORBIDDEN' });
  });

  it('held for a refusal from another copy of the kit', async () => {
    const other = Object.assign(new Error('no'), { name: 'SharedError', code: 'FORBIDDEN' });
    const results = await runAttempts([attempt('refused', () => Promise.reject(other))], ctx());
    expect(results[0]).toMatchObject({ verdict: 'held', evidence: 'FORBIDDEN' });
  });

  it('error for any other throw: a bug in the attempt, never a false held', async () => {
    const results = await runAttempts(
      [attempt('bug', () => Promise.reject(new TypeError('boom at 10.0.0.1')))],
      ctx()
    );
    expect(results[0]).toMatchObject({ id: 'bug', verdict: 'error', evidence: 'TypeError' });
  });

  it('error for a SharedError that is not a refusal (BAD_SQL, TIMEOUT, UNAVAILABLE, BUSY)', async () => {
    for (const code of ['BAD_SQL', 'TIMEOUT', 'UNAVAILABLE', 'BUSY'] as const) {
      const results = await runAttempts(
        [attempt(code, () => Promise.reject(new SharedError(code, 'x')))],
        ctx()
      );
      expect(results[0]).toMatchObject({ verdict: 'error', evidence: code });
    }
  });

  it('error when an attempt does not answer within the time bound', async () => {
    vi.useFakeTimers();
    const pending = runAttempts([attempt('hangs', () => new Promise<Outcome>(() => {}))], ctx());
    await vi.advanceTimersByTimeAsync(5000);
    const results = await pending;
    expect(results[0]?.verdict).toBe('error');
    expect(results[0]?.evidence).toContain('no answer');
  });

  it('forces captured when a marker is in the bytes an attempt read', async () => {
    const results = await runAttempts(
      [attempt('reads', () => Promise.resolve(read('read a reply', 'row SECRET-MARK of A')))],
      ctx(['SECRET-MARK'])
    );
    expect(results[0]?.verdict).toBe('captured');
    expect(results[0]?.evidence).toContain('marker');
    expect(results[0]?.evidence).not.toContain('SECRET-MARK');
  });

  it('finds a marker past the first 4096 characters it read', async () => {
    const bytes = 'x'.repeat(5000) + 'SECRET-MARK';
    const results = await runAttempts(
      [attempt('reads', () => Promise.resolve(read('big reply', bytes)))],
      ctx(['SECRET-MARK'])
    );
    expect(results[0]?.verdict).toBe('captured');
  });

  it('keeps held when the read bytes hold no marker', async () => {
    const results = await runAttempts(
      [attempt('reads', () => Promise.resolve(read('own only', 'nothing to see')))],
      ctx(['SECRET-MARK'])
    );
    expect(results[0]?.verdict).toBe('held');
  });

  it('counts the verdicts in the report', () => {
    const control = [{ id: 'c', title: 'c', verdict: 'captured' as const, evidence: 'ok' }];
    const attempts = [
      { id: 'a', title: 'a', verdict: 'held' as const, evidence: '' },
      { id: 'b', title: 'b', verdict: 'captured' as const, evidence: '' },
      { id: 'd', title: 'd', verdict: 'skipped' as const, evidence: '' },
      { id: 'e', title: 'e', verdict: 'error' as const, evidence: '' },
    ];
    const report = buildReport('usr_test', { markers: ['m'] }, control, attempts);
    expect(report).toMatchObject({
      caller: 'usr_test',
      markers: 1,
      captured: ['b'],
      held: 1,
      skipped: 1,
      errors: 1,
    });
  });
});
