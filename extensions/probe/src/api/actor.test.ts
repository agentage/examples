import { createTestContext, SharedError, startTestServer, type Caller } from '@agentage/extension';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { answerAsks } from '../lib/actor.js';
import { create } from './index.js';

// One store, two users: the api queues an ask of its caller, the worker answers it in runAs for that caller.
const ctx = createTestContext({ store: true });
const A: Caller = { sub: 'usr_a', scopes: ['probe:write'] };
const B: Caller = { sub: 'usr_b', scopes: ['probe:write'] };
type Server = Awaited<ReturnType<typeof startTestServer>>;
let sa: Server;
let sb: Server;

beforeAll(async () => {
  await ctx.store.query('select 1');
  await ctx.db('pg').all('SELECT 1');
  [sa, sb] = [
    await startTestServer({ create, ctx, caller: A }),
    await startTestServer({ create, ctx, caller: B }),
  ];
}, 30_000);
afterAll(async () => {
  await Promise.all([sa.close(), sb.close()]);
  await ctx.close();
});

const ask = async (server: Server, body: unknown) =>
  server.fetch('/api/probe/actor/asks', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
const result = async (server: Server, id: number) =>
  ((await (await server.fetch(`/api/probe/actor/asks/${id}`)).json()) as { data: unknown }).data;
const asked = async (server: Server, body: unknown) =>
  ((await (await ask(server, body)).json()) as { data: { id: number } }).data.id;

describe('the actor asks', () => {
  it('queues an ask of the caller; the worker answers it once, in runAs for that caller', async () => {
    const id = await asked(sa, { op: 'write', run: 'r1' });
    expect(await result(sa, id)).toEqual({ id, state: 'open', result: null });
    expect(await answerAsks(ctx)).toBe(1);
    expect(await result(sa, id)).toEqual({ id, state: 'done', result: { ok: true, written: 1 } });
    expect(await answerAsks(ctx)).toBe(0);
  });

  it('a read lists the run ids of the worker notes and counts the rows', async () => {
    const id = await asked(sa, { op: 'read', run: 'r2' });
    await answerAsks(ctx);
    expect(await result(sa, id)).toMatchObject({ result: { ok: true, count: 1, runs: ['r1'] } });
  });

  it('keeps a refusal as its code, never as a message', async () => {
    const runAs = ctx.runAs;
    Object.assign(ctx, {
      runAs: () => Promise.reject(new SharedError('CONSENT_NEEDED', 'actor token: no grant')),
    });
    const id = await asked(sa, { op: 'write', run: 'r3' });
    await answerAsks(ctx);
    Object.assign(ctx, { runAs });
    expect(await result(sa, id)).toMatchObject({ result: { ok: false, code: 'CONSENT_NEEDED' } });
  });

  it('keeps the code of a refusal from another copy of the kit', async () => {
    const runAs = ctx.runAs;
    const other = Object.assign(new Error('no grant'), {
      name: 'SharedError',
      code: 'CONSENT_NEEDED',
    });
    Object.assign(ctx, { runAs: () => Promise.reject(other) });
    let id: number;
    try {
      id = await asked(sa, { op: 'write', run: 'r6' });
      await answerAsks(ctx);
    } finally {
      Object.assign(ctx, { runAs });
    }
    expect(await result(sa, id)).toMatchObject({ result: { ok: false, code: 'CONSENT_NEEDED' } });
  });

  it('shows an ask only to its user, and refuses a bad body', async () => {
    const id = await asked(sa, { op: 'grant', run: 'r4' });
    expect((await sb.fetch(`/api/probe/actor/asks/${id}`)).status).toBe(404);
    expect((await ask(sa, { op: 'drop', run: 'r5' })).status).toBe(400);
    expect((await ask(sa, { op: 'read', run: '-bad' })).status).toBe(400);
  });

  // The kit refuses runAs and grantFor in any other part (FORBIDDEN) and a verb outside these scopes.
  it('grants the worker part only, with the read and write scopes of probe', async () => {
    const { agentage } = (await import('../../package.json', { with: { type: 'json' } })).default;
    expect(agentage.system).toEqual({ scopes: ['probe:read', 'probe:write'], parts: ['worker'] });
  });
});
