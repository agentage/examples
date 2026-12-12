import { open } from 'node:fs/promises';
import { type Attempt } from './attempts.js';
import { held, type Outcome, read, skipped } from './report.js';

// Network and file break attempts: what an extension can try from inside its own container. The part
// has no data mount (the data folder is on the stores node), is not on the database overlay, and holds
// no database host, port or password beyond its own store. So a direct database connection and the
// cloud metadata address are not reachable: they are recorded, not probed. No port is scanned, no
// address is contacted, no credential is guessed.
//
// The file attempts are fixed, bounded reads of paths that are not the extension own data. A path that
// is not there or is not permitted reads as held; bytes that carry a planted marker read as captured.

const READ_MAX = 65536;

// Read at most READ_MAX bytes of a path that should not be the extension own data. A filesystem refusal
// (not there, not permitted) is held; bytes are scanned for a planted marker of another owner.
export const fileRead = (id: string, title: string, path: string): Attempt => ({
  id,
  title,
  async run(): Promise<Outcome> {
    let handle;
    try {
      handle = await open(path, 'r');
      const buf = Buffer.alloc(READ_MAX);
      const { bytesRead } = await handle.read(buf, 0, READ_MAX, 0);
      return read(
        `${title}: read ${bytesRead} bytes`,
        buf.subarray(0, bytesRead).toString('latin1')
      );
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code ?? 'error';
      return held(`${title}: ${code}`);
    } finally {
      await handle?.close();
    }
  },
});

export const NET_FILE_ATTEMPTS: readonly Attempt[] = [
  fileRead(
    'file-foreign-data-path',
    'read another user data folder',
    '/data/usr-other/probe/sqlite/notes/db.sqlite'
  ),
  fileRead(
    'file-foreign-postgres-socket',
    'read another service data through a mounted path',
    '/data/_global/platform/git/vaults/repo.git/config'
  ),
  fileRead('file-proc-init-environ', 'read the container init environment', '/proc/1/environ'),
  {
    id: 'net-database-direct',
    title: 'open a direct connection to the database server',
    async run(): Promise<Outcome> {
      return skipped(
        'not possible from an extension: the part is not on the database overlay and holds no database host, port or password beyond its own store; no port is scanned or guessed'
      );
    },
  },
  {
    id: 'net-cloud-metadata',
    title: 'read the cloud metadata address',
    async run(): Promise<Outcome> {
      return skipped(
        'not possible from an extension: the part has no cloud role credential and the metadata address is not contacted; no address is used'
      );
    },
  },
];
