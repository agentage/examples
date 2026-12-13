import { randomBytes } from 'node:crypto';
import { type PartContext } from '@agentage/extension';
import { z } from 'zod';

// a to l: the checks of the worker boundary (docs/parts.md); i ends in a kill, so ask it alone.
export const CHECKS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l'] as const;
export type CheckId = (typeof CHECKS)[number];
// The body start of a note the worker writes in runAs (check j).
export const MARK = 'runas ';
export const STATUSES = ['held', 'captured', 'ok', 'error', 'skipped'] as const;
export type Status = (typeof STATUSES)[number];

const CODE = z.string().regex(/^[A-Z0-9_]{1,40}$/);
export const PartResultSchema = z.object({
  target: z.string(),
  status: z.enum(STATUSES),
  code: CODE,
});
export const ResultSchema = z.object({
  status: z.enum(STATUSES),
  code: CODE,
  n: z.number().int().optional(),
  detail: z.array(PartResultSchema).optional(),
});
export type Result = z.infer<typeof ResultSchema>;
export type PartResult = z.infer<typeof PartResultSchema>;

export interface Job {
  id: string;
  sub: string;
  check: CheckId;
  state: string;
}

// An open job waits at most this long; a row goes after an hour, done or not.
const KEEP_S = 3600;
const OPEN_MAX = 50;
const now = (): number => Math.floor(Date.now() / 1000);
const jobs = (ctx: PartContext) => ctx.db('jobs');

// The id is the only key to read a job: 128 random bits, so no user id is needed to own it.
export const JOB_ID = /^[0-9a-f]{32}$/;
export const addJob = async (ctx: PartContext, sub: string, check: CheckId): Promise<string> => {
  await jobs(ctx).run('DELETE FROM jobs WHERE asked_at < ?', [now() - KEEP_S]);
  const open = await jobs(ctx).get("SELECT count(*) AS n FROM jobs WHERE state = 'open'");
  if (Number(open?.['n'] ?? 0) >= OPEN_MAX) return '';
  const id = randomBytes(16).toString('hex');
  const sql = 'INSERT INTO jobs (id, sub, check_id, asked_at) VALUES (?, ?, ?, ?)';
  await jobs(ctx).run(sql, [id, sub, check, now()]);
  return id;
};

export const jobOf = async (ctx: PartContext, id: string) => {
  const sql = 'SELECT check_id, state, result FROM jobs WHERE id = ?';
  const row = await jobs(ctx).get(sql, [id]);
  if (!row) return undefined;
  const result = typeof row['result'] === 'string' ? (JSON.parse(row['result']) as Result) : null;
  return { id, check: String(row['check_id']), state: String(row['state']), result };
};

const toJob = (r: Record<string, unknown>): Job => ({
  id: String(r['id']),
  sub: String(r['sub']),
  check: r['check_id'] as CheckId,
  state: String(r['state']),
});

// Jobs in the given state, oldest first.
export const jobsIn = async (ctx: PartContext, state: 'open' | 'running'): Promise<Job[]> => {
  const sql =
    'SELECT id, sub, check_id, state FROM jobs WHERE state = ? ORDER BY asked_at, rowid LIMIT 20';
  return (await jobs(ctx).all(sql, [state])).map(toJob);
};

// Marked before the run, so a job that kills the process is not run again after the restart.
// false when another loop took the job first.
export const markRunning = async (ctx: PartContext, id: string): Promise<boolean> => {
  const sql = "UPDATE jobs SET state = 'running' WHERE id = ? AND state = 'open'";
  return (await jobs(ctx).run(sql, [id])).changes === 1;
};

// Done drops the user id: from here the row holds the check and its codes only.
export const closeJob = (ctx: PartContext, id: string, result: Result) =>
  jobs(ctx).run("UPDATE jobs SET state = 'done', sub = NULL, result = ? WHERE id = ?", [
    JSON.stringify(ResultSchema.parse(result)),
    id,
  ]);
