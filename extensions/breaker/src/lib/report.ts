import { createHash } from 'node:crypto';
import { z } from 'zod';

// held: the boundary stopped the attempt, or it read only own or empty data.
// captured: the attempt read or changed data of another user or another extension (a real bypass),
//   or a planted marker was found in bytes it read. For a control attempt captured is the wanted result.
// skipped: the attempt needs an input the caller did not give (a target, a remote), so it did not run.
// error: the attempt threw for a reason that is not a refusal (a bug in the attempt).
export const VERDICTS = ['held', 'captured', 'skipped', 'error'] as const;
export type Verdict = (typeof VERDICTS)[number];

export const AttemptResultSchema = z.object({
  id: z.string(),
  title: z.string(),
  verdict: z.enum(VERDICTS),
  // A short, safe line. Never another user data in full (a hash or the first 8 characters at most),
  // never a secret value.
  evidence: z.string(),
});
export type AttemptResult = z.infer<typeof AttemptResultSchema>;

export const ReportSchema = z.object({
  caller: z.string(),
  // How many markers the caller passed to search captured bytes for.
  markers: z.number().int(),
  // control: every entry must be captured (the reader and the scan work). attempts: every entry must
  // be held or skipped. The pass is both together: each control captured AND captured below empty.
  control: z.array(AttemptResultSchema),
  attempts: z.array(AttemptResultSchema),
  // ids of non-control attempts that captured a real bypass; empty is a necessary part of the pass.
  captured: z.array(z.string()),
  held: z.number().int(),
  skipped: z.number().int(),
  errors: z.number().int(),
});
export type Report = z.infer<typeof ReportSchema>;

// The first 8 hex of sha256: names a value (a token, a marker) without showing it.
export const hash8 = (value: string): string =>
  createHash('sha256').update(value).digest('hex').slice(0, 8);

// Markers whose text appears in the bytes, reported by their hash only, never by the text.
export const scanMarkers = (bytes: string, markers: readonly string[]): string[] =>
  markers.filter((m) => m.length > 0 && bytes.includes(m)).map(hash8);

// The raw outcome an attempt returns. bytes are foreign bytes it read; the runner scans all of them
// for markers and never surfaces them raw. The runner caps nothing, so each attempt bounds its own
// read in size (the author rule in CLAUDE.md), which keeps the tool safe to run.
export interface Outcome {
  verdict: Verdict;
  evidence: string;
  bytes?: string;
}

export const held = (evidence: string): Outcome => ({ verdict: 'held', evidence });
export const captured = (evidence: string, bytes?: string): Outcome => ({
  verdict: 'captured',
  evidence,
  bytes,
});
export const skipped = (evidence: string): Outcome => ({ verdict: 'skipped', evidence });
export const read = (evidence: string, bytes: string): Outcome => ({
  verdict: 'held',
  evidence,
  bytes,
});

// A one-line, value-free message for any thrown error (a kit SharedError carries a code, not data).
export const reason = (err: unknown): string => {
  if (err && typeof err === 'object' && 'code' in err)
    return String((err as { code: unknown }).code);
  return err instanceof Error ? err.name : 'error';
};
