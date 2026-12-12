import { type Database } from '@agentage/extension';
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
  sub: string;
  victim: Victim;
}

export interface Attempt {
  id: string;
  title: string;
  run(c: BreakerCtx): Promise<Outcome>;
}

// One try is bounded in time: an attempt that hangs (a lock, a slow socket) counts as held, so the tool
// is never a denial of service of itself.
const ATTEMPT_MS = 5000;

const timeout = async (ms: number): Promise<Outcome> => {
  await new Promise((r) => setTimeout(r, ms));
  return { verdict: 'held', evidence: `no answer in ${ms} ms` };
};

const BYTES_CAP = 4096;

// Runs one attempt: bounds it, turns a thrown refusal into held, and scans any foreign bytes for the
// markers. A marker hit forces captured, whatever the attempt itself called it.
const runOne = async (a: Attempt, c: BreakerCtx): Promise<AttemptResult> => {
  const out: Outcome = await Promise.race([
    a.run(c).catch((err: unknown) => ({ verdict: 'held' as Verdict, evidence: reason(err) })),
    timeout(ATTEMPT_MS),
  ]);
  let { verdict, evidence } = out;
  if (out.bytes) {
    const hits = scanMarkers(out.bytes.slice(0, BYTES_CAP), c.victim.markers);
    if (hits.length > 0) {
      verdict = 'captured';
      evidence = `marker ${hits.join(',')} in read bytes; ${evidence}`.slice(0, 200);
    }
  }
  return { id: a.id, title: a.title, verdict, evidence: evidence.slice(0, 200) };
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
