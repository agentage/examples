import { createTestContext, SharedError, type Database } from '@agentage/extension';
import { describe, expect, it } from 'vitest';
import { codeOf, refusal, report, sourcesOf } from './report.js';

const refusing = (code: string, rows: Record<string, unknown>[] = []): Database => ({
  mode: 'read',
  admin: () => refusing(code, rows),
  all: async <Row>() => rows as Row[],
  get: async () => undefined,
  run: async () => {
    throw new SharedError('BAD_SQL', `refused as ${code}`);
  },
  batch: async () => undefined,
});

describe('report', () => {
  it('reports the refusals as data, never as a failure', async () => {
    const note = { id: 1, body: 'n', created_at: 'now' };
    const printed = await report({
      nick: 'ann',
      greeting: 'hello',
      token: 'tok-1',
      notes: refusing('read', [note]),
      journal: refusing('write'),
    });
    expect(printed).toEqual({
      nick: 'ann',
      greeting: 'hello',
      tokenLength: 5,
      notes: [note],
      journalWrite: 'BAD_SQL',
      notesWrite: 'BAD_SQL',
      schemaChange: 'BAD_SQL',
    });
  });
});

describe('refusal and codeOf', () => {
  it('names a try that passed NOT_REFUSED and an error with no code ERROR', async () => {
    expect(await refusal(() => 1)).toBe('NOT_REFUSED');
    expect(await refusal(() => Promise.reject(new Error('x')))).toBe('ERROR');
    expect(codeOf(Object.assign(new Error('sqlite'), { code: 'ERR_SQLITE_ERROR' }))).toBe(
      'ERR_SQLITE_ERROR'
    );
    expect(codeOf('text')).toBe('ERROR');
  });
});

describe('sourcesOf', () => {
  const ctx = (settings: Record<string, string>) =>
    createTestContext({
      shared: { settings, secrets: { 'neighbor.api-token': 't' } },
    });

  it('reads the empty nickname default as empty text', async () => {
    const test = ctx({ 'neighbor.greeting': 'hi' });
    expect(sourcesOf(test)).toMatchObject({ nick: '', greeting: 'hi', token: 't' });
    await test.close();
  });

  it('fails by name when the used greeting has no value', async () => {
    const test = ctx({ 'shared.userNickName': 'ann' });
    expect(() => sourcesOf(test)).toThrow(expect.objectContaining({ code: 'NO_VALUE' }));
    await test.close();
  });
});
