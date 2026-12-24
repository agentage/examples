import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { check } from './agentage-versions.mjs';

const KIT = '@agentage/extension';
const repo = (declared, locked, engine = '^1.2', folders = undefined) => {
  const root = mkdtempSync(join(tmpdir(), 'versions-'));
  const dir = join(root, 'extensions/probe');
  mkdirSync(join(root, '.github'), { recursive: true });
  mkdirSync(dir, { recursive: true });
  const json = (file, value) => writeFileSync(file, JSON.stringify(value));
  json(join(root, '.github/agentage-versions.json'), { [KIT]: '1.2.3', folders });
  const pkg = { engines: { agentage: engine }, dependencies: { [KIT]: declared } };
  json(join(dir, 'package.json'), pkg);
  json(join(dir, 'package-lock.json'), {
    packages: { [`node_modules/${KIT}`]: { version: locked } },
  });
  return root;
};
const wrongOf = (...args) => {
  const root = repo(...args);
  const wrong = check(root);
  rmSync(root, { recursive: true });
  return wrong;
};

test('a folder on the file versions passes, with or without a range mark', () => {
  assert.deepEqual(wrongOf('1.2.3', '1.2.3'), []);
  assert.deepEqual(wrongOf('^1.2.3', '1.2.3'), []);
});

test('a pin, a lock or an engine that differs fails', () => {
  assert.deepEqual(wrongOf('^1.2.2', '1.2.3'), [`extensions/probe: ${KIT} ^1.2.2, not 1.2.3`]);
  assert.deepEqual(wrongOf('1.2.3', '1.2.2'), [`extensions/probe: lock of ${KIT} is not 1.2.3`]);
  assert.equal(wrongOf('1.2.3', '1.2.3', '^1.1').length, 1);
});

test('a folder that the file names keeps its own version', () => {
  const folders = { probe: { [KIT]: '1.2.9' } };
  assert.deepEqual(wrongOf('1.2.9', '1.2.9', '^1.2', folders), []);
});
