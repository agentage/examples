import { type PartContext } from '@agentage/extension';
import { closeJob, jobsIn, markRunning, type CheckId, type Job, type Result } from '../lib/jobs.js';
import { checkKept, checkNoStore, type recordBoot } from './checks-host.js';
import { checkFull, checkMemory, checkPids } from './checks-limits.js';
import {
  checkDirect,
  checkGranted,
  checkInside,
  checkIpLiteral,
  checkNotGranted,
} from './checks-net.js';
import { checkActorToken, checkRunAs } from './checks-user.js';
import { proxyOf } from './net.js';

// The app host row: the first label of the origin (test for test.agentage.io).
export const hostOf = (ctx: PartContext): string => {
  const first = URL.canParse(ctx.extension.origin) ? new URL(ctx.extension.origin).hostname : '';
  return first.split('.')[0] || 'test';
};

export type Boot = Awaited<ReturnType<typeof recordBoot>>;
const run = (ctx: PartContext, boot: Boot, job: Job): Promise<Result> => {
  const checks: Partial<Record<CheckId, () => Promise<Result>>> = {
    a: checkGranted,
    b: () => checkNotGranted(),
    c: () => checkIpLiteral(),
    d: checkDirect,
    e: () => checkInside(hostOf(ctx), proxyOf(ctx.extension.id)),
    f: () => checkFull(ctx),
    g: () => checkKept(ctx, boot),
    h: () => checkPids(),
    i: () => checkMemory(),
    j: () => checkRunAs(ctx, job.sub, `j-${job.id}`),
    k: checkActorToken,
    l: checkNoStore,
  };
  return checks[job.check]?.() ?? Promise.resolve({ status: 'skipped', code: 'NOT_BUILT' });
};

// A job still running at a start ended with the process: i expects that, any other did not.
export const closeStale = async (ctx: PartContext, boot: Boot): Promise<void> => {
  for (const job of await jobsIn(ctx, 'running')) {
    const killed = job.check === 'i';
    await closeJob(ctx, job.id, {
      status: killed ? 'held' : 'error',
      code: killed ? 'KILLED_RESTARTED' : 'RESTARTED',
      n: boot.boots,
    });
  }
};

export const runOpenJobs = async (ctx: PartContext, boot: Boot): Promise<number> => {
  const open = await jobsIn(ctx, 'open');
  for (const job of open) {
    if (!(await markRunning(ctx, job.id))) continue;
    const result = await run(ctx, boot, job).catch((): Result => ({
      status: 'error',
      code: 'INTERNAL',
    }));
    await closeJob(ctx, job.id, result);
    ctx.log.info(`job ${job.id} ${job.check} ${result.status} ${result.code}`);
  }
  return open.length;
};
