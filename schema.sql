-- One row per saved document per person: settings, body measurements, and one row per month of logs.
CREATE TABLE IF NOT EXISTS docs (
  user TEXT NOT NULL,
  name TEXT NOT NULL,
  t    INTEGER NOT NULL,
  data TEXT NOT NULL,
  PRIMARY KEY (user, name)
);
