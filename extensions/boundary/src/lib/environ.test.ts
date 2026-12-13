import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { environ, taskId } from './environ.js';

describe('environ', () => {
  it.skipIf(!existsSync('/proc/self/environ'))(
    'reads the env names of this process and a task id',
    async () => {
      const env = await environ();
      expect(env?.has('PATH')).toBe(true);
      expect(await taskId()).not.toBe('');
    }
  );
});
