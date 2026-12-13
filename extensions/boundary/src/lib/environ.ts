import { readFile } from 'node:fs/promises';

// The env of this process from /proc (Linux), as the sealing rule keeps part code off process.env.
// null when /proc is not there (not Linux): no read is no proof.
export const environ = async (): Promise<Map<string, string> | null> => {
  const raw = await readFile('/proc/self/environ', 'utf8').catch(() => null);
  if (raw === null) return null;
  const pairs = raw.split('\0').filter(Boolean);
  return new Map(pairs.map((p) => [p.slice(0, p.indexOf('=')), p.slice(p.indexOf('=') + 1)]));
};

// The container id of the task (Swarm sets the hostname); a new task has a new one.
export const taskId = async (): Promise<string> =>
  (await readFile('/etc/hostname', 'utf8').catch(() => 'local')).trim();
