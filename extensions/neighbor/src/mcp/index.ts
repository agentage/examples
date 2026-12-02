import { type McpContext } from '@agentage/extension';
import { z } from 'zod';
import { addNote, recent, RecentSchema } from '../lib/notes.js';

// The kit serves these as neighbor_recent and neighbor_add on POST /mcp.
export function create(ctx: McpContext) {
  ctx.tool(
    'recent',
    {
      description: 'The nickname, the settings, whether the token is set and the recent notes',
      scope: 'read',
      input: z.object({}),
      output: RecentSchema,
    },
    () => recent(ctx)
  );
  ctx.tool(
    'add',
    {
      description: 'Add a note',
      scope: 'write',
      input: z.object({ text: z.string().min(1).max(500) }),
      output: z.object({ id: z.number() }),
    },
    async ({ text }) => ({ id: await addNote(ctx, text) })
  );
}
