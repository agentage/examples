import { type Shared } from '@agentage/extension';
import { z } from 'zod';

export const NoteSchema = z.object({ id: z.number(), body: z.string(), created_at: z.string() });

export const RecentSchema = z.object({
  nick: z.string(),
  greeting: z.string(),
  pageSize: z.number(),
  hasToken: z.boolean(),
  notes: z.array(NoteSchema),
});

export type Note = z.infer<typeof NoteSchema>;
export type Recent = z.infer<typeof RecentSchema>;

// By code, not instanceof: a cli and the folder it runs can hold two copies of the kit.
const codeOf = (err: unknown): unknown =>
  err instanceof Error ? (err as { code?: unknown }).code : undefined;

// The kit reads an empty value as unset (NO_VALUE), so an empty default needs this too.
export const orEmpty = (read: () => string): string => {
  try {
    return read();
  } catch (err) {
    if (codeOf(err) === 'NO_VALUE') return '';
    throw err;
  }
};

export const recent = async (ctx: Shared): Promise<Recent> => {
  const { greeting, pageSize } = ctx.settings;
  const notes = await ctx
    .db('notes')
    .all<Note>('SELECT id, body, created_at FROM notes ORDER BY id DESC LIMIT ?', [pageSize]);
  return {
    nick: orEmpty(() => ctx.setting('shared.userNickName')),
    greeting,
    pageSize,
    hasToken: Boolean(orEmpty(() => ctx.secrets.apiToken)),
    notes,
  };
};

export const addNote = async (ctx: Shared, body: string): Promise<number> => {
  const sql = 'INSERT INTO notes (body, created_at) VALUES (?, ?)';
  const { lastInsertRowid } = await ctx.db('notes').run(sql, [body, new Date().toISOString()]);
  return lastInsertRowid;
};
