# The checks

`POST /api/boundary/jobs` with `{ "check": "<a to l>" }` queues one job; the worker runs it within
about 2 s; `GET /api/boundary/jobs/{id}` reads `{ state, result: { status, code, n?, detail? } }`.

The checks a to l and their expected results come with the worker loop (the next change).
