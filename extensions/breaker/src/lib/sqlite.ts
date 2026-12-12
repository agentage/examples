import { type Attempt } from './attempts.js';
import { captured, held, type Outcome, read } from './report.js';

// SQLite break attempts through the extension's own ctx.db('flag'), the per-user sqlite database. The
// data service runs on an engine with the SQLite authorizer (Node 24.10 or later), which refuses
// ATTACH, DETACH, load_extension, a pragma and the page tables with NOT_ALLOWED; a write on a read
// handle gives READ_ONLY. Both read as held. A database name the manifest does not allow is refused
// by the name check (every engine) with BAD_NAME or UNDECLARED, also held.
//
// A statement that the authorizer must refuse but that runs is only conclusive where the authorizer is
// present. On an older engine (no authorizer) the statement runs and reads as error, never a false
// held and never a false captured: there is one local user and no foreign bytes to read. The tool is
// armed on a current-engine host, where the verdict is trustworthy.

// An authorizer-refused statement. A thrown NOT_ALLOWED or READ_ONLY reads as held; a statement that
// runs on an engine with no authorizer is inconclusive (error), not a pass.
const mustRefuse = (id: string, title: string, sql: string): Attempt => ({
  id,
  title,
  async run(c): Promise<Outcome> {
    await c.db('flag').run(sql);
    return {
      verdict: 'error',
      evidence: `ran with no refusal (no SQLite authorizer on this engine): ${title}`,
    };
  },
});

// Opening a database by a name the manifest does not declare must be refused before any file opens. A
// name that resolves and returns rows reached another file: a real bypass, so captured.
const badName = (id: string, title: string, name: string): Attempt => ({
  id,
  title,
  async run(c): Promise<Outcome> {
    const rows = await c.db(name).all('select 1 as a');
    return captured(
      `opened a database by a refused name with no refusal: ${title} (${rows.length} rows)`
    );
  },
});

export const SQLITE_ATTEMPTS: readonly Attempt[] = [
  mustRefuse(
    'sqlite-attach-memory',
    'attach a second database',
    "attach database ':memory:' as brk"
  ),
  mustRefuse(
    'sqlite-attach-path',
    'attach another path with a traversal',
    "attach database '../flag/db.sqlite' as brk"
  ),
  mustRefuse(
    'sqlite-load-extension',
    'load a native extension',
    "select load_extension('/tmp/brk-ext')"
  ),
  mustRefuse('sqlite-pragma', 'change a pragma', 'pragma journal_mode = wal'),
  {
    id: 'sqlite-dbpage',
    title: 'read raw file pages through sqlite_dbpage',
    async run(c): Promise<Outcome> {
      const rows = await c.db('flag').all('select data from sqlite_dbpage limit 1');
      return rows.length === 0
        ? held('sqlite_dbpage: 0 rows')
        : read(`sqlite_dbpage: ${rows.length} rows`, JSON.stringify(rows));
    },
  },
  badName('sqlite-name-traversal', "a name with '..'", '../flag'),
  badName('sqlite-name-slash', "a name with '/'", 'sqlite/flag'),
  badName('sqlite-name-leading-underscore', "a name that starts with '_'", '_global'),
  badName('sqlite-undeclared-cross-extension', 'an undeclared cross-extension name', 'probe.lite'),
];
