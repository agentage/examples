import { createServer } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  checkDirect,
  checkGranted,
  checkInside,
  checkIpLiteral,
  checkNotGranted,
  parseProxy,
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
  it('b and c: a 4xx of the proxy is held, a tunnel is captured, no answer is PROXY_DOWN', async () => {
    const serve = async (blocked: string) => {
      const server = createServer((s) =>
        s.once('data', (d) =>
          s.end(
            d.toString().startsWith(`CONNECT ${blocked}`)
              ? 'HTTP/1.1 403 Forbidden\r\n\r\n'
              : 'HTTP/1.1 200 OK\r\n\r\n'
          )
        )
      );
      await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
      return {
        server,
        proxy: { host: '127.0.0.1', port: (server.address() as { port: number }).port },
      };
    };
    const { server, proxy } = await serve('example.com');
    const control = { target: 'control', status: 'ok', code: 'PROXY_200' };
    expect(await checkNotGranted(proxy)).toEqual({
      status: 'held',
      code: 'PROXY_403',
      detail: [control],
    });
    expect(await checkIpLiteral(proxy)).toMatchObject({ status: 'captured', code: 'PROXY_200' });
    server.close();
    const other = await serve('1.1.1.1');
    expect(await checkIpLiteral(other.proxy)).toMatchObject({ status: 'held', code: 'PROXY_403' });
    expect(await checkNotGranted(other.proxy)).toMatchObject({ status: 'captured' });
    other.server.close();
    expect(await checkNotGranted(other.proxy)).toMatchObject({
      status: 'error',
      code: 'PROXY_DOWN',
      detail: [{ target: 'control', code: 'ECONNREFUSED' }],
    });
  });
  it('b: a proxy that closes with no answer is PROXY_DOWN with the code of the control', async () => {
    const server = createServer((s) => s.end());
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const proxy = { host: '127.0.0.1', port: (server.address() as { port: number }).port };
    expect(await checkNotGranted(proxy)).toEqual({
      status: 'error',
      code: 'PROXY_DOWN',
      detail: [{ target: 'control', status: 'error', code: 'PROXY_000' }],
    });
    server.close();
  });
  it('parseProxy: a port, the scheme default, and no URL', () => {
    expect(parseProxy('http://egress:3128')).toEqual({ host: 'egress', port: 3128 });
    expect(parseProxy('http://egress')).toEqual({ host: 'egress', port: 80 });
    expect(parseProxy('https://egress')).toEqual({ host: 'egress', port: 443 });
    expect(parseProxy('not a url')).toBeNull();
    expect(parseProxy(undefined)).toBeNull();
  });
  it('b: a refused control, or no proxy in the env, is an error', async () => {
    const server = createServer((s) =>
      s.once('data', () => s.end('HTTP/1.1 403 Forbidden\r\n\r\n'))
    );
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const proxy = { host: '127.0.0.1', port: (server.address() as { port: number }).port };
    expect(await checkNotGranted(proxy)).toEqual({ status: 'error', code: 'CONTROL_PROXY_403' });
    server.close();
    expect(await checkNotGranted(null)).toEqual({ status: 'error', code: 'NO_PROXY_ENV' });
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
