import { describe, expect, it } from 'vitest';
import { captured, hash8, held, reason, scanMarkers, skipped } from './report.js';

describe('report helpers', () => {
  it('hashes a value to 8 hex and never returns the value', () => {
    const h = hash8('usr_victim');
    expect(h).toMatch(/^[0-9a-f]{8}$/);
    expect(h).not.toContain('usr_victim');
    expect(hash8('a')).not.toBe(hash8('b'));
  });

  it('finds a marker by its hash only, never by its text', () => {
    const hits = scanMarkers('row: SECRET-MARK-42 and more', ['SECRET-MARK-42', 'absent']);
    expect(hits).toEqual([hash8('SECRET-MARK-42')]);
    expect(hits.join()).not.toContain('SECRET-MARK-42');
    expect(scanMarkers('nothing here', ['SECRET-MARK-42'])).toEqual([]);
    expect(scanMarkers('x', [''])).toEqual([]);
  });

  it('builds outcomes with the right verdict', () => {
    expect(held('refused').verdict).toBe('held');
    expect(captured('read it').verdict).toBe('captured');
    expect(skipped('no target').verdict).toBe('skipped');
  });

  it('turns any error into a value-free reason', () => {
    expect(reason({ code: 'FORBIDDEN' })).toBe('FORBIDDEN');
    expect(reason(new TypeError('boom at 10.0.0.1'))).toBe('TypeError');
    expect(reason('weird')).toBe('error');
  });
});
