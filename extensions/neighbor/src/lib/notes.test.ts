import { SharedError } from '@agentage/extension';
import { describe, expect, it } from 'vitest';
import { orEmpty } from './notes.js';

const throws = (err: unknown) => () => {
  throw err;
};

describe('orEmpty', () => {
  it('reads NO_VALUE as empty text and passes a value through', () => {
    expect(orEmpty(throws(new SharedError('NO_VALUE', 'unset')))).toBe('');
    expect(orEmpty(() => 'ann')).toBe('ann');
  });

  it('lets any other error through', () => {
    expect(() => orEmpty(throws(new SharedError('UNDECLARED', 'no')))).toThrow('no');
    expect(() => orEmpty(throws('text'))).toThrow();
  });
});
