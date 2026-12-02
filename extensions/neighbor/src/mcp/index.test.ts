import { createTestContext, startTestMcp } from '@agentage/extension';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { create } from './index.js';

const ctx = createTestContext({
  extension: { id: 'neighbor' },
  settings: { greeting: 'hello', pageSize: 5 },
  secrets: { apiToken: 'tok-1', privateKey: 'pk-1' },
  shared: { settings: { 'shared.userNickName': 'ann' } },
});
let server: Awaited<ReturnType<typeof startTestMcp>>;
beforeAll(async () => {
  server = await startTestMcp({ create, ctx });
});
afterAll(async () => {
  await server.close();
  await ctx.close();
});

describe('neighbor mcp', () => {
  it('registers recent to read and add to write', () => {
    const recorded = createTestContext({ extension: { id: 'neighbor' } });
    create(recorded);
    expect(recorded.tools.map(({ name, spec }) => [name, spec.scope])).toEqual([
      ['recent', 'read'],
      ['add', 'write'],
    ]);
  });

  it('add then recent gives the payload; the token is a boolean, never the value', async () => {
    expect(await server.call('add', { text: 'from mcp' })).toEqual({ id: 1 });
    const payload = await server.call('recent', {});
    expect(payload).toMatchObject({ nick: 'ann', greeting: 'hello', pageSize: 5, hasToken: true });
    expect(JSON.stringify(payload)).not.toContain('tok-1');
  });
});
