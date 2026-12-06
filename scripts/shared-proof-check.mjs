// The judge of shared-proof.sh: a criterion is FAIL until its evidence passes, a step not run too.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const [OUT, CONFIG, TOKEN, KEY, WORK] = process.argv.slice(2);
const results = [];

const text = (file) => {
  try {
    return readFileSync(join(OUT, file), 'utf8');
  } catch {
    return '';
  }
};
const json = (file) => {
  try {
    return JSON.parse(text(file));
  } catch {
    return undefined;
  }
};
const code = (name) => text(`${name}.code`).trim();
const ran = (name) => code(name) === '0';
const refused = (name) => code(name) === '1';
const both = (name) => `${text(`${name}.out`)}\n${text(`${name}.err`)}`;

// A FAIL line never prints a secret value: both are masked before the cut.
const mask = (s) => s.replaceAll(TOKEN, '<token>').replaceAll(KEY, '<key>');
const flat = (s) => mask(s).replace(/\s+/g, ' ').trim().slice(0, 300);
const show = (name) => () => `exit ${code(name) || 'none'}: ${flat(both(name)) || 'no output'}`;

const criterion = (name, test, evidence) => {
  let ok = false;
  try {
    ok = test() === true;
  } catch {
    ok = false;
  }
  results.push(ok);
  let why = '';
  if (!ok) {
    try {
      why = `: ${evidence()}`;
    } catch (err) {
      why = `: ${String(err)}`;
    }
  }
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${why}`);
};

const rowOf = (health, id) => json(`${health}.health`)?.extensions?.find((e) => e.id === id);
const rows = (health) => () => JSON.stringify(json(`${health}.health`)?.extensions ?? null);
const line = (name, key) =>
  text(`${name}.out`)
    .split('\n')
    .find((l) => l.startsWith(`${key} `));
// The configured values (shared-proof.sh), not the manifest defaults hello and 5.
const GREETING = 'howdy';
const PAGE_SIZE = 3;
const NOTE = 'hello from ann';
// What visitor reads from neighbor: the configured greeting, the token by length, the note.
const reads = (r) =>
  r?.greeting === GREETING &&
  r.tokenLength === TOKEN.length &&
  Array.isArray(r.notes) &&
  r.notes.some((x) => x.body === NOTE);
const named = (s) => /^[A-Z][A-Z_]+$/.test(s ?? '') && !['NOT_REFUSED', 'ERROR'].includes(s);

// a, b: agentage config.
criterion(
  'a+b first secret (stdin) is stored; set exits 1 naming the secret neighbor still waits for',
  () => refused('config-key') && /needs secret api-token/.test(both('config-key')),
  show('config-key')
);
criterion(
  'b secret neighbor.api-token set through stdin exits 0',
  () => ran('config-token'),
  show('config-token')
);
criterion(
  'a config set shared.userNickName=ann exits 0',
  () => ran('config-nick'),
  show('config-nick')
);
criterion(
  `a config set neighbor.greeting=${GREETING} exits 0`,
  () => ran('config-greeting'),
  show('config-greeting')
);
criterion(
  `a config set neighbor.pageSize=${PAGE_SIZE} exits 0`,
  () => ran('config-page-size'),
  show('config-page-size')
);
criterion(
  'a config get shared.userNickName prints ann',
  () => ran('config-get-nick') && text('config-get-nick.out') === 'ann\n',
  show('config-get-nick')
);
criterion(
  'a config list shared shows ann, set',
  () =>
    ran('config-list-shared') &&
    /\bann\s+set\b/.test(line('config-list-shared', 'shared.userNickName')),
  show('config-list-shared')
);
for (const key of ['neighbor.api-token', 'neighbor.private-key'])
  criterion(
    `a config list shows ${key} as *** set`,
    () => ran('config-list') && /\bsecret\s+\*\*\*\s+set\b/.test(line('config-list', key)),
    show('config-list')
  );
criterion(
  'a a wrong type is refused with exit 1',
  () => refused('config-bad-type') && /not a valid integer/.test(both('config-bad-type')),
  show('config-bad-type')
);
criterion(
  'a an undeclared key is refused with exit 1',
  () => refused('config-undeclared') && /not declared/.test(both('config-undeclared')),
  show('config-undeclared')
);
criterion(
  'a config get on a secret is refused with exit 1 and prints no value',
  () => refused('config-get-secret') && /is a secret/.test(both('config-get-secret')),
  show('config-get-secret')
);
criterion('a config unset exits 0', () => ran('config-unset'), show('config-unset'));
criterion(
  'a after unset, config get prints the empty default (exit 0)',
  () => ran('config-get-default') && text('config-get-default.out') === '\n',
  show('config-get-default')
);
criterion(
  'a after unset, cli neighbor recent reads nick as an empty string',
  () => ran('cli-recent-default') && json('cli-recent-default.out')?.nick === '',
  show('cli-recent-default')
);
criterion(
  'a after unset, mcp visitor_report reads nick as an empty string',
  () => json('mcp-report-default.out')?.nick === '',
  show('mcp-report-default')
);
criterion(
  'a setting the nickname again exits 0',
  () => ran('config-nick-again'),
  show('config-nick-again')
);

for (const id of ['neighbor', 'visitor'])
  criterion(
    `${id} runs once the values are set`,
    () => rowOf('configured', id)?.state === 'running',
    rows('configured')
  );
criterion('c neighbor add exits 0', () => ran('add'), show('add'));

// c, d: the reads on both surfaces.
const SURFACES = { cli: ['cli-recent', 'cli-report'], mcp: ['mcp-recent', 'mcp-report'] };
for (const [surface, [recent, report]] of Object.entries(SURFACES)) {
  const tag = surface === 'cli' ? 'c' : 'd';
  const r = () => json(`${report}.out`);
  criterion(
    `${tag} ${surface} neighbor recent: nick ann, greeting ${GREETING}, pageSize ${PAGE_SIZE}, token as a boolean, the note`,
    () => {
      const n = json(`${recent}.out`);
      return (
        n?.nick === 'ann' &&
        n.greeting === GREETING &&
        n.pageSize === PAGE_SIZE &&
        n.hasToken === true &&
        n.notes.some((x) => x.body === NOTE)
      );
    },
    show(recent)
  );
  criterion(
    `${tag} ${surface} visitor report: nick ann, greeting ${GREETING}, token length only, the note`,
    () => r()?.nick === 'ann' && reads(r()),
    show(report)
  );
  // e: the database rights.
  criterion(
    `e ${surface} insert into neighbor.journal (:write use) ok`,
    () => r()?.journalWrite === 'ok',
    show(report)
  );
  criterion(
    `e ${surface} insert into neighbor.notes refused READ_ONLY`,
    () => r()?.notesWrite === 'READ_ONLY',
    show(report)
  );
  criterion(
    `e ${surface} CREATE TABLE on neighbor.journal refused NOT_ALLOWED`,
    () => r()?.schemaChange === 'NOT_ALLOWED',
    show(report)
  );
}
criterion(
  'e the codes are the same on cli and mcp',
  () => {
    const [c, m] = [json('cli-report.out'), json('mcp-report.out')];
    return (
      named(c?.notesWrite) && c.notesWrite === m?.notesWrite && c.schemaChange === m.schemaChange
    );
  },
  () => `${flat(text('cli-report.out'))} | ${flat(text('mcp-report.out'))}`
);
// Databases are per user: data/<user>/neighbor/sqlite/<name>/db.sqlite, `_local` with no sign-in.
const dbFile = (user, name) => join(CONFIG, `data/${user}/neighbor/sqlite/${name}/db.sqlite`);
const query = (name, sql, user = '_local') => {
  const db = new DatabaseSync(dbFile(user, name), { readOnly: true });
  try {
    return db.prepare(sql).all();
  } finally {
    db.close();
  }
};
const journal = () =>
  query('journal', "SELECT count(*) AS n FROM entries WHERE who = 'visitor'")[0].n;
const notesRows = () => query('notes', 'SELECT body FROM notes').map((x) => x.body);
const journalTables = () =>
  query('journal', "SELECT name FROM sqlite_master WHERE type = 'table'").map((x) => x.name);
const REPORTS = ['cli-report', 'mcp-report', 'mcp-report-default', 'offline-report'];
const LATER = ['cli-restored', 'mcp-restored', 'mcp-recovered'];
for (const name of ['greeting', 'journal', 'token', 'notes'])
  for (const n of [1, 2])
    for (const f of ['cli-dropped', 'mcp-dropped', 'cli-back', 'mcp-back'])
      LATER.push(`${name}-${f}-${n}`);
const written = () =>
  [...REPORTS, ...LATER].filter((n) => json(`${n}.out`)?.journalWrite === 'ok').length;
criterion(
  'e the visitor journal rows are on disk, one per report that wrote',
  () => written() >= REPORTS.length && journal() === written(),
  () => `rows ${journal()}, reports that wrote ${written()}`
);

criterion(
  'e the refused notes inserts left no row on disk: the notes database holds only the note neighbor added',
  () => JSON.stringify(notesRows()) === JSON.stringify([NOTE]),
  () => JSON.stringify(notesRows())
);
criterion(
  'e the refused CREATE TABLE left no table on disk: the journal database has entries and no marks',
  () => journalTables().includes('entries') && !journalTables().includes('marks'),
  () => JSON.stringify(journalTables())
);

// f: the three forbidden reads.
for (const surface of ['cli', 'mcp'])
  for (const key of ['pageSize', 'privateKey', 'database'])
    criterion(
      `f ${surface} forbidden ${key} refused UNDECLARED`,
      () => json(`${surface}-forbidden.out`)?.[key] === 'UNDECLARED',
      show(`${surface}-forbidden`)
    );
criterion(
  'f the forbidden codes are the same on cli and mcp',
  () => JSON.stringify(json('cli-forbidden.out')) === JSON.stringify(json('mcp-forbidden.out')),
  () => `${flat(text('cli-forbidden.out'))} | ${flat(text('mcp-forbidden.out'))}`
);

// g: no secret value anywhere but the secret stores.
const walk = (dir, skip = /$^/) =>
  readdirSync(dir, { recursive: true })
    .map((f) => join(dir, String(f)))
    .filter((f) => !skip.test(f) && statSync(f).isFile());
const STORES = /\/secrets\.json$|\/run\/[^/]+\/secrets\//;
const leaks = () =>
  [...walk(OUT), ...walk(CONFIG, STORES)].filter((f) => {
    const body = readFileSync(f, 'latin1');
    return body.includes(TOKEN) || body.includes(KEY);
  });
const log = join(CONFIG, 'logs/daemon.log');
criterion(
  'g a daemon log and the value API reply are there to scan',
  () => statSync(log).size > 0 && ran('values-api') && Array.isArray(json('values-api.out')?.data),
  show('values-api')
);
criterion(
  'g no secret value in any command output, the daemon log or the value API reply',
  () => leaks().length === 0,
  () => leaks().join(', ')
);
criterion(
  'g the value API reports the secrets as set, without a value',
  () => {
    const n = json('values-api.out').data.find((r) => r.owner === 'neighbor');
    return n.secrets.length === 2 && n.secrets.every((s) => s.set === true && !('value' in s));
  },
  show('values-api')
);

// h: the cli commands with the daemon stopped.
criterion('h daemon stop exits 0', () => ran('daemon-stop'), show('daemon-stop'));
criterion(
  'h with no daemon, cli neighbor recent works',
  () => ran('offline-recent') && json('offline-recent.out')?.nick === 'ann',
  show('offline-recent')
);
criterion(
  'h with no daemon, cli visitor report works',
  () => {
    const r = json('offline-report.out');
    return ran('offline-report') && reads(r) && r.journalWrite === 'ok';
  },
  show('offline-report')
);
criterion(
  'h the daemon was still down after those commands',
  () => code('offline-health') !== '' && !ran('offline-health'),
  show('offline-health')
);
criterion(
  'h the daemon starts again and runs both',
  () => ['neighbor', 'visitor'].every((id) => rowOf('restarted', id)?.state === 'running'),
  rows('restarted')
);

// i: revocation and recovery.
criterion(
  'i after neighbor drops share on greeting, visitor is failed naming neighbor.greeting',
  () =>
    ran('reload') &&
    rowOf('dropped', 'visitor')?.state === 'failed' &&
    /neighbor\.greeting/.test(rowOf('dropped', 'visitor')?.error ?? ''),
  rows('dropped')
);
criterion(
  'i the revoked cli command fails with exit 1 and a named error',
  () => refused('cli-revoked') && /neighbor\.greeting.*\((NOT_SHARED)\)/.test(both('cli-revoked')),
  show('cli-revoked')
);
criterion(
  'i the revoked mcp tool is refused UNAVAILABLE: visitor is failed',
  () => {
    const e = json('mcp-revoked.out')?.error;
    return e?.code === 'UNAVAILABLE' && /visitor is failed/.test(e.message);
  },
  show('mcp-revoked')
);
criterion(
  'i with share restored and neighbor reloaded, visitor runs again by itself',
  () => ran('reload-restored') && rowOf('restored', 'visitor')?.state === 'running',
  rows('restored')
);
criterion(
  'i with share restored, cli visitor report reads the greeting',
  () => ran('cli-restored') && json('cli-restored.out')?.greeting === GREETING,
  show('cli-restored')
);
criterion(
  'i with share restored and neighbor reloaded, mcp visitor report reads the greeting',
  () => json('mcp-restored.out')?.greeting === GREETING,
  show('mcp-restored')
);
criterion(
  'i after a reload of visitor too, it runs and mcp visitor report reads the greeting',
  () =>
    ran('reload-visitor') &&
    rowOf('visitor-reloaded', 'visitor')?.state === 'running' &&
    json('mcp-recovered.out')?.greeting === GREETING,
  () => `${rows('visitor-reloaded')()} | ${flat(text('mcp-recovered.out'))}`
);

// i2: each share revoked and restored twice in one daemon session.
// A dropped share is NOT_SHARED; a :write use of a share made read is WRITE_ON_READ.
const CYCLES = {
  greeting: ['neighbor\\.greeting', 'NOT_SHARED'],
  journal: ['neighbor\\.journal:write', 'WRITE_ON_READ'],
  token: ['neighbor\\.api-token', 'NOT_SHARED'],
  notes: ['neighbor\\.notes', 'NOT_SHARED'],
};
for (const [name, [entry, refusal]] of Object.entries(CYCLES))
  for (const n of [1, 2]) {
    const tag = `i2 ${name} round ${n}`;
    const why = new RegExp(entry);
    criterion(
      `${tag}: revoked, visitor is failed naming the entry`,
      () =>
        ran(`${name}-reload-drop-${n}`) &&
        rowOf(`${name}-dropped-${n}`, 'visitor')?.state === 'failed' &&
        why.test(rowOf(`${name}-dropped-${n}`, 'visitor')?.error ?? ''),
      rows(`${name}-dropped-${n}`)
    );
    criterion(
      `${tag}: revoked, the cli report exits 1 naming the entry (${refusal})`,
      () =>
        refused(`${name}-cli-dropped-${n}`) &&
        new RegExp(`${entry}.*\\(${refusal}\\)`).test(both(`${name}-cli-dropped-${n}`)),
      show(`${name}-cli-dropped-${n}`)
    );
    criterion(
      `${tag}: revoked, the mcp report is refused UNAVAILABLE naming visitor as failed`,
      () => {
        const e = json(`${name}-mcp-dropped-${n}.out`)?.error;
        return e?.code === 'UNAVAILABLE' && /^visitor is failed\b/.test(e.message);
      },
      show(`${name}-mcp-dropped-${n}`)
    );
    criterion(
      `${tag}: restored, visitor runs again by itself`,
      () =>
        ran(`${name}-reload-back-${n}`) &&
        rowOf(`${name}-back-${n}`, 'visitor')?.state === 'running',
      rows(`${name}-back-${n}`)
    );
    criterion(
      `${tag}: restored, cli and mcp report read greeting, token and note and write the journal`,
      () =>
        [`${name}-cli-back-${n}`, `${name}-mcp-back-${n}`].every((f) => {
          const r = json(`${f}.out`);
          return reads(r) && r.journalWrite === 'ok';
        }),
      () => `${flat(both(`${name}-cli-back-${n}`))} | ${flat(text(`${name}-mcp-back-${n}.out`))}`
    );
  }

// j: types.
criterion(
  'j types --check passes for neighbor',
  () => ran('types-neighbor'),
  show('types-neighbor')
);
criterion('j types --check passes for visitor', () => ran('types-visitor'), show('types-visitor'));
criterion(
  'j a renamed used key fails visitor types --check: not_conforming (KEY_NOT_FOUND)',
  () => {
    const e = json('types-renamed.out')?.error;
    return (
      refused('types-renamed') &&
      e?.code === 'not_conforming' &&
      /neighbor\.greeting.*\(KEY_NOT_FOUND\)/.test(e.message)
    );
  },
  show('types-renamed')
);
criterion(
  'j types --check passes again once restored',
  () => ran('types-restored'),
  show('types-restored')
);

// k: files on disk.
const SQLITE = /\.(db|sqlite3?)(-wal|-shm|-journal)?$/;
const OWNED =
  /\/data\/(_local|user_bob)\/neighbor\/sqlite\/(notes|journal)\/db\.sqlite(-wal|-shm)?$/;
const stray = () => walk(WORK, /\/node_modules\//).filter((f) => SQLITE.test(f) && !OWNED.test(f));
for (const name of ['notes', 'journal'])
  criterion(
    `k data/_local/neighbor/sqlite/${name}/db.sqlite exists`,
    () => statSync(dbFile('_local', name)).isFile(),
    () => readdirSync(join(CONFIG, 'data'), { recursive: true }).join(', ')
  );
criterion(
  'k no sqlite file outside data/<user>/neighbor/sqlite/<name>/',
  () => stray().length === 0,
  () =>
    stray()
      .map((f) => relative(WORK, f))
      .join(', ')
);
criterion(
  'k secrets.json is mode 0600',
  () => (statSync(join(CONFIG, 'secrets.json')).mode & 0o777) === 0o600,
  () => (statSync(join(CONFIG, 'secrets.json')).mode & 0o777).toString(8)
);

// l: the seal.
criterion(
  'l the sealed mcp part of visitor cannot load node:sqlite',
  () => json('mcp-seal.out')?.sqlite === 'ERR_UNKNOWN_BUILTIN_MODULE',
  show('mcp-seal')
);
criterion(
  'l control: the unsealed cli part of visitor loads it',
  () => ran('cli-seal') && json('cli-seal.out')?.sqlite === 'ok',
  show('cli-seal')
);

// m: one handle, two users: each user reads and writes only the rows of their own folder.
const notesOf = (name) => json(`${name}.out`)?.notes?.map((x) => x.body);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
criterion(
  'm as a second user, neighbor recent reads no note of the first user',
  () => ran('bob-signin') && same(notesOf('mcp-bob-recent'), []),
  show('mcp-bob-recent')
);
criterion(
  'm the second user adds a note and visitor report reads that note only, and writes its own journal',
  () => {
    const r = json('mcp-bob-report.out');
    return (
      same(
        r?.notes?.map((x) => x.body),
        ['hello from bob']
      ) && r.journalWrite === 'ok'
    );
  },
  show('mcp-bob-report')
);
criterion(
  'm signed out again, neighbor recent reads the first user note and not the second user note',
  () => same(notesOf('mcp-local-recent'), [NOTE]),
  show('mcp-local-recent')
);
criterion(
  'm on disk each user has a notes database with its own note only',
  () =>
    same(
      query('notes', 'SELECT body FROM notes', 'user_bob').map((x) => x.body),
      ['hello from bob']
    ) && same(notesRows(), [NOTE]),
  () => `${JSON.stringify(notesRows())}`
);
criterion(
  'm the visitor journal rows of the second user are in the second user journal only',
  () =>
    query('journal', "SELECT count(*) AS n FROM entries WHERE who = 'visitor'", 'user_bob')[0].n ===
    1,
  () => 'bob journal'
);

const failed = results.filter((ok) => !ok).length;
console.log(
  failed ? `FAIL ${failed} of ${results.length} criteria` : `PASS all ${results.length} criteria`
);
process.exitCode = failed ? 1 : 0;
