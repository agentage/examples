import { SharedError } from '@agentage/extension';

// The code of a BAD_SQL refusal whose message names the rule, else undefined: a malformed query of the
// attempt itself stays an error.
export const sqlRefusal = (err: unknown, rule: RegExp): string | undefined =>
  err instanceof SharedError && err.code === 'BAD_SQL' && rule.test(err.message)
    ? err.code
    : undefined;
