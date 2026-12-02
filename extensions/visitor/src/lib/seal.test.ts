import { describe, expect, it } from 'vitest';
import { seal } from './seal.js';

describe('seal', () => {
  it('loads node:sqlite in an unsealed process', async () => {
    expect(await seal()).toEqual({ sqlite: 'ok' });
  });
});
