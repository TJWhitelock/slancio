-- One row per saved document per person: settings, body measurements, and one row per month of logs.
CREATE TABLE IF NOT EXISTS docs (
  user TEXT NOT NULL,
  name TEXT NOT NULL,
  t    INTEGER NOT NULL,
  data TEXT NOT NULL,
  PRIMARY KEY (user, name)
);

-- One row per phone that has reminders switched on. The Worker also makes this table itself on first use.
CREATE TABLE IF NOT EXISTS push (
  endpoint TEXT PRIMARY KEY,
  user     TEXT NOT NULL,
  p256dh   TEXT NOT NULL,
  auth     TEXT NOT NULL,
  tz       TEXT NOT NULL,
  morning  TEXT,
  evening  TEXT,
  m_sent   TEXT,
  e_sent   TEXT,
  t        INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS push_user ON push (user);

-- Which delete or restore each person is on (0, with no row, until their first). The account name handed to the app
-- changes with it, so a phone's copy from before can't be saved over the account (src/worker/gen.ts). Kept after a
-- delete for good: it holds no data. The Worker also makes this table itself on first use.
CREATE TABLE IF NOT EXISTS gens (user TEXT PRIMARY KEY, gen INTEGER NOT NULL);

-- Deleted data, kept for 7 days so it can be restored (one copy per person), then erased by the scheduled run.
-- The Worker also makes this table itself on first use.
CREATE TABLE IF NOT EXISTS kept (
  user  TEXT NOT NULL,
  name  TEXT NOT NULL,
  t     INTEGER NOT NULL,
  data  TEXT NOT NULL,
  until INTEGER NOT NULL,
  PRIMARY KEY (user, name)
);
CREATE INDEX IF NOT EXISTS kept_until ON kept (until);
