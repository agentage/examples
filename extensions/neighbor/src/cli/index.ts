import { type CliContext } from '@agentage/extension';
import { addNote, recent } from '../lib/notes.js';

// `agentage neighbor add <text>` and `agentage neighbor recent --json`.
export function create(ctx: CliContext) {
  return {
    add: async () => {
      const id = await addNote(ctx, String(ctx.args.text));
      ctx.out.log(`note ${id} added`);
      return 0;
    },
    recent: async () => {
      ctx.out.json(await recent(ctx));
      return 0;
    },
  };
}
