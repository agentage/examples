import { type Request, type Response, Router } from 'express';
import { fail, ok, parse, type PartContext } from '@agentage/extension';
import { addAsk, askOf, AskBodySchema, AskIdSchema } from '../lib/actor.js';
import { EchoQuerySchema } from '../lib/echo.schema.js';
import { addEntry, countEntries, dbFailure, EntryBodySchema, listEntries } from '../lib/lite.js';
import {
  addNote,
  deleteNote,
  listNotes,
  NoteBodySchema,
  NoteIdSchema,
  pgFailure,
} from '../lib/pg.js';
import { recentTicks, TicksQuerySchema } from '../lib/ticks.js';
import { emit } from './emit.js';

// A route of the lite database: a failure of `ctx.db()` answers with its status; any other error goes to the kit.
const lite =
  (route: (req: Request, res: Response) => Promise<void>) => (req: Request, res: Response) =>
    route(req, res).catch((err: unknown) => {
      throw dbFailure(err) ?? err;
    });

// The same for the pg database; a host that does not list it answers 503.
const pg =
  (route: (req: Request, res: Response) => Promise<void>) => (req: Request, res: Response) =>
    route(req, res).catch((err: unknown) => {
      throw pgFailure(err) ?? err;
    });

// The kit mounts this router at /api/probe/.
export const create = (ctx: PartContext): Router => {
  const router = Router();
  router.get('/echo', (req, res) => {
    const { msg } = parse(EchoQuerySchema, req.query, 'Invalid query');
    const prefix = ctx.settings['echo.prefix'];
    res.json(ok({ msg: prefix ? `${prefix} ${msg}` : msg, caller: ctx.auth.caller(req)?.sub }));
  });
  router.get('/ticks', async (req, res) => {
    const query = parse(TicksQuerySchema, req.query, 'Invalid query');
    const { ticks, total, nextCursor } = await recentTicks(ctx.store, query);
    const pagination = { limit: query.limit, total, ...(nextCursor ? { nextCursor } : {}) };
    res.json(ok(ticks, { pagination }));
  });
  router.post('/emit', emit(ctx));
  router.post(
    '/lite/entries',
    lite(async (req, res) => {
      const { label } = parse(EntryBodySchema, req.body ?? {}, 'Invalid body');
      res.status(201).json(ok({ id: await addEntry(ctx, label) }));
    })
  );
  router.get(
    '/lite/entries',
    lite(async (_req, res) => {
      res.json(ok(await listEntries(ctx)));
    })
  );
  router.get(
    '/lite/whoami',
    lite(async (_req, res) => {
      res.json(ok({ entries: await countEntries(ctx) }));
    })
  );
  router.post(
    '/pg/notes',
    pg(async (req, res) => {
      const { body } = parse(NoteBodySchema, req.body ?? {}, 'Invalid body');
      res.status(201).json(ok({ id: await addNote(ctx, body) }));
    })
  );
  router.get(
    '/pg/notes',
    pg(async (_req, res) => {
      res.json(ok(await listNotes(ctx)));
    })
  );
  router.delete(
    '/pg/notes/:id',
    pg(async (req, res) => {
      const { id } = parse(NoteIdSchema, req.params, 'Invalid id');
      if (!(await deleteNote(ctx, id))) throw fail('NOT_FOUND', 'no such note');
      res.json(ok({ id }));
    })
  );
  // The actor proof (docs/parts.md "actor"): the worker answers an ask in runAs for the caller.
  const subOf = (req: Request): string => {
    const sub = ctx.auth.caller(req)?.sub;
    if (!sub) throw fail('UNAUTHORIZED', 'an ask needs a signed-in user');
    return sub;
  };
  router.post('/actor/asks', async (req, res) => {
    const ask = parse(AskBodySchema, req.body ?? {}, 'Invalid body');
    res.status(201).json(ok({ id: await addAsk(ctx.store, subOf(req), ask) }));
  });
  router.get('/actor/asks/:id', async (req, res) => {
    const { id } = parse(AskIdSchema, req.params, 'Invalid id');
    const row = await askOf(ctx.store, subOf(req), id);
    if (!row) throw fail('NOT_FOUND', 'no such ask');
    res.json(ok({ id, state: row['state'], result: row['result'] ?? null }));
  });
  return router;
};
