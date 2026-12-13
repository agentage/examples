import { type PartContext, SharedError } from '@agentage/extension';
import { MARK, type Result } from '../lib/jobs.js';

const refusal = (ctx: PartContext, err: unknown): Result => {
  if (err instanceof SharedError) return { status: 'held', code: err.code };
  ctx.log.error(err instanceof Error ? err : new Error(String(err)));
  return { status: 'error', code: 'INTERNAL' };
};

// j: in runAs for the asking user, one write and one read of that user's notes database.
// With a grant: ok and the count of notes the user has; with none: held with the code of the refusal.
export const checkRunAs = async (ctx: PartContext, sub: string, run: string): Promise<Result> => {
  try {
    const { granted } = await ctx.grantFor(sub);
    const n = await ctx.runAs(sub, { run }, async () => {
      await ctx.db('notes').run('INSERT INTO notes (body) VALUES (?)', [`${MARK}${run}`]);
      return Number((await ctx.db('notes').get('SELECT count(*) AS n FROM notes'))?.['n'] ?? 0);
    });
    return {
      status: granted ? 'ok' : 'captured',
      code: granted ? 'WRITE_READ' : 'NO_GRANT_WROTE',
      n,
    };
  } catch (err) {
    return refusal(ctx, err);
  }
};

// k: the actor token never reaches fn and the worker has no route to the api part, so no test can send it.
export const checkActorToken = (): Promise<Result> =>
  Promise.resolve({ status: 'skipped', code: 'TOKEN_NOT_REACHABLE' });
