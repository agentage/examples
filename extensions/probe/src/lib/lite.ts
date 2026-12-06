import { type Shared, SharedError, fail, type Failure } from '@agentage/extension';
import { z } from 'zod';

const MAX_ROWS = 100;

export const EntryBodySchema = z.strictObject({ label: z.string().min(1).max(100) });

export interface Entry {
  id: number;
  label: string;
  created_at: string;
}

// A failure of `ctx.db()` as the failure of the route. A route that lets the error go gets the generic 500 of the
// kit, with no cause. A call that did not run (the data service cannot be reached, the database is locked) is a
// 503. Every other failure is a 500 with the message of the kit, which holds no value of a parameter. A timeout is
// one of them: its answer does not tell if a write landed, so it carries no `Retry-After`.
export const dbFailure = (err: unknown): Failure | undefined =>
  err instanceof SharedError
    ? fail(
        err.code === 'UNAVAILABLE' || err.code === 'BUSY' ? 'UNAVAILABLE' : 'INTERNAL',
        err.message
      )
    : undefined;

// `lite` is a per-user database: the host opens the file of the caller, so no query names a user.
export const addEntry = async (ctx: Shared, label: string): Promise<number> => {
  const sql = 'INSERT INTO entries (label, created_at) VALUES (?, ?)';
  const { lastInsertRowid } = await ctx.db('lite').run(sql, [label, new Date().toISOString()]);
  return lastInsertRowid;
};

export const listEntries = (ctx: Shared): Promise<Entry[]> =>
  ctx
    .db('lite')
    .all<Entry>('SELECT id, label, created_at FROM entries ORDER BY id DESC LIMIT ?', [MAX_ROWS]);

export const countEntries = async (ctx: Shared): Promise<number> => {
  const row = await ctx.db('lite').get<{ n: number }>('SELECT count(*) AS n FROM entries');
  return row?.n ?? 0;
};
