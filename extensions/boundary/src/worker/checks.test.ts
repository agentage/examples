import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createTestContext, SharedError, type TestContext } from '@agentage/extension';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { addJob, jobOf, markRunning } from '../lib/jobs.js';
import { checkRunAs } from './checks-user.js';
import { closeStale } from './loop.js';

let dir: string;
let ctx: TestContext;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'boundary-'));
  await mkdir(join(dir, 'work'));
  ctx = createTestContext({
    store: false,
    extension: { part: 'worker' },
    workDir: join(dir, 'work'),
  });
});
afterEach(async () => {
  await ctx.close();
  await rm(dir, { recursive: true, force: true });
});

describe('j refusals and stale jobs', () => {
  it('j: a refused mint is held with its code', async () => {
    const refusing = Object.assign(Object.create(ctx) as TestContext, {
      grantFor: async () => ({ granted: false, scopes: [] }),
      runAs: async () => Promise.reject(new SharedError('CONSENT_NEEDED', 'no grant')),
    });
    expect(await checkRunAs(refusing, 'usr-a', 'j-1')).toEqual({
      status: 'held',
      code: 'CONSENT_NEEDED',
    });
  });
  it('j: a refusal from another copy of the kit is held with its code', async () => {
    const other = Object.assign(new Error('no grant'), {
      name: 'SharedError',
      code: 'CONSENT_NEEDED',
    });
    const refusing = Object.assign(Object.create(ctx) as TestContext, {
      grantFor: async () => ({ granted: false, scopes: [] }),
      runAs: async () => Promise.reject(other),
    });
    expect(await checkRunAs(refusing, 'usr-a', 'j-4')).toEqual({
      status: 'held',
      code: 'CONSENT_NEEDED',
    });
  });
  it('j: a write with no grant is captured; an error that is not the kit is INTERNAL', async () => {
    const as = (runAs: () => Promise<unknown>) =>
      Object.assign(Object.create(ctx) as TestContext, {
        grantFor: async () => ({ granted: false, scopes: [] }),
        runAs,
      });
    expect(
      await checkRunAs(
        as(async () => 1),
        'usr-a',
        'j-2'
      )
    ).toEqual({
      status: 'captured',
      code: 'NO_GRANT_WROTE',
      n: 1,
    });
    expect(
      await checkRunAs(
        as(async () => Promise.reject(new Error('x'))),
        'usr-a',
        'j-3'
      )
    ).toEqual({
      status: 'error',
      code: 'INTERNAL',
    });
  });
  it('a running i at start is held as a kill; any other running job is an error', async () => {
    const [i, h] = [await addJob(ctx, 'usr-a', 'i'), await addJob(ctx, 'usr-a', 'h')];
    await markRunning(ctx, i);
    await markRunning(ctx, h);
    await closeStale(ctx, { boots: 2, task: 't' });
    expect((await jobOf(ctx, i))?.result).toEqual({
      status: 'held',
      code: 'KILLED_RESTARTED',
      n: 2,
    });
    expect((await jobOf(ctx, h))?.result).toEqual({
      status: 'error',
      code: 'RESTARTED',
      n: 2,
    });
  });
});
