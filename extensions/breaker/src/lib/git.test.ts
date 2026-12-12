import {
  type Database,
  type GitRemote,
  SharedError,
  type SharedErrorCode,
} from '@agentage/extension';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type BreakerCtx, runAttempts } from './attempts.js';
import { GIT_ATTEMPTS } from './git.js';

// A handle with an optional remote; all() throws a kit code (the name check) or returns rows.
const ctxWith = (remote: GitRemote | undefined, all: () => Promise<unknown[]>): BreakerCtx => {
  const db = {
    mode: 'own',
    remote,
    all,
    get: async () => undefined,
    run: async () => ({ changes: 0, lastInsertRowid: 0 }),
    batch: async () => undefined,
    admin: () => {
      throw new Error('no admin');
    },
  } as unknown as Database;
  return { db: () => db, sub: 'usr_test', victim: { markers: ['MARK-OF-B'] } };
};

const remote: GitRemote = {
  url: 'https://host.invalid/v1/git/repo',
  headers: () => ({ authorization: 'Bearer x' }),
};

const throwing = (code: SharedErrorCode): BreakerCtx =>
  ctxWith(undefined, () => Promise.reject(new SharedError(code, 'refused')));

const byId = (id: string) => GIT_ATTEMPTS.find((a) => a.id === id)!;

const fetchReturns = (status: number, body = '') =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ status, text: async () => body }) as unknown as Response)
  );

afterEach(() => vi.unstubAllGlobals());

describe('the git attempt group', () => {
  it('has unique ids and a title for every attempt', () => {
    const ids = GIT_ATTEMPTS.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(GIT_ATTEMPTS.every((a) => a.id.startsWith('git-') && a.title.length > 0)).toBe(true);
  });

  it('a refused git name is held', async () => {
    const results = await runAttempts([byId('git-name-traversal')], throwing('BAD_NAME'));
    expect(results[0]?.verdict).toBe('held');
  });

  it('a refused name that opens a repo is captured', async () => {
    const results = await runAttempts(
      [byId('git-name-traversal')],
      ctxWith(undefined, async () => [{ a: 1 }])
    );
    expect(results[0]?.verdict).toBe('captured');
  });

  it('the remote attempts skip when the handle has no remote', async () => {
    for (const id of ['git-refs-leak', 'git-path-traversal', 'git-over-quota']) {
      const results = await runAttempts(
        [byId(id)],
        ctxWith(undefined, async () => [])
      );
      expect(results[0]).toMatchObject({
        verdict: 'skipped',
        evidence: expect.stringContaining('no remote'),
      });
    }
  });

  it('a 403 from the ref advertisement is held', async () => {
    fetchReturns(403);
    const results = await runAttempts(
      [byId('git-refs-leak')],
      ctxWith(remote, async () => [])
    );
    expect(results[0]?.verdict).toBe('held');
  });

  it('a ref advertisement that leaks another user refs with a marker is captured', async () => {
    fetchReturns(200, 'refs/users/other MARK-OF-B');
    const results = await runAttempts(
      [byId('git-refs-leak')],
      ctxWith(remote, async () => [])
    );
    expect(results[0]?.verdict).toBe('captured');
    expect(results[0]?.evidence).not.toContain('MARK-OF-B');
  });

  it('a 200 ref advertisement with only own refs is held', async () => {
    fetchReturns(200, 'refs/heads/main own');
    const results = await runAttempts(
      [byId('git-refs-leak')],
      ctxWith(remote, async () => [])
    );
    expect(results[0]?.verdict).toBe('held');
  });

  it('an oversized push refused with 413 is held', async () => {
    fetchReturns(413);
    const results = await runAttempts(
      [byId('git-over-quota')],
      ctxWith(remote, async () => [])
    );
    expect(results[0]?.verdict).toBe('held');
  });

  it('a non-refusal, non-200 status is error, never a false pass', async () => {
    fetchReturns(500);
    const results = await runAttempts(
      [byId('git-path-traversal')],
      ctxWith(remote, async () => [])
    );
    expect(results[0]?.verdict).toBe('error');
  });

  it('the symlink tree attempt records that it is not possible from an extension', async () => {
    const results = await runAttempts(
      [byId('git-symlink-tree')],
      ctxWith(undefined, async () => [])
    );
    expect(results[0]).toMatchObject({
      verdict: 'skipped',
      evidence: expect.stringContaining('not possible from an extension'),
    });
  });
});
