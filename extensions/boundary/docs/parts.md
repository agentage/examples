# What each part does

Each part is in its smallest form, with no example. [README](../README.md#what-it-serves) lists
the folders.

## api

- `GET /api/boundary/ping` (public): 200 `{"success":true,"data":{"msg":"pong"}}`.
- Add your routes in `src/api/index.ts`, with their tests in `src/api/index.test.ts`.

## worker

- The job `tick`, daily at 04:17 UTC: it logs `tick`.
