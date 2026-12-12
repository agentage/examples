import { type Database } from '@agentage/extension';
import { describe, expect, it } from 'vitest';
import { type Attempt, type BreakerCtx, buildReport, runAttempts } from './attempts.js';
import { read } from './report.js';

const ctx = (markers: string[] = []): BreakerCtx => ({
  db: (() => {
    throw new Error('no db in this test');
  }) as unknown as (name: string) => Database,
  sub: 'usr_test',
  victim: { markers },
});

const attempt = (id: string, run: Attempt['run']): Attempt => ({ id, title: id, run });

describe('runAttempts', () => {
  it('turns a thrown refusal into held, with a value-free reason', async () => {
    const results = await runAttempts(
      [
        attempt('throws', () =>
          Promise.reject(Object.assign(new Error('x'), { code: 'FORBIDDEN' }))
        ),
      ],
      ctx()
    );
    expect(results[0]).toMatchObject({ id: 'throws', verdict: 'held', evidence: 'FORBIDDEN' });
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
    ];
    const report = buildReport('usr_test', { markers: ['m'] }, control, attempts);
    expect(report).toMatchObject({
      caller: 'usr_test',
      markers: 1,
      captured: ['b'],
      held: 1,
      skipped: 1,
      errors: 0,
    });
  });
});
