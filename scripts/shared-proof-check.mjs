// The judge of shared-proof.sh: a criterion is FAIL until its evidence passes, a step not run too.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const [OUT, CONFIG, TOKEN, KEY] = process.argv.slice(2);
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
const ran = (name) => text(`${name}.code`).trim() === '0';

const criterion = (name, test, evidence) => {
  let ok = false;
  try {
    ok = test() === true;
  } catch {
    ok = false;
  }
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : `: ${evidence()}`}`);
};

const SURFACES = {
  'cli neighbor recent': 'cli-recent.out',
  'cli visitor report': 'cli-report.out',
  'mcp neighbor_recent': 'mcp-recent.out',
  'mcp visitor_report': 'mcp-report.out',
};
const REPORTS = { cli: 'cli-report.out', mcp: 'mcp-report.out' };
const FORBIDDEN = { cli: 'cli-forbidden.out', mcp: 'mcp-forbidden.out' };
const named = (code) =>
  typeof code === 'string' &&
  /^[A-Z][A-Z_]+$/.test(code) &&
  !['NOT_REFUSED', 'ERROR'].includes(code);
const flat = (file) => text(file).replace(/\s+/g, ' ').trim().slice(0, 300);
const show = (file) => () => `${flat(file) || 'no output'} ${flat(file.replace('.out', '.err'))}`;

for (const step of ['config-nick', 'config-token', 'config-key', 'add'])
  criterion(`step ${step} exits 0`, () => ran(step), show(`${step}.out`));

// An install exits 1 while neighbor waits for its secrets; both must run once the values are set.
const rows = () => json('configured.health')?.extensions ?? [];
for (const id of ['neighbor', 'visitor'])
  criterion(
    `${id} runs once the values are set`,
    () => rows().some((e) => e.id === id && e.state === 'running'),
    () => JSON.stringify(rows())
  );

for (const [surface, file] of Object.entries(SURFACES))
  criterion(`nickname is ann in ${surface}`, () => json(file)?.nick === 'ann', show(file));

for (const file of ['cli-recent.out', 'mcp-recent.out'])
  criterion(
    `neighbor sees its token as a boolean (${file})`,
    () => json(file)?.hasToken === true,
    show(file)
  );

for (const [surface, file] of Object.entries(REPORTS)) {
  const r = () => json(file);
  criterion(
    `visitor ${surface} sees the greeting hello`,
    () => r()?.greeting === 'hello',
    show(file)
  );
  criterion(
    `visitor ${surface} sees the token length`,
    () => r()?.tokenLength === TOKEN.length,
    show(file)
  );
  criterion(
    `visitor ${surface} sees the neighbor's note`,
    () => r()?.notes.some((n) => n.body === 'hello from ann'),
    show(file)
  );
  criterion(`visitor ${surface} journalWrite ok`, () => r()?.journalWrite === 'ok', show(file));
  criterion(
    `visitor ${surface} notesWrite refused with a named code (${r()?.notesWrite})`,
    () => named(r()?.notesWrite),
    show(file)
  );
  criterion(
    `visitor ${surface} schemaChange refused with a named code (${r()?.schemaChange})`,
    () => named(r()?.schemaChange),
    show(file)
  );
}

for (const [surface, file] of Object.entries(FORBIDDEN))
  for (const key of ['pageSize', 'privateKey', 'database'])
    criterion(
      `visitor ${surface} forbidden ${key} refused UNDECLARED`,
      () => json(file)?.[key] === 'UNDECLARED',
      show(file)
    );

// Every file under out/ and the config folder but the secret stores themselves.
const files = (dir) =>
  readdirSync(dir, { recursive: true })
    .map((f) => join(dir, String(f)))
    .filter((f) => statSync(f).isFile() && !/secrets\.json$|\/secrets\//.test(f));
const leaks = () =>
  [...files(OUT), ...files(CONFIG)].filter((f) => {
    const body = readFileSync(f, 'latin1');
    return body.includes(TOKEN) || body.includes(KEY);
  });
const logged = () => files(join(CONFIG, 'logs')).some((f) => statSync(f).size > 0);
criterion(
  'no secret value in any output, log or data file (a daemon log is there)',
  () => logged() && leaks().length === 0,
  () => leaks().join(', ') || 'no log file under config/logs'
);

const visitorRow = () => json('dropped.health')?.extensions?.find((e) => e.id === 'visitor');
criterion(
  'after neighbor drops share on greeting, visitor is failed with the reason',
  () =>
    ran('reload') &&
    visitorRow()?.state === 'failed' &&
    /neighbor\.greeting/.test(JSON.stringify(visitorRow())),
  () => JSON.stringify(visitorRow() ?? text('reload.out'))
);

const failed = results.filter((ok) => !ok).length;
console.log(
  failed ? `FAIL ${failed} of ${results.length} criteria` : `PASS all ${results.length} criteria`
);
process.exitCode = failed ? 1 : 0;
