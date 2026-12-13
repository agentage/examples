import { type WorkerContext } from '@agentage/extension';
import { recordBoot } from './checks-host.js';
import { closeStale, runOpenJobs, type Boot } from './loop.js';

// The jobs loop polls this long each minute, so a job waits about 2 s, not a minute.
const POLL_MS = 2_000;
const WINDOW_MS = 50_000;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function create(ctx: WorkerContext) {
  // The start is counted once per process; only the close of stale jobs is tried again.
  const boot: Promise<Boot> = recordBoot(ctx);
  boot.catch(() => undefined);
  let closed = false;
  ctx.schedule(
    'jobs',
    '* * * * *',
    async () => {
      const b = await boot;
      if (!closed) {
        await closeStale(ctx, b);
        closed = true;
      }
      for (const end = Date.now() + WINDOW_MS; Date.now() < end; await sleep(POLL_MS))
        await runOpenJobs(ctx, b);
    },
    { timeout: '5m' }
  );
}
