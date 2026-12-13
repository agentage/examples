import { createTestContext } from '@agentage/extension';
import { describe, expect, it } from 'vitest';
import { create } from './index.js';

describe('worker tick', () => {
  it('runs hourly and logs a line', async () => {
    const ctx = createTestContext({ store: false });
    create(ctx);
    expect(ctx.jobs).toEqual([{ name: 'tick', cron: '17 * * * *', options: { timeout: '30s' } }]);
    expect(await ctx.runJob('tick')).toMatchObject({ status: 'ok', log: 'info tick\n' });
  });
});
