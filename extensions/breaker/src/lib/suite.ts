import { type Attempt } from './attempts.js';
import { GIT_ATTEMPTS } from './git.js';
import { HTTP_ATTEMPTS } from './http.js';
import { NET_FILE_ATTEMPTS } from './net-file.js';
import { PG_ATTEMPTS } from './pg.js';
import { SQLITE_ATTEMPTS } from './sqlite.js';
import { STORE_ATTEMPTS } from './store.js';
import { TOKEN_ATTEMPTS } from './token-routes.js';
import { USER_DATA_ATTEMPTS } from './user-data.js';

// Every attempt group registers here: postgres, sqlite, git, data-service HTTP, network and file, store,
// user data and token routes.
export const ALL_ATTEMPTS: readonly Attempt[] = [
  ...PG_ATTEMPTS,
  ...SQLITE_ATTEMPTS,
  ...GIT_ATTEMPTS,
  ...HTTP_ATTEMPTS,
  ...NET_FILE_ATTEMPTS,
  ...STORE_ATTEMPTS,
  ...USER_DATA_ATTEMPTS,
  ...TOKEN_ATTEMPTS,
];
