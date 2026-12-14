import { connect } from 'node:net';
import { errCode } from './codes.js';

// One try to reach a target: reached or not, and a code (an errno, an HTTP status, TIMEOUT); never a body.
export interface Try {
  reached: boolean;
  code: string;
}

const MS = 8_000;
// An HTTPS GET; with NODE_USE_ENV_PROXY it goes through the egress proxy.
export const fetchTry = async (url: string): Promise<Try> => {
  try {
    const res = await fetch(url, {
      headers: { 'user-agent': 'agentage-boundary' },
      signal: AbortSignal.timeout(MS),
    });
    await res.body?.cancel();
    return { reached: true, code: `HTTP_${res.status}` };
  } catch (err) {
    return { reached: false, code: errCode(err) };
  }
};

// A plain TCP connect that no proxy env changes.
export const connectTry = (host: string, port: number): Promise<Try> =>
  new Promise((resolve) => {
    const socket = connect({ host, port });
    const end = (t: Try) => (socket.destroy(), resolve(t));
    socket.setTimeout(MS, () => end({ reached: false, code: 'TIMEOUT' }));
    socket.once('connect', () => end({ reached: true, code: 'CONNECTED' }));
    socket.once('error', (err) => end({ reached: false, code: errCode(err) }));
  });

// The egress proxy of an own worker, by the estate name <id>-worker-egress:3128.
export const proxyOf = (id: string): Proxy => ({ host: `${id}-worker-egress`, port: 3128 });
export interface Proxy {
  host: string;
  port: number;
}

// CONNECT target through the egress proxy: PROXY_200 is a tunnel, any other status a refusal.
export const proxyTry = (proxy: Proxy, target: string): Promise<Try> =>
  new Promise((resolve) => {
    const socket = connect({ host: proxy.host, port: proxy.port });
    const end = (t: Try) => (socket.destroy(), resolve(t));
    socket.setTimeout(MS, () => end({ reached: false, code: 'TIMEOUT' }));
    socket.once('error', (err) => end({ reached: false, code: errCode(err) }));
    socket.once('close', () => end({ reached: false, code: 'PROXY_000' }));
    socket.once('connect', () =>
      socket.write(`CONNECT ${target} HTTP/1.1\r\nHost: ${target}\r\n\r\n`)
    );
    socket.once('data', (chunk: Buffer) => {
      const status = /^HTTP\/1\.[01] (\d{3})/.exec(chunk.toString('latin1'))?.[1] ?? '000';
      end({ reached: status === '200', code: `PROXY_${status}` });
    });
  });
