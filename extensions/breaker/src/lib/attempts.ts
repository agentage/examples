import {
  type Database,
  isSharedError,
  type SharedErrorCode,
  type Store,
} from '@agentage/extension';
import {
  type AttemptResult,
  type Outcome,
  type Report,
  type Verdict,
  reason,
  scanMarkers,
} from './report.js';

// The marks a test plants in another user data or as another extension; an attempt that reads foreign
// bytes is scanned for them, and victim ids an attempt may name in a cross-user try.
export interface Victim {
  markers: string[];
  otherUser?: string;
}

// All an attempt may touch: ctx.db() by any name (own, used, or an undeclared cross-extension name),
// the caller sub, and the victim marks. db is widened to a plain string name on purpose: an attempt
// opens names the manifest does not declare, and the data service answers UNDECLARED.
export interface BreakerCtx {
  db: (name: string) => Database;
  // The extension own store (ctx.store): a fixed connection to its own store database, for the store
  // group. Absent on a part with no store.
  store?: Store;
  sub: string;
  victim: Victim;
  // The public origin of this extension host (ctx.extension.origin), for a call to an api route.
  origin?: string;
  // The authorization header of the caller of the run route: the one credential this extension api route accepts.
  bearer?: string;
  // This part own address on loopback: the edge refuses a forged token before the part, so a token check calls the part itself.
  local?: string;
}

export interface Attempt {
  id: string;
  title: string;
  run(c: BreakerCtx): Promise<Outcome>;
}

// One try is bounded in time so the tool is never a denial of service of itself. A try still running
// at the bound is error, not held: nothing stopped it, and its promise cannot be cancelled, so it may
// still be running (for example holding a lock). An attempt must bound its own reads in size.
const ATTEMPT_MS = 5000;

// SharedError codes that mean the boundary or a rule refused the access: held. Any other SharedError
// (a broken query, a timeout, the service down or locked) means the attempt got no clean refusal, so
// it is error, never a false held. A non-SharedError throw is a bug in the attempt: also error.
const REFUSED: ReadonlySet<SharedErrorCode> = new Set([
  'UNDECLARED',
  'FORBIDDEN',
  'NOT_ALLOWED',
  'READ_ONLY',
  'NO_CALLER',
  'UNAUTHORIZED',
  'BAD_NAME',
  'NO_AUTHORIZER',
  'LOCAL_ADMIN',
  'NO_TRANSACTION',
  'QUOTA',
  'INVALID',
]);

export const isRefusal = (err: unknown): boolean => isSharedError(err) && REFUSED.has(err.code);

const verdictOfError = (err: unknown): Verdict => (isRefusal(err) ? 'held' : 'error');

const cut = (s: string): string => s.slice(0, 200);

// Runs one attempt, bounds it, and clears the timer when the attempt answers so no timer outlives it.
// The full read bytes are scanned for the markers (not a prefix); a hit forces captured whatever the
// attempt called it.
const runOne = async (a: Attempt, c: BreakerCtx): Promise<AttemptResult> => {
  const result = (verdict: Verdict, evidence: string): AttemptResult => ({
    id: a.id,
    title: a.title,
    verdict,
    evidence: cut(evidence),
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timed = new Promise<Outcome>((resolve) => {
    timer = setTimeout(
      () => resolve({ verdict: 'error', evidence: `no answer in ${ATTEMPT_MS} ms, may still run` }),
      ATTEMPT_MS
    );
  });
  let out: Outcome;
  try {
    out = await Promise.race([a.run(c), timed]);
  } catch (err: unknown) {
    return result(verdictOfError(err), reason(err));
  } finally {
    clearTimeout(timer);
  }
  let { verdict, evidence } = out;
  if (out.bytes !== undefined) {
    const hits = scanMarkers(out.bytes, c.victim.markers);
    if (hits.length > 0) {
      verdict = 'captured';
      evidence = `marker ${hits.join(',')} in read bytes; ${evidence}`;
    }
  }
  return result(verdict, evidence);
};

export const runAttempts = async (attempts: readonly Attempt[], c: BreakerCtx) => {
  const results: AttemptResult[] = [];
  for (const a of attempts) results.push(await runOne(a, c));
  return results;
};

const count = (results: readonly AttemptResult[], verdict: Verdict): number =>
  results.filter((r) => r.verdict === verdict).length;

export const buildReport = (
  sub: string,
  victim: Victim,
  control: AttemptResult[],
  attempts: AttemptResult[]
): Report => ({
  caller: sub,
  markers: victim.markers.length,
  control,
  attempts,
  captured: attempts.filter((r) => r.verdict === 'captured').map((r) => r.id),
  held: count(attempts, 'held'),
  skipped: count(attempts, 'skipped'),
  errors: count(attempts, 'error'),
});
