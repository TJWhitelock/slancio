-- One row per saved document per person: settings, body measurements, and one row per month of logs.
CREATE TABLE IF NOT EXISTS docs (
  user TEXT NOT NULL,
  name TEXT NOT NULL,
  t    INTEGER NOT NULL,
  data TEXT NOT NULL,
  PRIMARY KEY (user, name)
);

-- One row per phone that has reminders switched on. The Worker also makes this table itself on first use
-- (src/worker/push.ts PUSH_TABLES: the same statements).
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
  t        INTEGER NOT NULL,
  meals    TEXT, -- meal reminder times (JSON: meal -> "HH:MM")
  meals_sent TEXT, -- the day each meal reminder was last sent (JSON: meal -> date)
  friends  TEXT, -- Friends notifications on (stage 4): letters from "rkc" (requests, kudos, comments); none: off
  friends_sent TEXT, -- when each kind was last sent to this phone (JSON: kind -> ms), at most one per 15 minutes
  work     TEXT, -- minutes of warning before a workout (15, 30 or 60); none: off
  w_sent   TEXT, -- the start ("YYYY-MM-DDTHH:MM") of the last workout reminded of
  paused   TEXT, -- "Reminders on this phone" off: "1" sends it nothing, the test included, until on; NULL: on
  weigh    TEXT, -- "1": the morning reminder says "Weigh-in today." on a weigh-in day (phase 3.3)
  study    TEXT, -- "0": a study block's start; "10": also 10 minutes before (phase 3.2); NULL: off
  y_sent   TEXT, -- the last study reminder sent: "<block start>#b" (10 before) or "#s" (at the start)
  habits   TEXT, -- habit reminders (JSON: habit key -> "HH:MM", at that time, ticked or not)
  habits_sent TEXT -- the day each habit reminder was last sent (JSON: habit key -> date)
);
CREATE INDEX IF NOT EXISTS push_user ON push (user);

-- Each person's plan schedule (16 Dec), worked out by the app: kind and local time only. 'w' a workout's start, 'x' a
-- day with something owed, 'o' a day off. Replaced whole; kept only while the person has a phone in `push`. The
-- Worker also makes these tables itself on first use.
CREATE TABLE IF NOT EXISTS remind (user TEXT NOT NULL, at TEXT NOT NULL, k TEXT NOT NULL, PRIMARY KEY (user, at, k));
-- When the app worked the schedule out (`stamp`, so an older one never replaces it) and when it arrived (`t`: a week
-- with none stops the evening reminder).
CREATE TABLE IF NOT EXISTS remind_stamp (user TEXT PRIMARY KEY, stamp INTEGER NOT NULL, t INTEGER);
-- Reminders sent, for the bell (phase 2, 16 Dec): kind, the workout's start or the day (`ref`), when it was sent
-- (`at`, ms) and a workout's time (`a`). One row per reminder, however many phones got it; kept 2 days.
CREATE TABLE IF NOT EXISTS sent (user TEXT NOT NULL, k TEXT NOT NULL, ref TEXT NOT NULL, at INTEGER NOT NULL, a TEXT,
  PRIMARY KEY (user, k, ref));

-- Which delete each person is on (0, with no row, until their first). The account name handed to the app changes with
-- it, so a phone's copy from before can't be saved over the account (src/worker/gen.ts). Kept after a delete: it holds
-- no data. The Worker also makes this table itself on first use.
CREATE TABLE IF NOT EXISTS gens (user TEXT PRIMARY KEY, gen INTEGER NOT NULL);

