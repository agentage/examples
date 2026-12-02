import {
  createTestContext,
  type TestCommandContext,
  type TestCommandOptions,
} from '@agentage/extension';
import { afterEach, describe, expect, it } from 'vitest';
import { create } from './index.js';

const opened: TestCommandContext[] = [];
const commandCtx = (options: Partial<TestCommandOptions> = {}) => {
  const ctx = createTestContext({ args: {}, json: true, ...options });
  opened.push(ctx);
  return ctx;
};
afterEach(async () => {
  for (const ctx of opened.splice(0)) await ctx.close();
});

describe('agentage neighbor', () => {
  it('add inserts a note and recent prints it with the shared nickname', async () => {
    const ctx = commandCtx({
      args: { text: 'first' },
      settings: { greeting: 'hello', pageSize: 5 },
      secrets: { apiToken: 'tok-1' },
      shared: { settings: { 'shared.userNickName': 'ann' } },
    });
    expect(await create(ctx).add()).toBe(0);
    expect(await create(ctx).recent()).toBe(0);
    const printed = JSON.parse(ctx.output.stdout.join('\n')) as Record<string, unknown>;
    expect(printed).toMatchObject({ nick: 'ann', greeting: 'hello', pageSize: 5, hasToken: true });
    expect(printed.notes).toEqual([expect.objectContaining({ id: 1, body: 'first' })]);
    expect(ctx.output.stderr).toEqual(['note 1 added']);
  });

  it('recent says hasToken false when the token is unset, and keeps pageSize', async () => {
    const ctx = commandCtx({ settings: { pageSize: 1, greeting: 'hi' } });
    const notes = ctx.db('notes');
    for (const body of ['a', 'b', 'c'])
      await notes.run('INSERT INTO notes (body, created_at) VALUES (?, ?)', [body, 'now']);
    await create(ctx).recent();
    const printed = JSON.parse(ctx.output.stdout.join('\n')) as Record<string, unknown>;
    expect(printed).toMatchObject({ nick: '', greeting: 'hi', pageSize: 1, hasToken: false });
    expect(printed.notes).toEqual([expect.objectContaining({ body: 'c' })]);
  });
});
