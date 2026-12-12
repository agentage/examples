-- the owner column and the row rule come from the kit; no query names a user
create table if not exists flags (
  id         integer generated always as identity primary key,
  token      text        not null,
  created_at timestamptz not null default now()
);
