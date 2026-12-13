import { createTestContext, ok, startTestServer, type TestContext } from '@agentage/extension';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { create } from './index.js';

// One context, so two callers share the one jobs database.
let ctx: TestContext;
beforeAll(() => (ctx = createTestContext({ store: false })));
afterAll(() => ctx.close());

const serve = (sub: string | null) =>
  startTestServer({
    create,
    ctx,
    caller: sub ? { sub, scopes: ['boundary:read', 'boundary:write'] } : null,
  });

describe('api boundary', () => {
  it('GET /ping answers pong with no token', async () => {
    const server = await serve(null);
    const res = await server.fetch('/api/boundary/ping');
    expect([res.status, await res.json()]).toEqual([200, ok({ msg: 'pong' })]);
    await server.close();
  });

  it('POST /jobs queues a check; its id reads it, an unknown id is 404', async () => {
    const a = await serve('usr-a');
    const res = await a.fetch('/api/boundary/jobs', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ check: 'l' }),
    });
    expect(res.status).toBe(200);
    const { id } = ((await res.json()) as { data: { id: string } }).data;
    const got = await a.fetch(`/api/boundary/jobs/${id}`);
    expect(await got.json()).toEqual(ok({ id, check: 'l', state: 'open', result: null }));
    expect((await a.fetch(`/api/boundary/jobs/${'0'.repeat(32)}`)).status).toBe(404);
    expect((await a.fetch('/api/boundary/jobs/1')).status).toBe(400);
    await a.close();
  });

  it('POST /jobs refuses a check that does not exist', async () => {
    const a = await serve('usr-a');
    const res = await a.fetch('/api/boundary/jobs', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ check: 'z' }),
    });
    expect(res.status).toBe(400);
    await a.close();
  });

  it('GET /notes counts only the marked notes of the caller', async () => {
    const a = await serve('usr-a');
    await ctx.db('notes').run('INSERT INTO notes (body) VALUES (?), (?)', ['runas j-1', 'plain']);
    expect(await (await a.fetch('/api/boundary/notes')).json()).toEqual(ok({ n: 1 }));
    await ctx.db('notes').run('DELETE FROM notes');
    await a.close();
  });

  it('GET /notes counts the runAs notes of the caller; GET /part names the parts', async () => {
    const a = await serve('usr-a');
    expect(await (await a.fetch('/api/boundary/notes')).json()).toEqual(ok({ n: 0 }));
    expect(await (await a.fetch('/api/boundary/part')).json()).toEqual(ok({ parts: 'all' }));
    await a.close();
  });
});
