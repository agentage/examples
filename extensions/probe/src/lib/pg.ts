import { type Shared, SharedError, fail, type Failure } from '@agentage/extension';
import { z } from 'zod';
import { dbFailure } from './lite.js';

const MAX_ROWS = 100;

export const NoteBodySchema = z.strictObject({ body: z.string().min(1).max(500) });
export const NoteIdSchema = z.strictObject({
  id: z.coerce.number().int().positive().max(2147483647),
});

export interface Note {
  id: number;
  body: string;
  created_at: string;
}

// A host whose data service does not list `pg` answers UNDECLARED: the route is not ready there, so 503, not 500.
export const pgFailure = (err: unknown): Failure | undefined =>
  err instanceof SharedError && err.code === 'UNDECLARED'
    ? fail('UNAVAILABLE', err.message)
    : dbFailure(err);

// `pg` is a per-user database: the data service shows the caller its own rows, so no query names a user.
export const addNote = async (ctx: Shared, body: string): Promise<number> => {
  const sql = 'INSERT INTO notes (body) VALUES ($1) RETURNING id';
  const row = await ctx.db('pg').get<{ id: number }>(sql, [body]);
  if (!row) throw fail('INTERNAL', 'the insert returned no row');
  return row.id;
};

export const listNotes = (ctx: Shared): Promise<Note[]> =>
  ctx
    .db('pg')
    .all<Note>(
      'SELECT id, body, created_at::text AS created_at FROM notes ORDER BY id DESC LIMIT $1',
      [MAX_ROWS]
    );

export const deleteNote = async (ctx: Shared, id: number): Promise<boolean> =>
  (await ctx.db('pg').run('DELETE FROM notes WHERE id = $1', [id])).changes > 0;
