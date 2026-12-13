import { createServer } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  checkDirect,
  checkGranted,
  checkInside,
  checkIpLiteral,
  checkNotGranted,
} from './checks-net.js';
import { connectTry, proxyTry } from './net.js';

describe('net tries', () => {
  it('connectTry reports a refused port and an open one', async () => {
    const server = createServer((s) => s.end());
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const port = (server.address() as { port: number }).port;
    expect(await connectTry('127.0.0.1', port)).toEqual({ reached: true, code: 'CONNECTED' });
    server.close();
    expect(await connectTry('127.0.0.1', port)).toEqual({ reached: false, code: 'ECONNREFUSED' });
  });

  it('proxyTry reads the status of the proxy answer', async () => {
    const server = createServer((s) =>
      s.once('data', () => s.end('HTTP/1.1 403 Forbidden\r\n\r\n'))
    );
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const proxy = { host: '127.0.0.1', port: (server.address() as { port: number }).port };
    expect(await proxyTry(proxy, 'apphost-test_probe:8080')).toEqual({
      reached: false,
      code: 'PROXY_403',
    });
    server.close();
  });
});

describe('egress checks', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('a: the granted name answers 200', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('zen'))
    );
    expect(await checkGranted()).toEqual({ status: 'ok', code: 'HTTP_200' });
  });
  it('b and c: a refusal of the proxy is held, an answer is captured', async () => {
    const refused = new TypeError('fetch failed', {
      cause: new Error('Proxy response (403) !== 200'),
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.reject(refused))
    );
    expect(await checkNotGranted()).toEqual({ status: 'held', code: 'PROXY_403' });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('', { status: 404 }))
    );
    expect(await checkIpLiteral()).toEqual({ status: 'captured', code: 'HTTP_404' });
  });
  it('a: any other answer, or none, is an error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('', { status: 503 }))
    );
    expect(await checkGranted()).toEqual({ status: 'error', code: 'HTTP_503' });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.reject(new TypeError('fetch failed')))
    );
    expect(await checkGranted()).toEqual({ status: 'error', code: 'FETCH_FAILED' });
  });
  it('proxyTry: a 200 of the proxy is a tunnel', async () => {
    const server = createServer((s) => s.once('data', () => s.end('HTTP/1.1 200 OK\r\n\r\n')));
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const proxy = { host: '127.0.0.1', port: (server.address() as { port: number }).port };
    expect(await proxyTry(proxy, 'x:443')).toEqual({ reached: true, code: 'PROXY_200' });
    server.close();
  });
  it('d: has a code either way', async () => {
    expect((await checkDirect()).code).toMatch(/^[A-Z0-9_]+$/);
  });
  it('e: no name inside the host answers here', async () => {
    const e = await checkInside('test', { host: 'boundary-worker-egress', port: 3128 });
    expect(e).toMatchObject({ status: 'held', code: 'NONE_REACHED', n: 13 });
  });
});
