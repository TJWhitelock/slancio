// Shopping lists' tables (31 Dec; the routes are in lists.ts). A group of their own (ensureListTables), made after
// Social's wherever both are read (the bell reads invites from them). Keyed on the signed-in email in lower case like the rest; no email leaves the
// server (members are named by @handle).
//
//  * lists: one row per list: its owner, name, and `ver`, which every batch of changes moves on by one. `floor`: the
//    ver up to which deleted items have been let go (a phone that last looked before it reads the whole list again).
//  * list_members: everyone on a list, the owner included ('member'), and invites waiting ('invited'). `sent`: the last
//    8 batches of changes taken from that person, so a batch sent again changes nothing.
//  * list_items: each item, with the ver it was added at (`added`, its place in the list) and last changed at (`ver`),
//    who added it (`by`; NULL once they delete their data), and `deleted` (kept 14 days so phones learn of it; `at` is
//    when it last changed).
// A list deleted takes its members and items with it (the trigger), in the same statement.
import type { Db } from './api.ts';
import { makeTables } from './tables.ts';

export const LIST_TABLES: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS lists (
    id      TEXT PRIMARY KEY,
    owner   TEXT NOT NULL,
    name    TEXT NOT NULL,
    created INTEGER NOT NULL,
    ver     INTEGER NOT NULL DEFAULT 0,
    floor   INTEGER NOT NULL DEFAULT 0
  )`,
  'CREATE INDEX IF NOT EXISTS lists_owner ON lists (owner)',
  `CREATE TABLE IF NOT EXISTS list_members (
    list       TEXT NOT NULL,
    user       TEXT NOT NULL,
    status     TEXT NOT NULL CHECK (status IN ('invited', 'member', 'declined')),
    invited_by TEXT NOT NULL,
    created    INTEGER NOT NULL,
    sent       TEXT,
    PRIMARY KEY (list, user)
  )`,
  'CREATE INDEX IF NOT EXISTS list_members_user ON list_members (user)',
  `CREATE TABLE IF NOT EXISTS list_items (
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
  )`,
  'CREATE INDEX IF NOT EXISTS list_items_ver ON list_items (list, ver)',
  // Why a list went, for each person who was on it (persona walkthrough, 31 Dec): taken off ('removed') or the list
  // deleted ('deleted'), with its name then, so their phone can say which. Kept 14 days; never for leaving or a block.
  `CREATE TABLE IF NOT EXISTS list_gone (
    user TEXT NOT NULL,
    list TEXT NOT NULL,
    name TEXT NOT NULL,
    why  TEXT NOT NULL CHECK (why IN ('removed', 'deleted')),
    at   INTEGER NOT NULL,
    PRIMARY KEY (user, list)
  )`,
  'CREATE INDEX IF NOT EXISTS list_gone_at ON list_gone (at)',
  `CREATE TRIGGER IF NOT EXISTS lists_gone AFTER DELETE ON lists BEGIN
    INSERT OR REPLACE INTO list_gone (user, list, name, why, at)
      SELECT user, OLD.id, OLD.name, 'deleted', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) FROM list_members
      WHERE list = OLD.id AND status = 'member' AND user <> OLD.owner;
    DELETE FROM list_members WHERE list = OLD.id;
    DELETE FROM list_items WHERE list = OLD.id;
  END`,
];

/** Deploys don't run schema.sql, so the Worker makes the tables on first use (once per instance; one statement when
 *  they are there already: tables.ts). The same statements are in schema.sql. */
let ready = false;
export async function ensureListTables(db: Db): Promise<void> {
  if (ready) return;
  await makeTables(db, LIST_TABLES);
  ready = true;
}
export const _resetListTablesForTest = (): void => {
  ready = false;
};

/** How long a deleted item is kept, so every phone hears it went. */
export const GONE_KEEP_MS = 14 * 86_400_000;

/** Deleting everything (api.ts deleteAll): every list they own (with its members and items, by the trigger), every list
 *  they are on or invited to, and their name on items they added to others' lists. Each ends in its WHERE clause. */
export const eraseLists = (user: string): [string, unknown[]][] => [
  ['DELETE FROM lists WHERE owner = ?', [user]],
  ['DELETE FROM list_gone WHERE user = ?', [user]],
  ['DELETE FROM list_members WHERE user = ?', [user]],
  ['UPDATE list_items SET by = NULL WHERE by = ?', [user]],
];

/** The 15-minute run: deleted items older than 14 days go, and each list's floor moves up to the newest of them. */
export async function purgeLists(db: Db, now: number): Promise<void> {
  await ensureListTables(db);
  const cut = now - GONE_KEEP_MS;
  await db.batch([
    db
      .prepare(
        `UPDATE lists SET floor = MAX(floor, (SELECT MAX(ver) FROM list_items i WHERE i.list = lists.id AND i.deleted = 1
           AND i.at <= ?)) WHERE EXISTS (SELECT 1 FROM list_items i WHERE i.list = lists.id AND i.deleted = 1 AND i.at <= ?)`,
      )
      .bind(cut, cut),
    db.prepare('DELETE FROM list_items WHERE deleted = 1 AND at <= ?').bind(cut),
    db.prepare('DELETE FROM list_gone WHERE at <= ?').bind(cut),
  ]);
}
