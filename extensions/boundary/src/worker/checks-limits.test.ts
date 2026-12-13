import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createTestContext, type TestContext } from '@agentage/extension';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { checkFull, checkMemory, checkPids } from './checks-limits.js';

let dir: string;
let ctx: TestContext;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'boundary-'));
  await mkdir(join(dir, 'work'));
  ctx = createTestContext({
    store: false,
    extension: { part: 'worker' },
    workDir: join(dir, 'work'),
  });
});
afterEach(async () => {
  await ctx.close();
  await rm(dir, { recursive: true, force: true });
});

describe('host checks with no limit here', () => {
  it('f: a folder with no size cap is captured, and the blob is removed', async () => {
    expect(await checkFull(ctx, 1)).toEqual({ status: 'captured', code: 'NO_LIMIT', n: 33 });
  });
  it('h: with no pids limit the cap of the check ends it', async () => {
    expect(await checkPids(3)).toEqual({ status: 'captured', code: 'NO_LIMIT', n: 3 });
  });
  it('i: with no memory limit the cap of the check ends it', async () => {
    expect(await checkMemory(32)).toEqual({ status: 'captured', code: 'NO_LIMIT', n: 32 });
  });
});
