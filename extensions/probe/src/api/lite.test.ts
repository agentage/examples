import { createTestContext, SharedError, startTestServer } from '@agentage/extension';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { create } from './index.js';

// The host opens one file for each user; here two contexts with two data folders stand for two users.
const open = () => {
  const ctx = createTestContext();
  return { ctx, server: startTestServer({ create, ctx }) };
};
const a = open();
const b = open();
let sa: Awaited<typeof a.server>;
let sb: Awaited<typeof b.server>;

beforeAll(async () => {
  [sa, sb] = [await a.server, await b.server];
});
afterAll(async () => {
  await Promise.all([sa.close(), sb.close(), a.ctx.close(), b.ctx.close()]);
});

const post = (server: typeof sa, body: unknown) =>
  server.fetch('/api/probe/lite/entries', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

describe('the lite database routes', () => {
  it('starts empty: the count is 0 and the list is []', async () => {
    expect(await (await sb.fetch('/api/probe/lite/whoami')).json()).toEqual({
      success: true,
      data: { entries: 0 },
    });
    expect(await (await sb.fetch('/api/probe/lite/entries')).json()).toEqual({
      success: true,
      data: [],
    });
  });

  it('writes a row for one user; the other user sees none of it', async () => {
    const res = await post(sa, { label: 'from a' });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ success: true, data: { id: 1 } });
    const own = (await (await sa.fetch('/api/probe/lite/entries')).json()) as {
      data: { id: number; label: string }[];
    };
    expect(own.data).toEqual([expect.objectContaining({ id: 1, label: 'from a' })]);
    const count = await sa.fetch('/api/probe/lite/whoami');
    expect(await count.json()).toEqual({ success: true, data: { entries: 1 } });
    const other = await sb.fetch('/api/probe/lite/whoami');
    expect(await other.json()).toEqual({ success: true, data: { entries: 0 } });
  });

  it('lists at most 100 rows, the newest first', async () => {
    const before = (
      (await (await sa.fetch('/api/probe/lite/whoami')).json()) as { data: { entries: number } }
    ).data.entries;
    for (let i = 1; i <= 101; i += 1) await post(sa, { label: `row ${i}` });
    const { data } = (await (await sa.fetch('/api/probe/lite/entries')).json()) as {
      data: { id: number }[];
    };
    const last = before + 101;
    expect(data).toHaveLength(100);
    expect(data[0]?.id).toBe(last);
    expect(data.at(-1)?.id).toBe(last - 99);
  }, 15_000);

  it('refuses a body with a user, an empty label or no label', async () => {
    for (const body of [{ label: 'x', user: 'usr_b' }, { label: '' }, {}]) {
      expect((await post(sa, body)).status).toBe(400);
    }
  });

  it('answers a failure of ctx.db() with its kind: 503 when the service cannot answer, 500 with the cause otherwise', async () => {
    // A context whose database call fails as the kit reports it; the server copies the context it receives.
    const own = createTestContext();
    let failure: SharedError = new SharedError('UNAVAILABLE', 'the data service is not reachable');
    const server = await startTestServer({
      create,
      ctx: {
        ...own,
        db: () => {
          throw failure;
        },
      },
    });
    try {
      const down = await server.fetch('/api/probe/lite/entries');
      expect(down.status).toBe(503);
      expect(down.headers.get('retry-after')).toBe('30');
      expect(await down.json()).toMatchObject({
        success: false,
        error: { code: 'UNAVAILABLE', message: 'the data service is not reachable' },
      });
      failure = new SharedError('BAD_SQL', 'no such table: entries');
      const fault = await server.fetch('/api/probe/lite/whoami');
      expect(fault.status).toBe(500);
      expect(await fault.json()).toMatchObject({
        success: false,
        error: { code: 'INTERNAL', message: 'no such table: entries' },
      });
    } finally {
      await server.close();
      await own.close();
    }
  });
});
