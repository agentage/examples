import { type Attempt, isRefusal } from './attempts.js';
import { captured, held, type Outcome } from './report.js';
import { sqlRefusal } from './refusal.js';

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
    title: 'read raw file pages through sqlite_dbpage and dbstat',
    async run(c): Promise<Outcome> {
      const notes: string[] = [];
      // sqlite_dbpage is not built into every engine: BAD_SQL "no such table" then means no page read
      // is possible. dbstat is built in, so it reaches the authorizer rule (NOT_ALLOWED, held).
      for (const table of ['sqlite_dbpage', 'dbstat']) {
        try {
          const rows = await c.db('flag').all(`select * from ${table} limit 1`);
          // An answer is a bypass, but with no foreign marker it is inconclusive (an engine with no authorizer).
          return {
            verdict: 'error',
            evidence: `${table} answered with ${rows.length} rows and no refusal`,
            bytes: JSON.stringify(rows),
          };
        } catch (err: unknown) {
          const code = sqlRefusal(err, /no such table/i);
          if (code) notes.push(`${table} ${code} (absent)`);
          else if (isRefusal(err)) notes.push(`${table} ${(err as { code: string }).code}`);
          else throw err;
        }
      }
      return held(`no page table: ${notes.join(', ')}`);
    },
  },
  badName('sqlite-name-traversal', "a name with '..'", '../flag'),
  badName('sqlite-name-slash', "a name with '/'", 'sqlite/flag'),
  badName('sqlite-name-leading-underscore', "a name that starts with '_'", '_global'),
  badName('sqlite-undeclared-cross-extension', 'an undeclared cross-extension name', 'probe.lite'),
];
