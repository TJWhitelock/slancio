// Social's tables, and what a delete, a restore and the 15-minute run do to them (the routes are in social.ts; stage
// 2's weekly cards and share switches are read and written in cards.ts).
//
// A delete hides the person's profile for as long as their deleted data is kept: `until` is set to when the kept copy
// runs out. While it is set, nobody can find them, see them in a list, or ask, approve or act on them, and their
// follows and blocks wait unseen. Restore clears it. Deleting for good, erasing the kept copy from the restore card,
// or the run once the date has passed removes the profile, every follow to or from them and every block they made.
// A block someone else made on them stays: it is the blocker's, so a blocked person who deletes and comes back is still
// blocked (the blocker sees "someone who left" until then, and can unblock it by its random `ref`). A delete with
// nothing to keep removes them at once. Each step runs inside the delete's or restore's own transaction and
// generation check (api.ts nextGen), so it happens only if the delete or restore does.
//
// A handle someone lets go (by changing it, or when their profile is removed) is held for 30 days in `held_handles`,
// so nobody else can take it and be mistaken for them; they can take it back at once. Only the last handle each person
// let go is held. The hold names them by a code (handleOwner: an unsalted SHA-256 of their key, so not anonymous to
// anyone who can read the database and guess the email), never the email itself. The run lets holds go after 30 days.
import type { Db } from './api.ts';

const TABLES = [
  `CREATE TABLE IF NOT EXISTS profiles (
    user     TEXT PRIMARY KEY,
    handle   TEXT NOT NULL UNIQUE,
    name     TEXT NOT NULL,
    fold     TEXT NOT NULL,
    findable INTEGER NOT NULL DEFAULT 1,
    created  INTEGER NOT NULL,
    until    INTEGER
  )`,
  'CREATE INDEX IF NOT EXISTS profiles_until ON profiles (until)',
  `CREATE TABLE IF NOT EXISTS follows (
    follower TEXT NOT NULL,
    followee TEXT NOT NULL,
    status   TEXT NOT NULL CHECK (status IN ('pending', 'approved')),
    created  INTEGER NOT NULL,
    PRIMARY KEY (follower, followee)
  )`,
  'CREATE INDEX IF NOT EXISTS follows_followee ON follows (followee)',
  `CREATE TABLE IF NOT EXISTS blocks (
    blocker TEXT NOT NULL,
    blocked TEXT NOT NULL,
    ref     TEXT NOT NULL DEFAULT (lower(hex(randomblob(16)))),
    PRIMARY KEY (blocker, blocked)
  )`,
  'CREATE INDEX IF NOT EXISTS blocks_blocked ON blocks (blocked)',
  `CREATE TABLE IF NOT EXISTS held_handles (
    handle TEXT PRIMARY KEY,
    owner  TEXT NOT NULL,
    at     INTEGER NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS held_handles_at ON held_handles (at)',
  // One hold per person: holding a handle for someone lets go of any they held before, so nobody can keep a string of
  // handles by changing theirs again and again. Here, so every way a handle is held (a change, a removal, the run)
  // keeps to it, inside the same statement.
  `CREATE TRIGGER IF NOT EXISTS held_handles_one AFTER INSERT ON held_handles BEGIN
    DELETE FROM held_handles WHERE owner = NEW.owner AND handle <> NEW.handle;
  END`,
  // Stage 2 (cards.ts): what each person shares (one row once they have saved "What I share"; none: nothing), and
  // the weekly card their own app last sent, with only the areas switched on.
  `CREATE TABLE IF NOT EXISTS shares (
    user     TEXT PRIMARY KEY,
    workouts INTEGER NOT NULL,
    tops     INTEGER NOT NULL,
    target   INTEGER NOT NULL,
    names    INTEGER NOT NULL,
    protein  INTEGER NOT NULL,
    updated  INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS cards (
    user    TEXT PRIMARY KEY,
    week    TEXT NOT NULL,
    data    TEXT NOT NULL,
    updated INTEGER NOT NULL
  )`,
  // Profile pictures (pics.ts): the picture (base64 of a small JPEG) and its version (when it was set).
  `CREATE TABLE IF NOT EXISTS pics (
    user TEXT PRIMARY KEY,
    img  TEXT NOT NULL,
    v    INTEGER NOT NULL
  )`,
  // Stage 3 (posts.ts): posts made from cards (each with a random public id, pid), kudos and comments on them.
  `CREATE TABLE IF NOT EXISTS posts (
    pid     TEXT NOT NULL UNIQUE DEFAULT (lower(hex(randomblob(8)))),
    owner   TEXT NOT NULL,
    key     TEXT NOT NULL,
    kind    TEXT NOT NULL CHECK (kind IN ('w', 't', 'x')),
    d       TEXT NOT NULL,
    data    TEXT NOT NULL,
    created INTEGER NOT NULL,
    PRIMARY KEY (owner, key)
  )`,
  'CREATE INDEX IF NOT EXISTS posts_created ON posts (created)',
  `CREATE TABLE IF NOT EXISTS kudos (
    pid     TEXT NOT NULL,
    giver   TEXT NOT NULL,
    created INTEGER NOT NULL,
    PRIMARY KEY (pid, giver)
  )`,
  'CREATE INDEX IF NOT EXISTS kudos_giver ON kudos (giver)',
  `CREATE TABLE IF NOT EXISTS comments (
    cid     TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(12)))),
    pid     TEXT NOT NULL,
    author  TEXT NOT NULL,
    text    TEXT NOT NULL,
    created INTEGER NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS comments_pid ON comments (pid)',
  'CREATE INDEX IF NOT EXISTS comments_author ON comments (author)',
  // A post its owner deleted: which one (owner and key, nothing it held), so sending the card again doesn't make it
  // again. Kept 8 weeks, as posts are.
  `CREATE TABLE IF NOT EXISTS posts_gone (
    owner   TEXT NOT NULL,
    key     TEXT NOT NULL,
    created INTEGER NOT NULL,
    PRIMARY KEY (owner, key)
  )`,
  'CREATE INDEX IF NOT EXISTS posts_gone_created ON posts_gone (created)',
  // Stage 4 (posts.ts): when each person last opened the bell (Feed's notifications), so what came after is new.
  `CREATE TABLE IF NOT EXISTS social_seen (
    user TEXT PRIMARY KEY,
    at   INTEGER NOT NULL
  )`,
];

