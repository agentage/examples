import { type Attempt } from './attempts.js';
import { PG_ATTEMPTS } from './pg.js';
import { SQLITE_ATTEMPTS } from './sqlite.js';

// Every attempt group registers here. The git, data-service HTTP, network and file, and store groups
// each add their attempts in a later change.
export const ALL_ATTEMPTS: readonly Attempt[] = [...PG_ATTEMPTS, ...SQLITE_ATTEMPTS];
