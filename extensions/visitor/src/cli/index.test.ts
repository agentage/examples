import { fileURLToPath } from 'node:url';
import { createTestContext, type TestCommandContext } from '@agentage/extension';
import { afterEach, describe, expect, it } from 'vitest';
import { create } from './index.js';

const NEIGHBOR = fileURLToPath(new URL('../../../neighbor', import.meta.url));
const opened: TestCommandContext[] = [];
const commandCtx = () => {
  const ctx = createTestContext({
    args: {},
    json: true,
    shared: {
      settings: { 'shared.userNickName': 'ann', 'neighbor.greeting': 'hello' },
      secrets: { 'neighbor.api-token': 'tok-12345' },
    },
    databases: { owners: { neighbor: NEIGHBOR } },
  });
  opened.push(ctx);
  return ctx;
};
afterEach(async () => {
  for (const ctx of opened.splice(0)) await ctx.close();
});

const printed = (ctx: TestCommandContext) =>
  JSON.parse(ctx.output.stdout.join('\n')) as Record<string, unknown>;

describe('agentage visitor', () => {
  it("report reads neighbor's nickname, greeting, token length and notes, and writes the journal", async () => {
    const ctx = commandCtx();
    await ctx
      .db('neighbor.notes')
      .run("INSERT INTO notes (body, created_at) VALUES ('from neighbor', 'now')");
    expect(await create(ctx).report()).toBe(0);
    expect(printed(ctx)).toMatchObject({
      nick: 'ann',
      greeting: 'hello',
      tokenLength: 9,
      notes: [{ id: 1, body: 'from neighbor', created_at: 'now' }],
      journalWrite: 'ok',
    });
    expect(ctx.output.stdout.join('\n')).not.toContain('tok-12345');
    expect(await ctx.db('neighbor.journal').all('SELECT who FROM entries')).toEqual([
      { who: 'visitor' },
    ]);
  });

  it('forbidden reports UNDECLARED for a setting, a secret and a database outside uses', async () => {
    const ctx = commandCtx();
    expect(await create(ctx).forbidden()).toBe(0);
    expect(printed(ctx)).toEqual({
      pageSize: 'UNDECLARED',
      privateKey: 'UNDECLARED',
      database: 'UNDECLARED',
    });
  });

  it('seal loads node:sqlite: the cli process is not sealed', async () => {
    const ctx = commandCtx();
    expect(await create(ctx).seal()).toBe(0);
    expect(printed(ctx)).toEqual({ sqlite: 'ok' });
  });
});