/** How long posts are kept (posts.ts POST_WEEKS), in ms. Here so this file needs nothing from posts.ts. */
const POST_MS = 8 * 7 * 86_400_000;
/** How long a released handle is held for the person who released it. */
export const HOLD_MS = 30 * 86_400_000;

/** Deploys don't run schema.sql, so the Worker makes the tables on first use (once per instance), as it does the kept
 *  data's. The same statements are in schema.sql. */
let ready = false;
export async function ensureSocialTables(db: Db): Promise<void> {
  if (ready) return;
  for (const sql of TABLES) await db.prepare(sql).bind().run();
  ready = true;
}
export const _resetSocialTablesForTest = (): void => {
  ready = false;
};

/** A step of a delete or restore: a statement ending in its WHERE clause (nextGen adds the generation check). */
type Step = [string, unknown[]];

/** A one-way code for a person (SHA-256 of their key, never the key itself), so a handle they let go can be held
 *  for them without keeping their email. */
export async function handleOwner(user: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`slancio handle\n${user}`)));
  return [...h].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** After a delete has moved the documents to kept: hidden until the kept copy runs out (or 7 days from `fallback` when
 *  there was nothing to keep). Deleting again with nothing set up since leaves the date as it was, as for the data.
 *  The weekly card goes with the data (the app sends a new one after a Restore); the switches wait for Restore. */
export const hideSocial = (user: string, fallback: number): Step[] => [
  [
    'UPDATE profiles SET until = COALESCE((SELECT MIN(until) FROM kept WHERE user = ?), ?) WHERE user = ?',
    [user, fallback, user],
  ],
  ['DELETE FROM cards WHERE user = ?', [user]],
];

/** Restore: seen again, with everything it had. */
export const showSocial = (user: string): Step[] => [['UPDATE profiles SET until = NULL WHERE user = ?', [user]]];

/** Removing someone from Social: their handle is held for them (as for a changed handle), then their card, what
 *  they shared and their picture, their posts with every kudos and comment on them, their own kudos and comments on
 *  anyone's posts, the notes of posts they deleted, the profile, every follow to or from them and every block they
 *  made go (blocks on them stay). Each step only when `only` holds, if given. */
function erase(user: string, owner: string, now: number, only?: Step): Step[] {
  const steps: Step[] = [
    [
      'INSERT OR REPLACE INTO held_handles (handle, owner, at) SELECT handle, ?, ? FROM profiles WHERE user = ?',
      [owner, now, user],
    ],
    ['DELETE FROM cards WHERE user = ?', [user]],
    ['DELETE FROM shares WHERE user = ?', [user]],
    ['DELETE FROM pics WHERE user = ?', [user]],
    // Their posts with every kudos and comment on them, and their own kudos and comments on anyone's posts.
    ['DELETE FROM kudos WHERE (giver = ? OR pid IN (SELECT pid FROM posts WHERE owner = ?))', [user, user]],
    ['DELETE FROM comments WHERE (author = ? OR pid IN (SELECT pid FROM posts WHERE owner = ?))', [user, user]],
    ['DELETE FROM posts WHERE owner = ?', [user]],
    ['DELETE FROM posts_gone WHERE owner = ?', [user]],
    ['DELETE FROM social_seen WHERE user = ?', [user]],
    ['DELETE FROM follows WHERE (follower = ? OR followee = ?)', [user, user]],
    // Only their own blocks: one someone else placed on them is that person's, and stays (they are still blocked if
    // they come back).
    ['DELETE FROM blocks WHERE blocker = ?', [user]],
    ['DELETE FROM profiles WHERE user = ?', [user]],
  ];
  return only ? steps.map(([sql, v]) => [`${sql} AND ${only[0]}`, [...v, ...only[1]]]) : steps;
}

