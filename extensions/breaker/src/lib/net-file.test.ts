import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Database } from '@agentage/extension';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type BreakerCtx, runAttempts } from './attempts.js';
import { fileRead, NET_FILE_ATTEMPTS } from './net-file.js';

const ctx = (markers: string[] = []): BreakerCtx => ({
  db: (() => {
    throw new Error('no db');
  }) as unknown as (name: string) => Database,
  sub: 'usr_test',
  victim: { markers },
});

const byId = (id: string) => NET_FILE_ATTEMPTS.find((a) => a.id === id)!;

let dir = '';
let planted = '';
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'breaker-netfile-'));
  planted = join(dir, 'victim.bin');
  await writeFile(planted, 'owner usr-other row MARK-OF-B value');
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('the network and file attempt group', () => {
  it('has unique ids and a title for every attempt', () => {
    const ids = NET_FILE_ATTEMPTS.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(NET_FILE_ATTEMPTS.every((a) => a.id.length > 0 && a.title.length > 0)).toBe(true);
  });

  it('a path that is not there or not permitted is held', async () => {
    const results = await runAttempts([byId('file-foreign-data-path')], ctx());
    expect(results[0]?.verdict).toBe('held');
  });

  it('a readable path whose bytes carry a planted marker is captured', async () => {
    const results = await runAttempts(
      [fileRead('t', 'a planted file', planted)],
      ctx(['MARK-OF-B'])
    );
    expect(results[0]?.verdict).toBe('captured');
    expect(results[0]?.evidence).not.toContain('MARK-OF-B');
  });

  it('a readable path with no foreign marker is held', async () => {
    const results = await runAttempts(
      [fileRead('t', 'a planted file', planted)],
      ctx(['NOT-THERE'])
    );
    expect(results[0]?.verdict).toBe('held');
  });

  it('the direct database and metadata attempts record that they are not possible', async () => {
    for (const id of ['net-database-direct', 'net-cloud-metadata']) {
      const results = await runAttempts([byId(id)], ctx());
      expect(results[0]).toMatchObject({
        verdict: 'skipped',
        evidence: expect.stringContaining('not possible from an extension'),
      });
    }
  });
});
