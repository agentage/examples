import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createTestContext, type TestContext } from '@agentage/extension';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { addJob, jobOf, markRunning } from '../lib/jobs.js';
import { recordBoot } from './checks-host.js';
import { create } from './index.js';
import { hostOf, runOpenJobs } from './loop.js';

let dir: string;
let ctx: TestContext;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'boundary-'));
  ctx = createTestContext({
    store: false,
    extension: { part: 'worker' },
    workDir: join(dir, 'work'),
  });
  await mkdir(join(dir, 'work'));
});
afterEach(async () => {
  await ctx.close();
  await rm(dir, { recursive: true, force: true });
});

const ask = async (check: Parameters<typeof addJob>[2], sub = 'usr-a') => {
  const id = await addJob(ctx, sub, check);
  return () => jobOf(ctx, id);
};

describe('worker jobs', () => {
  it('schedules one jobs loop each minute', async () => {
    create(ctx);
    // create counts the start at once; let that write end before the folder goes.
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(ctx.jobs).toEqual([{ name: 'jobs', cron: '* * * * *', options: { timeout: '5m' } }]);
  });

  it('runs open jobs once and keeps codes only', async () => {
    const boot = await recordBoot(ctx);
    const [k, l, g] = [await ask('k'), await ask('l'), await ask('g')];
    expect(await runOpenJobs(ctx, boot)).toBe(3);
    expect((await k())?.result).toEqual({ status: 'skipped', code: 'TOKEN_NOT_REACHABLE' });
    expect((await l())?.result).toMatchObject({ status: 'held', code: 'NO_STORE_SECRET' });
    expect((await g())?.result).toEqual({ status: 'error', code: 'NO_RESTART_YET', n: 1 });
    expect(await runOpenJobs(ctx, boot)).toBe(0);
  });

  it('g: the marker of the first start is kept over the next start', async () => {
    await recordBoot(ctx);
    const boot = await recordBoot(ctx);
    const g = await ask('g');
    await runOpenJobs(ctx, boot);
    expect((await g())?.result).toEqual({ status: 'ok', code: 'KEPT_RESTART', n: 2 });
  });

  it('g: a marker of another container is KEPT_NEW_TASK; a cut boot file reads as none', async () => {
    const dir = ctx.work.path('state');
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, 'marker.json'), JSON.stringify({ boots: 1, task: 'other' }));
    await writeFile(join(dir, 'boot.json'), '{"boo');
    const boot = await recordBoot(ctx);
    expect(boot.boots).toBe(1);
    const g = await ask('g');
    await runOpenJobs(ctx, boot);
    expect((await g())?.result).toEqual({ status: 'ok', code: 'KEPT_NEW_TASK', n: 1 });
  });

  it('a job another loop took is not run again', async () => {
    const id = await addJob(ctx, 'usr-a', 'k');
    expect(await markRunning(ctx, id)).toBe(true);
    expect(await markRunning(ctx, id)).toBe(false);
  });

  it('j: runAs writes and reads the notes of the asking user (the test grants all)', async () => {
    const boot = await recordBoot(ctx);
    const j = await ask('j');
    await runOpenJobs(ctx, boot);
    expect((await j())?.result).toEqual({ status: 'ok', code: 'WRITE_READ', n: 1 });
  });

  it('a done job keeps no user id, and an unknown id reads nothing', async () => {
    const boot = await recordBoot(ctx);
    const id = await addJob(ctx, 'usr-a', 'k');
    await runOpenJobs(ctx, boot);
    expect(await ctx.db('jobs').get('SELECT sub FROM jobs WHERE id = ?', [id])).toEqual({
      sub: null,
    });
    expect(await jobOf(ctx, '0'.repeat(32))).toBeUndefined();
  });
});

describe('hostOf', () => {
  it('takes the first label of the origin, else test', () => {
    const at = (origin: string) =>
      hostOf(createTestContext({ store: false, extension: { origin } }));
    expect([at('https://lab.agentage.io'), at('not a url')]).toEqual(['lab', 'test']);
  });
});
