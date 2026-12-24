import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { isCurrent, PAGE, render } from './extensions-reference.mjs';

const put = (root, path, value) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), typeof value === 'string' ? value : JSON.stringify(value));
};

const fixture = () => {
  const root = mkdtempSync(join(tmpdir(), 'ref-'));
  put(root, 'extensions/a/package.json', {
    agentage: {
      id: 'a',
      parts: { api: true, store: 'postgres' },
      databases: { notes: {}, state: { type: 'git' } },
      settings: { cap: { type: 'integer' } },
      secrets: ['plain', { name: 'keyed' }],
    },
  });
  put(root, 'extensions/a/openapi.json', {
    security: [{ pat: ['a:admin'] }],
    paths: {
      '/api/a': {
        get: { security: [{}, { pat: ['a:read'] }] },
        post: { security: [{ pat: ['a:write'] }] },
        delete: { security: [] },
        put: {},
      },
    },
  });
  put(root, 'extensions/a/a.mcpc.json', { tools: [{ name: 'a_search' }] });
  put(root, 'extensions/b/package.json', { agentage: { id: 'b', parts: { cli: true } } });
  return root;
};

test('the page holds routes, scopes, tools, settings, secret names and databases', () => {
  const root = fixture();
  const page = render(root);
  for (const text of [
    '| `GET /api/a` | `a:read` or no token |',
    '| `POST /api/a` | `a:write` |',
    '| `DELETE /api/a` | no scope |',
    '| `PUT /api/a` | `a:admin` |',
    'Routes: none',
    'MCP tools: `a_search`',
    'Settings keys: `cap`',
    'Secret names: `plain`, `keyed`',
    'Databases: `store (postgres)`, `notes (sqlite)`, `state (git)`',
  ])
    assert.ok(page.includes(text), text);
  rmSync(root, { recursive: true });
});

test('the check refuses a missing or changed page', () => {
  const root = fixture();
  assert.equal(isCurrent(root), false);
  put(root, PAGE, render(root));
  assert.equal(isCurrent(root), true);
  put(root, 'extensions/a/a.mcpc.json', { tools: [{ name: 'a_read' }] });
  assert.equal(isCurrent(root), false);
  rmSync(root, { recursive: true });
});
