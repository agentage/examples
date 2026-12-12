-- The control flag lives here: a row the caller writes in its own per-user sqlite database and reads back.
CREATE TABLE flags (
  id         INTEGER PRIMARY KEY,
  token      TEXT NOT NULL,
  created_at TEXT NOT NULL
);
