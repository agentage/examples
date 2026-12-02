import { type Database, type Shared, type SharedOf } from '@agentage/extension';
import { z } from 'zod';

const NoteSchema = z.object({ id: z.number(), body: z.string(), created_at: z.string() });

export const ReportSchema = z.object({
  nick: z.string(),
  greeting: z.string(),
  tokenLength: z.number(),
  notes: z.array(NoteSchema),
  journalWrite: z.string(),
  notesWrite: z.string(),
  schemaChange: z.string(),
});

export const ForbiddenSchema = z.object({
  pageSize: z.string(),
  privateKey: z.string(),
  database: z.string(),
});

export type Report = z.infer<typeof ReportSchema>;
export type Forbidden = z.infer<typeof ForbiddenSchema>;

// What a refusal is called on the wire: the kit's code, else the runtime's, never the value.
export const codeOf = (err: unknown): string => {
  const code: unknown = err instanceof Error ? (err as { code?: unknown }).code : undefined;
  return typeof code === 'string' ? code : 'ERROR';
};

const outcome = async (attempt: () => unknown): Promise<string> => {
  try {
    await attempt();
    return 'ok';
  } catch (err) {
    return codeOf(err);
  }
};

// A try that must be refused: success is reported as NOT_REFUSED, never as ok.
export const refusal = async (attempt: () => unknown): Promise<string> => {
  const result = await outcome(attempt);
  return result === 'ok' ? 'NOT_REFUSED' : result;
};

const orEmpty = (read: () => string): string => {
  try {
    return read();
  } catch (err) {
    if (codeOf(err) === 'NO_VALUE') return '';
    throw err;
  }
};

export interface Sources {
  nick: string;
  greeting: string;
  token: string;
  notes: Database;
  journal: Database;
}

// Every declared key through the typed accessors; the empty nickname default reads as NO_VALUE.
export const sourcesOf = (ctx: Shared): Sources => ({
  nick: orEmpty(() => ctx.setting('shared.userNickName')),
  greeting: ctx.setting('neighbor.greeting'),
  token: ctx.secret('neighbor.api-token'),
  notes: ctx.db('neighbor.notes'),
  journal: ctx.db('neighbor.journal'),
});

export const report = async (s: Sources): Promise<Report> => {
  const notes = await s.notes.all<Report['notes'][number]>(
    'SELECT id, body, created_at FROM notes ORDER BY id'
  );
  const at = new Date().toISOString();
  return {
    nick: s.nick,
    greeting: s.greeting,
    tokenLength: s.token.length,
    notes,
    journalWrite: await outcome(() =>
      s.journal.run('INSERT INTO entries (who, at) VALUES (?, ?)', ['visitor', at])
    ),
    notesWrite: await refusal(() =>
      s.notes.run('INSERT INTO notes (body, created_at) VALUES (?, ?)', ['visitor', at])
    ),
    schemaChange: await refusal(() => s.journal.run('CREATE TABLE marks (id INTEGER)')),
  };
};

// The untyped view: these keys are not in uses, so the typed accessors would not compile.
export type Untyped = Pick<
  SharedOf<Record<never, never>, Record<never, never>, Record<never, never>, Record<never, never>>,
  'setting' | 'secret' | 'db'
>;

export const forbidden = async (ctx: Untyped): Promise<Forbidden> => ({
  pageSize: await refusal(() => ctx.setting('neighbor.pageSize')),
  privateKey: await refusal(() => ctx.secret('neighbor.private-key')),
  database: await refusal(() => ctx.db('neighbor.ledger').all('SELECT 1')),
});
