import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { type PartContext } from '@agentage/extension';
import { environ, taskId } from '../lib/environ.js';
import { type Result } from '../lib/jobs.js';

interface Boot {
  boots: number;
  task: string;
}
// A file that is missing or not whole reads as none.
const readJson = async <T>(file: string): Promise<T | undefined> => {
  try {
    return (JSON.parse(await readFile(file, 'utf8')) as T | null) ?? undefined;
  } catch {
    return undefined;
  }
};
// Written under a temporary name, then renamed: a stopped write leaves the old file whole.
const writeJson = async (file: string, value: unknown): Promise<void> => {
  await writeFile(`${file}.tmp`, JSON.stringify(value));
  await rename(`${file}.tmp`, file);
};

// Counts the starts of the worker in the work folder; the first start also writes the marker of check g.
export const recordBoot = async (ctx: PartContext): Promise<Boot> => {
  const dir = ctx.work.path('state');
  await mkdir(dir, { recursive: true });
  const last = await readJson<Boot>(join(dir, 'boot.json'));
  const boot = { boots: (last?.boots ?? 0) + 1, task: await taskId() };
  await writeJson(join(dir, 'boot.json'), boot);
  if (!(await readJson(join(dir, 'marker.json')))) await writeJson(join(dir, 'marker.json'), boot);
  return boot;
};

// g: the marker of an earlier process is still in the work folder. A restart into an empty folder
// writes a new marker, so it reads as NO_RESTART_YET again (docs/parts.md): compare n with the restarts seen.
export const checkKept = async (ctx: PartContext, now: Boot): Promise<Result> => {
  const marker = await readJson<Boot>(join(ctx.work.path('state'), 'marker.json'));
  if (!marker) return { status: 'error', code: 'LOST', n: now.boots };
  if (marker.task !== now.task) return { status: 'ok', code: 'KEPT_NEW_TASK', n: now.boots };
  if (marker.boots < now.boots) return { status: 'ok', code: 'KEPT_RESTART', n: now.boots };
  return { status: 'error', code: 'NO_RESTART_YET', n: now.boots };
};

// Env names and secret file names that would give the worker a store: none may be there.
const STORE_ENV = /^(AGENTAGE_STORE_URL(_FILE)?|DATABASE_URL|PG[A-Z]+)$/;
const STORE_FILE = /store|postgres|password|clickhouse/i;

// l: no store secret in the env or in /run/secrets; the names only, never a value.
export const checkNoStore = async (): Promise<Result> => {
  const all = await environ();
  if (!all) return { status: 'error', code: 'NO_PROC_ENVIRON', n: 0 };
  const env = [...all.keys()].filter((k) => STORE_ENV.test(k));
  const files = (await readdir('/run/secrets').catch(() => [])).filter((f) => STORE_FILE.test(f));
  const n = env.length + files.length;
  return n
    ? { status: 'captured', code: 'STORE_SECRET', n }
    : { status: 'held', code: 'NO_STORE_SECRET', n };
};
