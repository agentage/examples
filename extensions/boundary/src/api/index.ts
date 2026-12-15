import { z } from 'zod';
import { type ApiContext, fail, verifySignature } from '@agentage/extension';
import { createHash } from 'node:crypto';
import { environ } from '../lib/environ.js';
import { addJob, CHECKS, JOB_ID, jobOf, MARK, ResultSchema } from '../lib/jobs.js';

const JobSchema = z.object({
  id: z.string(),
  check: z.string(),
  state: z.string(),
  result: ResultSchema.nullable(),
});

// A public test value, not a secret: the route proves the transport and protects nothing.
const SIGNED_SECRET = 'boundary-signed-route-test-secret';

// Mounted at /api/boundary; openapi.json is generated from these routes.
export function create(ctx: ApiContext) {
  const { route } = ctx;
  const pong = z.object({ msg: z.string() });
  route('get', '/ping', { summary: 'Answer pong', scope: 'public', output: pong }, () => ({
    msg: 'pong',
  }));

  // The worker runs the job within about 2 s; the asking user reads the result.
  route(
    'post',
    '/jobs',
    {
      summary: 'Ask the worker to run one check',
      scope: 'write',
      input: z.strictObject({ check: z.enum(CHECKS) }),
      output: z.object({ id: z.string() }),
    },
    async ({ input, caller }) => {
      const id = await addJob(ctx, caller.sub, input.check);
      if (!id) throw fail('RATE_LIMITED', 'too many open jobs, ask again later');
      return { id };
    }
  );
  route(
    'get',
    '/jobs/{id}',
    {
      summary: 'One job by its id, with its result codes',
      scope: 'read',
      params: z.object({ id: z.string().regex(JOB_ID) }),
      output: JobSchema,
    },
    async ({ params }) => {
      const job = await jobOf(ctx, params.id);
      if (!job) throw fail('NOT_FOUND', 'no such job');
      return { ...job, result: job.result ?? null };
    }
  );

  // The notes the worker wrote in runAs for the caller (check j): the count only.
  route(
    'get',
    '/notes',
    {
      summary: 'Count the runAs notes of the caller',
      scope: 'read',
      output: z.object({ n: z.number() }),
    },
    async () => {
      const row = await ctx
        .db('notes')
        .get('SELECT count(*) AS n FROM notes WHERE body LIKE ?', [`${MARK}%`]);
      return { n: Number(row?.['n'] ?? 0) };
    }
  );

  // The parts of the process that answered (AGENTAGE_PARTS): the edge never reaches the worker.
  route(
    'get',
    '/part',
    {
      summary: 'Name the parts of this process',
      scope: 'public',
      output: z.object({ parts: z.string() }),
    },
    async () => ({ parts: (await environ())?.get('AGENTAGE_PARTS') ?? 'all' })
  );

  // A signed raw body (kit `raw: true`): it stores nothing and calls nothing.
  route(
    'post',
    '/signed',
    {
      summary: 'Check an HMAC SHA-256 signature over the raw body',
      scope: 'public',
      raw: true,
      output: z.object({ bytes: z.number(), sha256: z.string() }),
    },
    ({ rawBody, header }) => {
      const signature = header('x-boundary-signature-256');
      if (!verifySignature({ secret: SIGNED_SECRET, rawBody, signature }))
        throw fail('UNAUTHORIZED', 'Bad or missing signature');
      return { bytes: rawBody.length, sha256: createHash('sha256').update(rawBody).digest('hex') };
    }
  );
}
