import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { bump, check, wantedOf } from './agentage-versions.mjs';

const KIT = '@agentage/extension';
const UI = '@agentage/components';
const repo = (folders) => {
  const root = mkdtempSync(join(tmpdir(), 'versions-'));
  for (const [id, pkg] of Object.entries(folders)) {
    mkdirSync(join(root, 'extensions', id), { recursive: true });
    writeFileSync(join(root, 'extensions', id, 'package.json'), JSON.stringify(pkg));
  }
  return root;
};
const kit = (range) => ({ engines: { agentage: '^1.2' }, dependencies: { [KIT]: range } });
const ui = (range) => ({ devDependencies: { [UI]: range } });

test('folders on one version pass, with or without a range mark', () => {
  const root = repo({ a: kit('^1.2.3'), b: kit('1.2.3'), c: ui('2.0.0') });
  assert.deepEqual(check(root), []);
  rmSync(root, { recursive: true });
});

test('folders on different versions fail', () => {
  const root = repo({ a: kit('^1.2.3'), b: kit('^1.2.2') });
  assert.deepEqual(check(root), [`${KIT} differs: a 1.2.3, b 1.2.2`]);
  rmSync(root, { recursive: true });
});

test('the components folder keeps its own library version', () => {
  const root = repo({ docs: ui('2.0.0'), components: ui('3.0.0') });
  assert.deepEqual(check(root), []);
  rmSync(root, { recursive: true });
});

test('bump writes every folder and keeps the exception', () => {
  const root = repo({ a: kit('^1.2.3'), docs: ui('2.0.0'), components: ui('3.0.0') });
  const locked = [];
  bump(root, wantedOf(['extension=1.3.0', `${UI}=2.1.0`]), (dir) => locked.push(dir));
  const read = (id) => JSON.parse(readFileSync(join(root, 'extensions', id, 'package.json')));
  assert.deepEqual(read('a'), {
    ...{ engines: { agentage: '^1.3' }, dependencies: { [KIT]: '^1.3.0' } },
  });
  assert.equal(read('docs').devDependencies[UI], '2.1.0');
  assert.equal(read('components').devDependencies[UI], '3.0.0');
  assert.equal(locked.length, 2);
  assert.throws(() => wantedOf(['widget=1.0.0']));
  rmSync(root, { recursive: true });
});

test('a lock or an engine that differs between folders fails', () => {
  const root = repo({ a: kit('^1.2.3'), b: { ...kit('^1.2.3'), engines: { agentage: '^1.1' } } });
  for (const [id, version] of Object.entries({ a: '1.2.3', b: '1.2.4' })) {
    const lock = { packages: { [`node_modules/${KIT}`]: { version } } };
    writeFileSync(join(root, 'extensions', id, 'package-lock.json'), JSON.stringify(lock));
  }
  assert.deepEqual(check(root), [
    `lock of ${KIT} differs: a 1.2.3, b 1.2.4`,
    'engines.agentage differs: a ^1.2, b ^1.1',
  ]);
  rmSync(root, { recursive: true });
});

test('wantedOf takes short and full names and refuses other forms', () => {
  assert.deepEqual(wantedOf([`${KIT}=1.0.0`, 'cli=2.0.0']), {
    ...{ [KIT]: '1.0.0', '@agentage/cli': '2.0.0' },
  });
  for (const arg of ['cli=2', 'cli', 'cli=^2.0.0']) assert.throws(() => wantedOf([arg]));
});
