#!/usr/bin/env node
// --check: the extension folders pin and lock one version each; name=version: bumps every folder at once.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PACKAGES = ['@agentage/extension', '@agentage/cli', '@agentage/components'];
// The folder extensions/components of repo web is the docs site of the library and shows a newer one, on purpose.
const APART = { components: '@agentage/components' };
const FIELDS = ['dependencies', 'devDependencies'];
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
// The range mark of the old pin stays.
const pin = (old, version) => old.replace(/\d.*$/, version);
const versionOf = (range) => range.replace(/^\D+/, '');

const foldersOf = (root) =>
  readdirSync(join(root, 'extensions'))
    .map((id) => join(root, 'extensions', id))
    .filter((dir) => existsSync(join(dir, 'package.json')))
    .sort();

const lockedOf = (dir, name) => {
  const file = join(dir, 'package-lock.json');
  return existsSync(file) ? read(file).packages?.[`node_modules/${name}`]?.version : undefined;
};
const declaredOf = (dir, name) => {
  const pkg = read(join(dir, 'package.json'));
  const range = FIELDS.map((field) => pkg[field]?.[name]).find(Boolean);
  return range && versionOf(range);
};
const engineOf = (dir) => read(join(dir, 'package.json')).engines?.agentage;

const differs = (what, folders, valueOf) => {
  const found = folders.flatMap((dir) => {
    const value = valueOf(dir);
    return value ? [{ folder: basename(dir), value }] : [];
  });
  if (new Set(found.map((f) => f.value)).size < 2) return [];
  return [`${what} differs: ${found.map((f) => `${f.folder} ${f.value}`).join(', ')}`];
};

// Folder against folder only, so one Dependabot pull request for all folders stays green.
export const check = (root) => [
  ...PACKAGES.flatMap((name) => {
    const folders = foldersOf(root).filter((dir) => APART[basename(dir)] !== name);
    return [
      ...differs(name, folders, (dir) => declaredOf(dir, name)),
      ...differs(`lock of ${name}`, folders, (dir) => declaredOf(dir, name) && lockedOf(dir, name)),
    ];
  }),
  ...differs('engines.agentage', foldersOf(root), engineOf),
];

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

const staleLock = (dir, wanted) =>
  Object.entries(wanted).some(
    ([name, version]) =>
      APART[basename(dir)] !== name && declaredOf(dir, name) && lockedOf(dir, name) !== version
  );

export const bump = (root, wanted, lock = install) => {
  for (const dir of foldersOf(root))
    if (bumpFolder(dir, wanted) || staleLock(dir, wanted)) lock(dir);
};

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
