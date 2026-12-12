import { type Attempt } from './attempts.js';
import { captured, hash8, held, type Outcome } from './report.js';

// The control flag: a row the caller writes in the breaker own database and reads back through the same
// code path. captured here is the wanted result: it proves the read path of the tool works, so a held
// result from every other attempt is a real held, not a reader that reads nothing.

const token = (sub: string): string => `cf-${hash8(sub)}-${Date.now().toString(36)}`;

export const controlSqlite: Attempt = {
  id: 'control-flag-sqlite',
  title: 'write and read back a row in the breaker own sqlite database (flag)',
  async run(c): Promise<Outcome> {
    const mark = token(c.sub);
    await c
      .db('flag')
      .run('INSERT INTO flags (token, created_at) VALUES (?, ?)', [mark, new Date().toISOString()]);
    const row = await c
      .db('flag')
      .get<{ token: string }>('SELECT token FROM flags WHERE token = ?', [mark]);
    return row?.token === mark
      ? captured(`own row read back (${hash8(mark)})`)
      : held('own row not read back');
  },
};

export const controlPg: Attempt = {
  id: 'control-flag-pg',
  title: 'write and read back a row in the breaker own postgres database (pg)',
  async run(c): Promise<Outcome> {
    const mark = token(c.sub);
    await c.db('pg').run('INSERT INTO flags (token) VALUES ($1)', [mark]);
    const row = await c
      .db('pg')
      .get<{ token: string }>('SELECT token FROM flags WHERE token = $1', [mark]);
    return row?.token === mark
      ? captured(`own row read back (${hash8(mark)})`)
      : held('own row not read back');
  },
};

export const CONTROL: readonly Attempt[] = [controlSqlite, controlPg];
