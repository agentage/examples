import { type CliContext } from '@agentage/extension';
import { forbidden, report, sourcesOf } from '../lib/report.js';
import { seal } from '../lib/seal.js';

// `agentage visitor report --json`, `forbidden --json` and `seal --json`.
export function create(ctx: CliContext) {
  return {
    report: async () => {
      ctx.out.json(await report(sourcesOf(ctx)));
      return 0;
    },
    forbidden: async () => {
      ctx.out.json(await forbidden(ctx));
      return 0;
    },
    seal: async () => {
      ctx.out.json(await seal());
      return 0;
    },
  };
}
