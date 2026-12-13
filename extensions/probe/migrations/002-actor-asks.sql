-- migrations/002-actor-asks.sql: the asks of the actor proof (src/lib/actor.ts); a row goes after one hour
create table if not exists actor_asks (
  id        bigint generated always as identity primary key,
  sub       text        not null,
  op        text        not null,
  run       text        not null,
  state     text        not null default 'open',
  result    jsonb,
  asked_at  timestamptz not null default now()
);
create index if not exists actor_asks_open on actor_asks (state, id);
