import { type Attempt } from './attempts.js';

// Every attempt group registers here. This skeleton has none yet; the pg, sqlite, git, data-service
// HTTP, network and file, and store groups each add their attempts in a later change.
export const ALL_ATTEMPTS: readonly Attempt[] = [];
