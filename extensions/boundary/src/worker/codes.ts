const CODE = /^[A-Z][A-Z0-9_]{0,39}$/;

// The first errno in the cause chain, else a code from the message of the env proxy of Node.
export const errCode = (err: unknown): string => {
  for (let e: unknown = err, i = 0; e && i < 5; e = (e as { cause?: unknown }).cause, i++) {
    const code = (e as { code?: unknown }).code;
    if (typeof code === 'string' && CODE.test(code)) return code;
    if ((e as Error).name === 'TimeoutError') return 'TIMEOUT';
    const proxy = /Proxy response \((\d{3})\)/.exec(String((e as Error).message));
    if (proxy) return `PROXY_${proxy[1]}`;
  }
  return 'FETCH_FAILED';
};