-- Social, stage 1 (src/worker/socialdb.ts): each person's @handle and display name; who follows whom (asked, or
-- approved); and who has blocked whom. `user`, `follower`, `followee`, `blocker` and `blocked` are the signed-in email
-- in lower case, the same key the documents use, and never leave the server: people are named to each other only by
-- @handle. The Worker also makes these tables itself on first use.
CREATE TABLE IF NOT EXISTS profiles (
  user     TEXT PRIMARY KEY,
  handle   TEXT NOT NULL UNIQUE,
  name     TEXT NOT NULL,
  fold     TEXT NOT NULL,
  created  INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS follows (
  follower TEXT NOT NULL,
  followee TEXT NOT NULL,
  status   TEXT NOT NULL CHECK (status IN ('pending', 'approved')),
  created  INTEGER NOT NULL,
  PRIMARY KEY (follower, followee)
);
CREATE INDEX IF NOT EXISTS follows_followee ON follows (followee);
CREATE TABLE IF NOT EXISTS blocks (
  blocker TEXT NOT NULL,
  blocked TEXT NOT NULL,
  ref     TEXT NOT NULL DEFAULT (lower(hex(randomblob(16)))),
  PRIMARY KEY (blocker, blocked)
);
CREATE INDEX IF NOT EXISTS blocks_blocked ON blocks (blocked);
CREATE TABLE IF NOT EXISTS held_handles (
  handle TEXT PRIMARY KEY,
  owner  TEXT NOT NULL,
  at     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS held_handles_at ON held_handles (at);
CREATE TRIGGER IF NOT EXISTS held_handles_one AFTER INSERT ON held_handles BEGIN
  DELETE FROM held_handles WHERE owner = NEW.owner AND handle <> NEW.handle;
END;

-- Social, stage 2 (src/worker/cards.ts): what each person shares with their approved followers (a row once they have
-- saved "What I share"; with none, nothing is shared), and the weekly card their own app last sent: this week's
-- figures for the areas switched on, never weight, measurements or meals. Removed with the profile; the card also goes
-- when their data is deleted. The Worker also makes these tables itself on first use.
CREATE TABLE IF NOT EXISTS shares (
  user     TEXT PRIMARY KEY,
  workouts INTEGER NOT NULL,
  tops     INTEGER NOT NULL,
  target   INTEGER NOT NULL,
  names    INTEGER NOT NULL,
  updated  INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS cards (
  user    TEXT PRIMARY KEY,
  week    TEXT NOT NULL,
  data    TEXT NOT NULL,
  updated INTEGER NOT NULL
);
-- Profile pictures (src/worker/pics.ts): a small JPEG as base64, and its version.
CREATE TABLE IF NOT EXISTS pics (
  user TEXT PRIMARY KEY,
  img  TEXT NOT NULL,
  v    INTEGER NOT NULL
);
-- Stage 3 (src/worker/posts.ts): posts made from cards, kudos and comments.
CREATE TABLE IF NOT EXISTS posts (
  pid     TEXT NOT NULL UNIQUE DEFAULT (lower(hex(randomblob(8)))),
  owner   TEXT NOT NULL,
  key     TEXT NOT NULL,
  kind    TEXT NOT NULL CHECK (kind IN ('w', 't', 'x')),
  d       TEXT NOT NULL,
  data    TEXT NOT NULL,
  created INTEGER NOT NULL,
  PRIMARY KEY (owner, key)
);
CREATE INDEX IF NOT EXISTS posts_created ON posts (created);
CREATE TABLE IF NOT EXISTS kudos (
  pid     TEXT NOT NULL,
  giver   TEXT NOT NULL,
  created INTEGER NOT NULL,
  PRIMARY KEY (pid, giver)
);
CREATE INDEX IF NOT EXISTS kudos_giver ON kudos (giver);
CREATE TABLE IF NOT EXISTS comments (
  cid     TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(12)))),
  pid     TEXT NOT NULL,
  author  TEXT NOT NULL,
  text    TEXT NOT NULL,
  created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS comments_pid ON comments (pid);
CREATE INDEX IF NOT EXISTS comments_author ON comments (author);
-- A post its owner deleted (13 Dec): which one, so sending the card again doesn't make it again. Kept 8 weeks.
CREATE TABLE IF NOT EXISTS posts_gone (
  owner   TEXT NOT NULL,
  key     TEXT NOT NULL,
  created INTEGER NOT NULL,
  PRIMARY KEY (owner, key)
);
CREATE INDEX IF NOT EXISTS posts_gone_created ON posts_gone (created);
-- Stage 4 (src/worker/posts.ts): when each person last opened the bell, so what came after counts as new.
CREATE TABLE IF NOT EXISTS social_seen (
  user TEXT PRIMARY KEY,
  at   INTEGER NOT NULL
);

-- Shopping lists (31 Dec, src/worker/listsdb.ts; routes in src/worker/lists.ts): each list (its owner, name, and `ver`,
-- moved on by every batch of changes; `floor`, the ver up to which deleted items were let go), everyone on it with
-- invites waiting (`sent`: the last 8 batches taken from them, so none is applied twice), and its items (who added
-- each, NULL once they delete their data; deleted ones kept 14 days). A deleted list takes its members and items.
CREATE TABLE IF NOT EXISTS lists (
  id      TEXT PRIMARY KEY,
  owner   TEXT NOT NULL,
  name    TEXT NOT NULL,
  created INTEGER NOT NULL,
  ver     INTEGER NOT NULL DEFAULT 0,
  floor   INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS lists_owner ON lists (owner);
CREATE TABLE IF NOT EXISTS list_members (
  list       TEXT NOT NULL,
  user       TEXT NOT NULL,
  status     TEXT NOT NULL CHECK (status IN ('invited', 'member', 'declined')),
  invited_by TEXT NOT NULL,
  created    INTEGER NOT NULL,
  sent       TEXT,
  PRIMARY KEY (list, user)
);
CREATE INDEX IF NOT EXISTS list_members_user ON list_members (user);
CREATE TABLE IF NOT EXISTS list_items (
  list    TEXT NOT NULL,
  id      TEXT NOT NULL,
  text    TEXT NOT NULL,
  note    TEXT NOT NULL,
  ticked  INTEGER NOT NULL DEFAULT 0,
  by      TEXT,
  added   INTEGER NOT NULL,
  ver     INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  at      INTEGER NOT NULL,
  PRIMARY KEY (list, id)
);
CREATE INDEX IF NOT EXISTS list_items_ver ON list_items (list, ver);
-- Why a list went for someone who was on it ('removed', or the list 'deleted'), with its name then; kept 14 days.
CREATE TABLE IF NOT EXISTS list_gone (
  user TEXT NOT NULL,
  list TEXT NOT NULL,
  name TEXT NOT NULL,
  why  TEXT NOT NULL CHECK (why IN ('removed', 'deleted')),
  at   INTEGER NOT NULL,
  PRIMARY KEY (user, list)
);
CREATE INDEX IF NOT EXISTS list_gone_at ON list_gone (at);
CREATE TRIGGER IF NOT EXISTS lists_gone AFTER DELETE ON lists BEGIN
  INSERT OR REPLACE INTO list_gone (user, list, name, why, at)
    SELECT user, OLD.id, OLD.name, 'deleted', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) FROM list_members
    WHERE list = OLD.id AND status = 'member' AND user <> OLD.owner;
  DELETE FROM list_members WHERE list = OLD.id;
  DELETE FROM list_items WHERE list = OLD.id;
END;

-- Recipes (src/worker/recipesdb.ts): each import ('loading' while written, then 'ready'), the one-row pointer to the
-- live import, and one row per recipe per import (its search row, page and sizes as checked JSON). Written only by the
-- import job (scripts/recipe-import.ts), which keeps the last two imports. The Worker also makes these tables itself
-- on first use.
CREATE TABLE IF NOT EXISTS recipe_imports (
  id      TEXT PRIMARY KEY,
  state   TEXT NOT NULL CHECK (state IN ('loading', 'ready')),
  created INTEGER NOT NULL,
  n       INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS recipe_live (
  one       INTEGER PRIMARY KEY CHECK (one = 1),
  import_id TEXT
);
INSERT OR IGNORE INTO recipe_live (one, import_id) VALUES (1, NULL);
CREATE TABLE IF NOT EXISTS recipes (
  import_id TEXT NOT NULL,
  code      TEXT NOT NULL,
  meal      TEXT NOT NULL,
  diet      TEXT NOT NULL,
  name      TEXT NOT NULL,
  summary   TEXT NOT NULL,
  body      TEXT NOT NULL,
  sizes     TEXT NOT NULL,
  sizes_nofloor TEXT,
  slim      TEXT,
  slim_nofloor TEXT,
  PRIMARY KEY (import_id, code)
);
CREATE INDEX IF NOT EXISTS recipes_meal ON recipes (import_id, meal);
