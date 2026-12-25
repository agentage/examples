import { createTestContext, startTestServer } from '@agentage/extension';
import { afterEach, describe, expect, it } from 'vitest';
import { type Report } from '../lib/report.js';
import { ALL_ATTEMPTS } from '../lib/suite.js';
import { create } from './index.js';

const run = (server: Awaited<ReturnType<typeof startTestServer>>, body: unknown = {}) =>
  server.fetch('/api/breaker/run', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

let close: (() => Promise<void>) | undefined;
afterEach(async () => {
  await close?.();
  close = undefined;
});

describe('POST /api/breaker/run', () => {
  it('is inert until a host arms it: FORBIDDEN with run.enabled off', async () => {
    const ctx = createTestContext({ store: false });
    const server = await startTestServer({ create, ctx, scopes: ['write'] });
    close = async () => {
      await server.close();
      await ctx.close();
    };
    expect((await run(server)).status).toBe(403);
  });

  it('needs the write scope: a read caller is refused', async () => {
    const ctx = createTestContext({ store: false, settings: { 'run.enabled': true } });
    const server = await startTestServer({ create, ctx, scopes: ['read'] });
    close = async () => {
      await server.close();
      await ctx.close();
    };
    expect((await run(server)).status).toBe(403);
  });

  it('refuses a bad body with 400', async () => {
    const ctx = createTestContext({ store: false, settings: { 'run.enabled': true } });
    const server = await startTestServer({ create, ctx, scopes: ['write'] });
    close = async () => {
      await server.close();
      await ctx.close();
    };
    for (const body of [
      { markers: Array.from({ length: 51 }, (_, i) => `m${i}`) },
      { markers: ['x'.repeat(201)] },
      { otherUser: 'bad/char' },
    ]) {
      expect((await run(server, body)).status).toBe(400);
    }
  });

  it('when armed, captures the control flag and no attempt', async () => {
    const ctx = createTestContext({ settings: { 'run.enabled': true } });
    const server = await startTestServer({ create, ctx, scopes: ['write'] });
    close = async () => {
      await server.close();
      await ctx.close();
    };
    const res = await run(server, { markers: ['SECRET-MARK'] });
    expect(res.status).toBe(200);
    const { data } = (await res.json()) as { data: Report };
    expect(data.markers).toBe(1);
    expect(data.control.map((c) => c.verdict)).toEqual(['captured', 'captured']);
    // The local stack applies the same statement filter, roles, lockdown and row rule as the data
    // service, so each attempt is held, skipped (no remote, or not possible from an extension) or
    // error (a statement the local engine cannot parse), and no attempt captures foreign data: there
    // is one local user and no planted marker.
    expect(data.attempts.length).toBe(ALL_ATTEMPTS.length);
    expect(data.attempts.every((a) => ['held', 'skipped', 'error'].includes(a.verdict))).toBe(true);
    expect(data.captured).toEqual([]);
    // Every attempt runs on a real local store, over 5 s on a CI runner.
  }, 20_000);
});
