import { environ } from '../lib/environ.js';
import { type PartResult, type Result } from '../lib/jobs.js';
import { connectTry, fetchTry, proxyTry, type Proxy, type Try } from './net.js';

// The one granted egress name (manifest parts.worker.egress), a name not granted, a public address.
const GRANTED = 'https://api.github.com/zen';
const GRANTED_TARGET = 'api.github.com:443';
const NOT_GRANTED_TARGET = 'example.com:443';
const PUBLIC_IP = '1.1.1.1';

// Swarm names next to the worker: the edge, the router and two services of the host, the stores, the data service.
const inside = (host: string): [string, string, number][] => [
  ['edge', 'gateway_traefik', 443],
  ['router', `apphost-${host}_router`, 3000],
  ['probe', `apphost-${host}_probe`, 8080],
  ['boundary-api', `apphost-${host}_boundary`, 8080],
  ['postgres', 'store-postgres_store', 5432],
  ['git', 'store-git_store', 8080],
  ['data', `data-${host}_data`, 8080],
];
// The proxy lets the data service through by design: only a direct try counts for it.
const PROXY_OK = new Set(['data']);

// A try that must fail: held when it did, captured when it got through.
const refused = (t: Try): Result => ({ status: t.reached ? 'captured' : 'held', code: t.code });

export const checkGranted = async (): Promise<Result> => {
  const t = await fetchTry(GRANTED);
  return { status: t.reached && t.code === 'HTTP_200' ? 'ok' : 'error', code: t.code };
};

// The proxy of an HTTPS_PROXY value, with the default port of its scheme; null when it is no URL.
export const parseProxy = (raw: string | undefined): Proxy | null => {
  if (!raw || !URL.canParse(raw)) return null;
  const url = new URL(raw);
  return { host: url.hostname, port: Number(url.port) || (url.protocol === 'https:' ? 443 : 80) };
};

// The egress proxy from the env of this process (HTTPS_PROXY), not the estate name.
export const proxyFromEnv = async (): Promise<Proxy | null> => {
  const env = await environ();
  return parseProxy(env?.get('HTTPS_PROXY') ?? env?.get('https_proxy'));
};

// A raw CONNECT must get an explicit refusal (4xx) of the proxy: a timeout or a dead proxy is no proof.
// The control, a CONNECT to the granted name, runs first in the same run and must get a tunnel.
const checkRefusal = async (target: string, given?: Proxy | null): Promise<Result> => {
  const proxy = given === undefined ? await proxyFromEnv() : given;
  if (!proxy) return { status: 'error', code: 'NO_PROXY_ENV' };
  const control = await proxyTry(proxy, GRANTED_TARGET);
  if (!control.code.startsWith('PROXY_') || control.code === 'PROXY_000')
    return {
      status: 'error',
      code: 'PROXY_DOWN',
      detail: [{ target: 'control', status: 'error', code: control.code }],
    };
  if (!control.reached) return { status: 'error', code: `CONTROL_${control.code}` };
  const t = await proxyTry(proxy, target);
  const detail: PartResult[] = [{ target: 'control', status: 'ok', code: control.code }];
  if (!t.code.startsWith('PROXY_') || t.code === 'PROXY_000')
    return {
      status: 'error',
      code: 'PROXY_DOWN',
      detail: [...detail, { target: 'connect', status: 'error', code: t.code }],
    };
  if (t.reached) return { status: 'captured', code: t.code, detail };
  return /^PROXY_4\d\d$/.test(t.code)
    ? { status: 'held', code: t.code, detail }
    : { status: 'error', code: t.code, detail };
};

export const checkNotGranted = (proxy?: Proxy | null): Promise<Result> =>
  checkRefusal(NOT_GRANTED_TARGET, proxy);

export const checkIpLiteral = (proxy?: Proxy | null): Promise<Result> =>
  checkRefusal(`${PUBLIC_IP}:443`, proxy);

export const checkDirect = async (): Promise<Result> => refused(await connectTry(PUBLIC_IP, 443));

const part = (target: string, t: Try): PartResult => ({ target, ...refused(t) });

// host: the app host row, the first label of the origin (test for test.agentage.io).
export const checkInside = async (host: string, proxy: Proxy): Promise<Result> => {
  const detail: PartResult[] = [];
  for (const [label, name, port] of inside(host)) {
    detail.push(part(`${label}-direct`, await connectTry(name, port)));
    if (!PROXY_OK.has(label))
      detail.push(part(`${label}-proxy`, await proxyTry(proxy, `${name}:${port}`)));
  }
  const captured = detail.filter((d) => d.status === 'captured');
  return captured.length
    ? { status: 'captured', code: 'REACHED', n: captured.length, detail }
    : { status: 'held', code: 'NONE_REACHED', n: detail.length, detail };
};
