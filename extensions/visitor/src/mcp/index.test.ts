import { fileURLToPath } from 'node:url';
import { createTestContext, startTestMcp } from '@agentage/extension';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { create } from './index.js';

const ctx = createTestContext({
  extension: { id: 'visitor' },
  shared: {
    settings: { 'shared.userNickName': 'ann', 'neighbor.greeting': 'hi' },
    secrets: { 'neighbor.api-token': 'abc' },
  },
  databases: { owners: { neighbor: fileURLToPath(new URL('../../../neighbor', import.meta.url)) } },
});
let server: Awaited<ReturnType<typeof startTestMcp>>;
beforeAll(async () => {
  server = await startTestMcp({ create, ctx });
});
afterAll(async () => {
  await server.close();
  await ctx.close();
});

describe('visitor mcp', () => {
  it('registers report to write, forbidden and seal to read', () => {
    const recorded = createTestContext({ extension: { id: 'visitor' } });
    create(recorded);
    expect(recorded.tools.map(({ name, spec }) => [name, spec.scope])).toEqual([
      ['report', 'write'],
      ['forbidden', 'read'],
      ['seal', 'read'],
    ]);
  });

  it('forbidden answers the three refusals as data', async () => {
    expect(await server.call('forbidden', {})).toEqual({
      pageSize: 'UNDECLARED',
      privateKey: 'UNDECLARED',
      database: 'UNDECLARED',
    });
  });

  it("report answers the shared values over neighbor's migrated databases", async () => {
    expect(await server.call('report', {})).toMatchObject({
      nick: 'ann',
      greeting: 'hi',
      tokenLength: 3,
      notes: [],
      journalWrite: 'ok',
    });
  });
});
