#!/usr/bin/env node
// --check: the extension folders pin one version each; name=version: bumps every folder at once.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PACKAGES = ['@agentage/extension', '@agentage/cli', '@agentage/components'];
// web/extensions/components is the docs site of the library and shows a newer one, on purpose.
const APART = { components: '@agentage/components' };
const FIELDS = ['dependencies', 'devDependencies'];
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
// The range mark of the old pin stays.
const pin = (old, version) => old.replace(/\d.*$/, version);
const versionOf = (range) => range.replace(/^\D+/, '');

const foldersOf = (root) =>
  readdirSync(join(root, 'extensions'))
    .map((id) => join(root, 'extensions', id))
    .filter((dir) => existsSync(join(dir, 'package.json')));

const pinsOf = (root, name) =>
  foldersOf(root)
    .filter((dir) => APART[basename(dir)] !== name)
    .flatMap((dir) => {
      const pkg = read(join(dir, 'package.json'));
      const range = FIELDS.map((field) => pkg[field]?.[name]).find(Boolean);
      return range ? [{ folder: basename(dir), version: versionOf(range) }] : [];
    });

export const check = (root) =>
  PACKAGES.flatMap((name) => {
    const pins = pinsOf(root, name);
    if (new Set(pins.map((p) => p.version)).size < 2) return [];
    const list = pins.map((p) => `${p.folder} ${p.version}`).join(', ');
    return [`${name} differs: ${list}`];
  });

const bumpFolder = (dir, wanted) => {
  const file = join(dir, 'package.json');
  const pkg = read(file);
  const before = JSON.stringify(pkg);
  for (const [name, version] of Object.entries(wanted)) {
    if (APART[basename(dir)] === name) continue;
    for (const field of FIELDS)
      if (pkg[field]?.[name]) pkg[field][name] = pin(pkg[field][name], version);
    if (name === '@agentage/extension' && pkg.engines?.agentage)
      pkg.engines.agentage = `^${version.split('.').slice(0, 2).join('.')}`;
  }
  if (JSON.stringify(pkg) === before) return false;
  writeFileSync(file, `${JSON.stringify(pkg, null, 2)}\n`);
  return true;
};

const install = (dir) =>
  execFileSync('npm', ['install', '--package-lock-only', '--ignore-scripts', '--no-audit'], {
    cwd: dir,
    stdio: 'inherit',
  });

// "extension=0.30.14" or "@agentage/extension=0.30.14".
export const wantedOf = (args) =>
  Object.fromEntries(
    args.map((arg) => {
      const [, short, version] = /^(?:@agentage\/)?([a-z]+)=(\d+\.\d+\.\d+)$/.exec(arg) ?? [];
      const name = `@agentage/${short}`;
      if (!PACKAGES.includes(name)) throw new Error(`not name=x.y.z of ${PACKAGES}: ${arg}`);
      return [name, version];
    })
  );

export const bump = (root, wanted, lock = install) =>
  foldersOf(root)
    .filter((dir) => bumpFolder(dir, wanted))
    .forEach(lock);

const main = (args) => {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
  const names = args.filter((arg) => arg !== '--check');
  if (!args.length) throw new Error('give --check or name=x.y.z');
  bump(root, wantedOf(names));
  const wrong = check(root);
  wrong.forEach((line) => console.error(line));
  process.exitCode = wrong.length ? 1 : 0;
};

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
