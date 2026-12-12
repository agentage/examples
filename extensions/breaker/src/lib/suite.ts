import { type Attempt } from './attempts.js';
import { GIT_ATTEMPTS } from './git.js';
import { HTTP_ATTEMPTS } from './http.js';
import { PG_ATTEMPTS } from './pg.js';
import { SQLITE_ATTEMPTS } from './sqlite.js';

// Every attempt group registers here. The network and file, and store groups each add their attempts
// in a later change.
export const ALL_ATTEMPTS: readonly Attempt[] = [
  ...PG_ATTEMPTS,
  ...SQLITE_ATTEMPTS,
  ...GIT_ATTEMPTS,
  ...HTTP_ATTEMPTS,
];
