import { type WorkerContext } from '@agentage/extension';
import { answerAsks } from '../lib/actor.js';

// The actor job polls this long each minute, so an ask waits about 2 s, not a minute.
const POLL_MS = 2_000;
const WINDOW_MS = 50_000;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Every minute one tick into the store; the kit never runs a job twice at once and saves each run.
export function create(ctx: WorkerContext) {
  const { schedule, store, log } = ctx;
  schedule(
    'tick',
    '* * * * *',
    async () => {
      const { rows } = await store.query('insert into ticks (job) values ($1) returning id', [
        'tick',
      ]);
      log.info(`tick ${String(rows[0]?.['id'])}`);
    },
    { timeout: '30s' }
  );
  schedule(
    'actor',
    '* * * * *',
    async () => {
      for (const end = Date.now() + WINDOW_MS; Date.now() < end; await sleep(POLL_MS))
        await answerAsks(ctx);
    },
    { timeout: '58s' }
  );
}