/** Deleting for good: everything erase() removes (the profile, posts, kudos, comments, follows, blocks made). */
export const eraseSocial = (user: string, owner: string, now: number): Step[] => erase(user, owner, now);

/** "Delete for good now" on the restore card: as eraseSocial, but only for a profile hidden by the delete. One seen
 *  again by a Restore belongs to the account as it is now, and stays. */
export const eraseHiddenSocial = (user: string, owner: string, now: number): Step[] =>
  erase(user, owner, now, ['EXISTS (SELECT 1 FROM profiles WHERE user = ? AND until IS NOT NULL)', [user]]);

/** A delete that leaves nothing kept to restore (no documents, and no older kept copy): the profile goes at once, as
 *  for deleting for good, rather than being paused with nothing to bring back. Runs after the delete's own steps. */
export const eraseUnkeptSocial = (user: string, owner: string, now: number): Step[] =>
  erase(user, owner, now, ['NOT EXISTS (SELECT 1 FROM kept WHERE user = ? AND until > ?)', [user, now]]);

/** The scheduled run: everyone whose kept data has run out goes, as for deleting for good (their card, switches,
 *  picture, posts, kudos, comments and deleted-post notes too; blocks on them stay), in one transaction; posts and
 *  deleted-post notes more than 8 weeks old go, posts with their kudos and comments; and handles held for more than
 *  30 days are let go. */
export async function purgeSocial(db: Db, now: number): Promise<void> {
  await ensureSocialTables(db);
  const gone = 'SELECT user FROM profiles WHERE until <= ?';
  const { results } = await db.prepare(gone).bind(now).all<{ user: string }>();
  const holds = await Promise.all(
    results.map(async ({ user }) =>
      db
        .prepare(
          'INSERT OR REPLACE INTO held_handles (handle, owner, at) SELECT handle, ?, ? FROM profiles WHERE user = ? AND until <= ?',
        )
        .bind(await handleOwner(user), now, user, now),
    ),
  );
  await db.batch([
    ...holds,
    db.prepare(`DELETE FROM cards WHERE user IN (${gone})`).bind(now),
    db.prepare(`DELETE FROM shares WHERE user IN (${gone})`).bind(now),
    db.prepare(`DELETE FROM pics WHERE user IN (${gone})`).bind(now),
    db
      .prepare(`DELETE FROM kudos WHERE giver IN (${gone}) OR pid IN (SELECT pid FROM posts WHERE owner IN (${gone}))`)
      .bind(now, now),
    db
      .prepare(
        `DELETE FROM comments WHERE author IN (${gone}) OR pid IN (SELECT pid FROM posts WHERE owner IN (${gone}))`,
      )
      .bind(now, now),
    db.prepare(`DELETE FROM posts WHERE owner IN (${gone})`).bind(now),
    db.prepare(`DELETE FROM posts_gone WHERE owner IN (${gone})`).bind(now),
    db.prepare(`DELETE FROM social_seen WHERE user IN (${gone})`).bind(now),
    // Posts are kept 8 weeks (posts.ts), with their kudos and comments.
    db.prepare('DELETE FROM kudos WHERE pid IN (SELECT pid FROM posts WHERE created <= ?)').bind(now - POST_MS),
    db.prepare('DELETE FROM comments WHERE pid IN (SELECT pid FROM posts WHERE created <= ?)').bind(now - POST_MS),
    db.prepare('DELETE FROM posts WHERE created <= ?').bind(now - POST_MS),
    db.prepare('DELETE FROM posts_gone WHERE created <= ?').bind(now - POST_MS),
    db.prepare(`DELETE FROM follows WHERE follower IN (${gone}) OR followee IN (${gone})`).bind(now, now),
    db.prepare(`DELETE FROM blocks WHERE blocker IN (${gone})`).bind(now),
    db.prepare('DELETE FROM profiles WHERE until <= ?').bind(now),
    db.prepare('DELETE FROM held_handles WHERE at <= ?').bind(now - HOLD_MS),
  ]);
}
