import { Router } from 'express';
import { ok, parse, type PartContext } from '@agentage/extension';
import { EchoQuerySchema } from '../lib/echo.schema.js';
import { addEntry, countEntries, EntryBodySchema, listEntries } from '../lib/lite.js';
import { recentTicks, TicksQuerySchema } from '../lib/ticks.js';
import { emit } from './emit.js';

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
  router.post('/lite/entries', async (req, res) => {
    const { label } = parse(EntryBodySchema, req.body ?? {}, 'Invalid body');
    res.status(201).json(ok({ id: await addEntry(ctx, label) }));
  });
  router.get('/lite/entries', async (_req, res) => res.json(ok(await listEntries(ctx))));
  router.get('/lite/whoami', async (_req, res) =>
    res.json(ok({ entries: await countEntries(ctx) }))
  );
  return router;
};
