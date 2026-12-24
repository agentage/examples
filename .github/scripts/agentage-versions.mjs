#!/usr/bin/env node
// Writes .github/agentage-versions.json into every extension package and lock; --check only compares.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const FIELDS = ['dependencies', 'devDependencies'];
// "folders" holds what one folder pins differently, on purpose.
const wantedOf = (root, dir) => {
  const { folders = {}, ...all } = read(join(root, '.github/agentage-versions.json'));
  return { ...all, ...folders[basename(dir)] };
};
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
// The range mark of the old pin stays; "$name" overrides have no digits and are left alone.
const pin = (old, version) => old.replace(/\d.*$/, version);
const engineOf = (version) => `^${version.split('.').slice(0, 2).join('.')}`;

const pinDependencies = (pkg, versions) => {
  const wrong = [];
  for (const field of FIELDS)
    for (const [name, version] of Object.entries(versions)) {
      const old = pkg[field]?.[name];
      if (old === undefined || pin(old, version) === old) continue;
      wrong.push(`${name} ${old}, not ${version}`);
      pkg[field][name] = pin(old, version);
    }
  return wrong;
};

const pinEngine = (pkg, versions) => {
  const old = pkg.engines?.agentage;
  const next = engineOf(versions['@agentage/extension']);
  if (!old || old === next) return [];
  pkg.engines.agentage = next;
  return [`engines.agentage ${old}, not ${next}`];
};

const staleLock = (dir, pkg, versions) => {
  const { packages = {} } = read(join(dir, 'package-lock.json'));
  return Object.entries(versions)
    .filter(([name]) => FIELDS.some((field) => pkg[field]?.[name] !== undefined))
    .filter(([name, version]) => packages[`node_modules/${name}`]?.version !== version)
    .map(([name, version]) => `lock of ${name} is not ${version}`);
};

const foldersOf = (root) =>
  readdirSync(join(root, 'extensions'))
    .map((id) => join(root, 'extensions', id))
    .filter((dir) => existsSync(join(dir, 'package.json')));

const install = (dir) =>
  execFileSync('npm', ['install', '--package-lock-only', '--ignore-scripts', '--no-audit'], {
    cwd: dir,
    stdio: 'inherit',
  });

const sync = (dir, versions) => {
  const file = join(dir, 'package.json');
  const pkg = read(file);
  const changed = [...pinDependencies(pkg, versions), ...pinEngine(pkg, versions)];
  if (changed.length) writeFileSync(file, `${JSON.stringify(pkg, null, 2)}\n`);
  if (changed.length || staleLock(dir, pkg, versions).length) install(dir);
};

export const check = (root) => {
  return foldersOf(root).flatMap((dir) => {
    const versions = wantedOf(root, dir);
    const pkg = read(join(dir, 'package.json'));
    const wrong = [
      ...pinDependencies(structuredClone(pkg), versions),
      ...pinEngine(structuredClone(pkg), versions),
      ...staleLock(dir, pkg, versions),
    ];
    return wrong.map((line) => `${dir.slice(root.length + 1)}: ${line}`);
  });
};

const main = () => {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
  if (!process.argv.includes('--check')) {
    foldersOf(root).forEach((dir) => sync(dir, wantedOf(root, dir)));
  }
  const wrong = check(root);
  wrong.forEach((line) => console.error(line));
  process.exitCode = wrong.length ? 1 : 0;
};

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
