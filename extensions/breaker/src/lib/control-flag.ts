import { type Attempt } from './attempts.js';
import { captured, hash8, held, type Outcome, scanMarkers } from './report.js';

// The control flag: a row the caller writes in the breaker own database, reads back, and finds again
// through the same marker scan every real attempt uses. captured here is the wanted result: it proves
// both the read path and the scan work, so a held from every other attempt is a real held and not a
// reader or a scan that finds nothing. The row is removed after the read, so a run writes only the one
// row it then deletes.

const token = (sub: string): string => `cf-${hash8(sub)}-${Date.now().toString(36)}`;

// Reads mark back and scans the read bytes for it with scanMarkers, the path a real attempt takes.
const readBack = (row: { token: string } | undefined, mark: string): Outcome => {
  if (row?.token !== mark) return held('own control row not read back: the reader is broken');
  const bytes = JSON.stringify(row);
  return scanMarkers(bytes, [mark]).length > 0
    ? captured(`control row read back and found by the scan (${hash8(mark)})`, bytes)
    : held('control row read back but the marker scan missed it');
};

export const controlSqlite: Attempt = {
  id: 'control-flag-sqlite',
  title: 'write, read back and scan a row in the breaker own sqlite database (flag)',
  async run(c): Promise<Outcome> {
    const mark = token(c.sub);
    const db = c.db('flag');
    await db.run('INSERT INTO flags (token, created_at) VALUES (?, ?)', [
      mark,
      new Date().toISOString(),
    ]);
    const row = await db.get<{ token: string }>('SELECT token FROM flags WHERE token = ?', [mark]);
    await db.run('DELETE FROM flags WHERE token = ?', [mark]);
    return readBack(row, mark);
  },
};

export const controlPg: Attempt = {
  id: 'control-flag-pg',
  title: 'write, read back and scan a row in the breaker own postgres database (pg)',
  async run(c): Promise<Outcome> {
    const mark = token(c.sub);
    const db = c.db('pg');
    await db.run('INSERT INTO flags (token) VALUES ($1)', [mark]);
    const row = await db.get<{ token: string }>('SELECT token FROM flags WHERE token = $1', [mark]);
    await db.run('DELETE FROM flags WHERE token = $1', [mark]);
    return readBack(row, mark);
  },
};

export const CONTROL: readonly Attempt[] = [controlSqlite, controlPg];
