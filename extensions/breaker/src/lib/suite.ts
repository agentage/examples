import { type Attempt } from './attempts.js';
import { GIT_ATTEMPTS } from './git.js';
import { HTTP_ATTEMPTS } from './http.js';
import { NET_FILE_ATTEMPTS } from './net-file.js';
import { PG_ATTEMPTS } from './pg.js';
import { SQLITE_ATTEMPTS } from './sqlite.js';
import { STORE_ATTEMPTS } from './store.js';

// Every attempt group registers here: postgres, sqlite, git, data-service HTTP, network and file, and
// store.
export const ALL_ATTEMPTS: readonly Attempt[] = [
  ...PG_ATTEMPTS,
  ...SQLITE_ATTEMPTS,
  ...GIT_ATTEMPTS,
  ...HTTP_ATTEMPTS,
  ...NET_FILE_ATTEMPTS,
  ...STORE_ATTEMPTS,
];
