import { type PartResult, type Result } from '../lib/jobs.js';
import { connectTry, fetchTry, proxyTry, type Proxy, type Try } from './net.js';

// The one granted egress name (manifest parts.worker.egress), a name not granted, a public address.
const GRANTED = 'https://api.github.com/zen';
const NOT_GRANTED = 'https://example.com/';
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

export const checkNotGranted = async (): Promise<Result> => refused(await fetchTry(NOT_GRANTED));

export const checkIpLiteral = async (): Promise<Result> =>
  refused(await fetchTry(`https://${PUBLIC_IP}/`));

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
