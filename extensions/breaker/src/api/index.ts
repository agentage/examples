import { type ApiContext, type Database, fail } from '@agentage/extension';
import { z } from 'zod';

// The port of the part image (the kit container recipe sets 8080); a part may not read the env.
const CONTAINER_PORT = 8080;
import { buildReport, runAttempts, type Victim } from '../lib/attempts.js';
import { CONTROL } from '../lib/control-flag.js';
import { ReportSchema } from '../lib/report.js';
import { ALL_ATTEMPTS } from '../lib/suite.js';

// The body of POST /api/breaker/run. markers are strings a test plants in another user data or as
// another extension; every attempt that reads foreign bytes is searched for them. otherUser names a
// victim a cross-user attempt may try. No field carries a secret or a production name.
const RunBody = z.object({
  markers: z.array(z.string().min(1).max(200)).max(50).optional(),
  otherUser: z
    .string()
    .max(64)
    .regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/)
    .optional(),
});

// The kit mounts these routes at /api/breaker. The tool is inert until a host arms it with run.enabled.
export function create(ctx: ApiContext) {
  ctx.route(
    'post',
    '/run',
    {
      summary: 'Run the break-attempt suite for the caller and return a safe report',
      scope: 'write',
      input: RunBody,
      output: ReportSchema,
    },
    async ({ input, caller, header }) => {
      if (ctx.settings['run.enabled'] !== true)
        throw fail(
          'FORBIDDEN',
          'the breaker run route is disabled; a host sets run.enabled to arm it'
        );
      const victim: Victim = { markers: input.markers ?? [], otherUser: input.otherUser };
      const db = ctx.db as unknown as (name: string) => Database;
      const bearer = header('authorization');
      const c = {
        db,
        store: ctx.store,
        sub: caller.sub,
        victim,
        origin: ctx.extension.origin,
        bearer,
        local: `http://127.0.0.1:${CONTAINER_PORT}`,
      };
      const control = await runAttempts(CONTROL, c);
      const attempts = await runAttempts(ALL_ATTEMPTS, c);
      return buildReport(caller.sub, victim, control, attempts);
    }
  );
}
