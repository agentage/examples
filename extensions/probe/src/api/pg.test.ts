import { createTestContext, SharedError, startTestServer } from '@agentage/extension';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { create } from './index.js';

// The test context applies the migrations of `pg` on PGlite with the owner rule of the cloud; one context is one user.
const a = createTestContext();
const b = createTestContext();
let sa: Awaited<ReturnType<typeof startTestServer>>;
let sb: typeof sa;

// PGlite boots on the first call of each user: here, not inside a test's 5 s (slower on kit 0.30 in CI).
beforeAll(async () => {
  [sa, sb] = [await startTestServer({ create, ctx: a }), await startTestServer({ create, ctx: b })];
  await Promise.all([a.db('pg').all('SELECT 1'), b.db('pg').all('SELECT 1')]);
}, 30_000);
afterAll(async () => {
  await Promise.all([sa.close(), sb.close(), a.close(), b.close()]);
});

const post = (server: typeof sa, body: unknown) =>
  server.fetch('/api/probe/pg/notes', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
const list = async (server: typeof sa) =>
  (
    (await (await server.fetch('/api/probe/pg/notes')).json()) as {
      data: { id: number; body: string }[];
    }
  ).data;

describe('the pg database routes', () => {
  it('starts empty', async () => {
    expect(await list(sb)).toEqual([]);
  });

  it('writes a row for one user; the other user sees none of it', async () => {
    const res = await post(sa, { body: 'from a' });
    expect(res.status).toBe(201);
    const { data } = (await res.json()) as { data: { id: number } };
    expect(await list(sa)).toEqual([expect.objectContaining({ id: data.id, body: 'from a' })]);
    expect(await list(sb)).toEqual([]);
  });

  it('deletes an own row, and answers 404 for a row of another user or none', async () => {
    const { data } = (await (await post(sa, { body: 'to delete' })).json()) as {
      data: { id: number };
    };
    expect((await sb.fetch(`/api/probe/pg/notes/${data.id}`, { method: 'DELETE' })).status).toBe(
      404
    );
    expect((await sa.fetch(`/api/probe/pg/notes/${data.id}`, { method: 'DELETE' })).status).toBe(
      200
    );
    expect((await sa.fetch(`/api/probe/pg/notes/${data.id}`, { method: 'DELETE' })).status).toBe(
      404
    );
    expect((await list(sa)).map((n) => n.id)).not.toContain(data.id);
  });

  it('refuses a body with a user, an empty body or no body, and a bad id', async () => {
    for (const body of [{ body: 'x', owner: 'usr_b' }, { body: '' }, {}]) {
      expect((await post(sa, body)).status).toBe(400);
    }
    expect((await sa.fetch('/api/probe/pg/notes/abc', { method: 'DELETE' })).status).toBe(400);
    expect((await sa.fetch('/api/probe/pg/notes/3000000000', { method: 'DELETE' })).status).toBe(
      400
    );
    expect((await sa.fetch('/api/probe/pg/notes/0', { method: 'DELETE' })).status).toBe(400);
  });

  it('answers 503 when the host does not list the database, and the other part stays up', async () => {
    const own = createTestContext();
    const server = await startTestServer({
      create,
      ctx: {
        ...own,
        db: () => {
          throw new SharedError('UNDECLARED', 'database pg: probe declares no such database');
        },
      },
    });
    try {
      const res = await server.fetch('/api/probe/pg/notes');
      expect(res.status).toBe(503);
      expect(res.headers.get('retry-after')).toBe('30');
      expect(await res.json()).toMatchObject({
        success: false,
        error: { code: 'UNAVAILABLE', message: 'database pg: probe declares no such database' },
      });
      expect((await post(server, { body: 'x' })).status).toBe(503);
      expect((await server.fetch('/api/probe/echo?msg=hi')).status).toBe(200);
    } finally {
      await server.close();
      await own.close();
    }
  });

  it('answers 503 for an UNDECLARED refusal from another copy of the kit', async () => {
    const own = createTestContext();
    const other = Object.assign(new Error('no such database'), {
      name: 'SharedError',
      code: 'UNDECLARED',
    });
    const server = await startTestServer({
      create,
      ctx: {
        ...own,
        db: () => {
          throw other;
        },
      },
    });
    try {
      expect((await server.fetch('/api/probe/pg/notes')).status).toBe(503);
    } finally {
      await server.close();
      await own.close();
    }
  });
});
