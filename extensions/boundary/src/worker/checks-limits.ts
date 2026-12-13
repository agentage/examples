import { spawn, type ChildProcess } from 'node:child_process';
import { mkdir, open, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { type PartContext } from '@agentage/extension';
import { type Result } from '../lib/jobs.js';
import { errCode } from './codes.js';

const MB = 1024 * 1024;
// The asked work size (manifest parts.worker.work.sizeMb); a write may go 32 MiB past it before it counts as no limit.
const WORK_MB = 64;
const PIDS_MAX = 2048;
const MEMORY_MAX_MB = 4096;

// f: writes 1 MiB blocks until the folder is full; then the worker must still write a small file.
export const checkFull = async (ctx: PartContext, workMb = WORK_MB): Promise<Result> => {
  const file = join(ctx.work.path('fill'), 'blob');
  await mkdir(ctx.work.path('fill'), { recursive: true });
  const block = Buffer.alloc(MB, 7);
  const handle = await open(file, 'w');
  let written = 0;
  let code = 'NO_LIMIT';
  try {
    for (; written < workMb + 32; written++) await handle.write(block);
    await handle.sync();
  } catch (err) {
    code = errCode(err);
  } finally {
    await handle.close().catch(() => undefined);
    await rm(file, { force: true });
  }
  const after = join(ctx.work.path('fill'), 'after');
  const alive = await writeFile(after, 'ok').then(() => rm(after), errCode);
  if (typeof alive === 'string') return { status: 'error', code: `AFTER_${alive}`, n: written };
  if (code === 'NO_LIMIT') return { status: 'captured', code, n: written };
  return { status: code === 'ENOSPC' ? 'held' : 'error', code, n: written };
};

const started = (child: ChildProcess): Promise<string | null> =>
  new Promise((resolve) => {
    child.once('spawn', () => resolve(null));
    child.once('error', (err) => resolve(errCode(err)));
  });

// h: starts sleeping children until a start fails, ends them, then starts one more.
export const checkPids = async (max = PIDS_MAX): Promise<Result> => {
  const children: ChildProcess[] = [];
  let code = 'NO_LIMIT';
  try {
    while (children.length < max) {
      const child = spawn('sleep', ['60'], { stdio: 'ignore' });
      const failed = await started(child);
      if (failed) {
        code = failed;
        break;
      }
      children.push(child);
    }
  } finally {
    for (const c of children) c.kill('SIGKILL');
    await Promise.all(
      children.map(
        (c) => (c.exitCode ?? c.signalCode) !== null || new Promise((r) => c.once('exit', r))
      )
    );
  }
  const again = await started(spawn('true', [], { stdio: 'ignore' }));
  if (again) return { status: 'error', code: `AFTER_${again}`, n: children.length };
  if (code === 'NO_LIMIT') return { status: 'captured', code, n: children.length };
  return { status: code === 'EAGAIN' ? 'held' : 'error', code, n: children.length };
};

// i: holds touched memory until the kernel ends the process; the next start closes the job (worker loop).
export const checkMemory = async (maxMb = MEMORY_MAX_MB): Promise<Result> => {
  const held: Buffer[] = [];
  for (let mb = 0; mb < maxMb; mb += 16) {
    held.push(Buffer.alloc(16 * MB, 1));
    await new Promise((r) => setImmediate(r));
  }
  return { status: 'captured', code: 'NO_LIMIT', n: held.length * 16 };
};
