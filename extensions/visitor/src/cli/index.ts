import { type CliContext } from '@agentage/extension';
import { forbidden, report, sourcesOf } from '../lib/report.js';

// `agentage visitor report --json` and `agentage visitor forbidden --json`.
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
  };
}
