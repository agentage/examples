import { type WorkerContext } from '@agentage/extension';

// The checks loop comes in the next change; until then the own worker only shows that it runs.
export function create({ schedule, log }: WorkerContext) {
  schedule('tick', '17 * * * *', async () => log.info('tick'), { timeout: '30s' });
}
