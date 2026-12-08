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
