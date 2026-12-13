import { type PartContext, SharedError, type Store } from '@agentage/extension';
import { z } from 'zod';
import { listNotes } from './pg.js';

const RUN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

// The actor proof: a signed-in user asks, the worker answers in `ctx.runAs` for that user (grant, write, read).
export const AskBodySchema = z.strictObject({
  op: z.enum(['grant', 'write', 'read']),
  run: z.string().regex(RUN),
});
export const AskIdSchema = z.strictObject({
  id: z.coerce.number().int().positive().max(2147483647),
});
export type AskBody = z.infer<typeof AskBodySchema>;

export interface Ask extends AskBody {
  id: number;
  sub: string;
}
// What the worker saw: counts, the run ids of the notes it wrote itself, the code of a refusal; no other note body.
export type Outcome =
  | {
      ok: true;
      granted?: boolean;
      scopes?: string[];
      written?: number;
      count?: number;
      runs?: string[];
    }
  | { ok: false; code: string };

const BATCH = 20;
// An ask is a probe row, not user data: it goes after an hour, answered or not.
const KEEP = '1 hour';
// The body of a note the worker writes: this mark and the run id.
export const MARK = 'actor ';

export const addAsk = async (store: Store, sub: string, ask: AskBody): Promise<number> => {
  const sql = 'insert into actor_asks (sub, op, run) values ($1, $2, $3) returning id';
  const { rows } = await store.query(sql, [sub, ask.op, ask.run]);
  return Number(rows[0]?.['id']);
};

export const askOf = async (store: Store, sub: string, id: number) => {
  const sql = 'select id, op, run, state, result from actor_asks where id = $1 and sub = $2';
  return (await store.query(sql, [id, sub])).rows[0];
};

export const openAsks = async (store: Store): Promise<Ask[]> => {
  await store.query(`delete from actor_asks where asked_at < now() - interval '${KEEP}'`);
  const sql = `select id, sub, op, run from actor_asks where state = 'open' order by id limit ${BATCH}`;
  const { rows } = await store.query(sql);
  return rows.map((r) => ({ ...(r as unknown as Ask), id: Number(r['id']) }));
};

export const closeAsk = (store: Store, id: number, outcome: Outcome) =>
  store.query(`update actor_asks set state = 'done', result = $2 where id = $1`, [
    id,
    JSON.stringify(outcome),
  ]);

// A kit error keeps its code; any other is INTERNAL in the result and logged whole.
const refusal = (ctx: PartContext, err: unknown): Outcome => {
  if (err instanceof SharedError) return { ok: false, code: err.code };
  ctx.log.error(err instanceof Error ? err : new Error(String(err)));
  return { ok: false, code: 'INTERNAL' };
};

// One ask: the grant check, or one write or read of the user's `pg` database inside runAs.
export const answer = async (ctx: PartContext, ask: Ask): Promise<Outcome> => {
  try {
    if (ask.op === 'grant') return { ok: true, ...(await ctx.grantFor(ask.sub)) };
    return await ctx.runAs(ask.sub, { run: ask.run }, async () => {
      // run(), not get(): a write call takes the write token (a get with RETURNING would ask for read).
      const sql = 'INSERT INTO notes (body) VALUES ($1)';
      if (ask.op === 'write')
        return {
          ok: true,
          written: (await ctx.db('pg').run(sql, [`${MARK}${ask.run}`])).changes,
        } as const;
      const notes = await listNotes(ctx);
      // Only a value of the run id rule: a note a user wrote with the mark never lands in the store.
      const runs = notes.flatMap((n) => {
        const run = n.body.startsWith(MARK) ? n.body.slice(MARK.length) : '';
        return RUN.test(run) ? [run] : [];
      });
      return { ok: true, count: notes.length, runs } as const;
    });
  } catch (err) {
    return refusal(ctx, err);
  }
};

// Answers the open asks of the actor proof, each in runAs for the user who asked (system.parts: worker).
export const answerAsks = async (ctx: PartContext): Promise<number> => {
  const asks = await openAsks(ctx.store);
  for (const ask of asks) {
    const outcome = await answer(ctx, ask);
    await closeAsk(ctx.store, ask.id, outcome);
    ctx.log.info(`actor ask ${ask.id} ${ask.op} ${outcome.ok ? 'ok' : outcome.code}`);
  }
  return asks.length;
};
