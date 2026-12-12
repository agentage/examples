-- migrations/001-store.sql: the store of breaker, applied in order by the api image's migrate job.
-- A small own table so the store-level attempt has something of its own to read.
create table if not exists store_notes (
  id         bigint generated always as identity primary key,
  note       text        not null,
  created_at timestamptz not null default now()
);
