-- the owner column and the row rule come from the kit; no query names a user
create table if not exists notes (
  id         integer generated always as identity primary key,
  body       text        not null,
  created_at timestamptz not null default now()
);
