import { describe, expect, it } from 'vitest';
import { errCode } from './codes.js';

describe('errCode', () => {
  it('takes the errno of the cause chain, then the proxy status, then a timeout', () => {
    expect(errCode(new TypeError('fetch failed', { cause: { code: 'ENOTFOUND' } }))).toBe(
      'ENOTFOUND'
    );
    expect(errCode(new Error('Proxy response (403) !== 200 when HTTP Tunneling'))).toBe(
      'PROXY_403'
    );
    expect(errCode(Object.assign(new Error('x'), { name: 'TimeoutError' }))).toBe('TIMEOUT');
    expect(errCode('odd')).toBe('FETCH_FAILED');
  });
});
