import { type McpContext } from '@agentage/extension';
import { z } from 'zod';
import { forbidden, ForbiddenSchema, report, ReportSchema, sourcesOf } from '../lib/report.js';
import { seal, SealSchema } from '../lib/seal.js';

// The kit serves these as visitor_report, visitor_forbidden and visitor_seal on POST /mcp.
export function create(ctx: McpContext) {
  ctx.tool(
    'report',
    {
      description: 'What neighbor shares, one journal write and the writes it refuses',
      scope: 'write',
      input: z.object({}),
      output: ReportSchema,
    },
    () => report(sourcesOf(ctx))
  );
  ctx.tool(
    'forbidden',
    {
      description: 'Three reads outside the manifest and the codes they are refused with',
      scope: 'read',
      input: z.object({}),
      output: ForbiddenSchema,
    },
    () => forbidden(ctx)
  );
  ctx.tool(
    'seal',
    {
      description: 'Whether this sealed part can load node:sqlite: ok or the refusal code',
      scope: 'read',
      input: z.object({}),
      output: SealSchema,
    },
    () => seal()
  );
}
