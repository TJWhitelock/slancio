// Social, stage 2: the weekly card each person's own app builds from their own data and sends (shared/social.ts
// Card), and the switches that say what of it followers see ("What I share"). The server never reads one person's
// documents for another: it only keeps the card it was sent, checked strictly, with the areas switched off left out.
//
// readCards is the one gate. Every read of a card goes through it, and it says yes only when the viewer is the owner
// or an approved follower of theirs, there is no block either way, neither of them is paused (their deleted data kept
// for 7 days) and the owner has a profile. It then shows only the areas switched on now (filtering again, whatever is
// stored) and only a card for this week: last week's card shows nothing, never last week's numbers as this week's.
import { type Card, filterCard, parseCard, parseShare, SHARE_KEYS, type Share } from '../shared/social.ts';
import { wkStart } from '../shared/model/dates.ts';
import type { Db, Stmt } from './api.ts';
import { localNow } from './push.ts';

/** This week's Monday, in London, where the app's days are. */
export const weekNow = (now: number = Date.now()): string => wkStart(localNow(new Date(now), 'Europe/London').date);

type ShareRow = Record<(typeof SHARE_KEYS)[number], number | null>;
/** The switches from a row (none saved: everything off). */
const shareOf = (r: ShareRow | null): Share | null =>
  r && r.workouts !== null ? parseShare(Object.fromEntries(SHARE_KEYS.map((k) => [k, r[k] === 1]))) : null;

/** Someone's saved switches, or null before they have saved "What I share" (then nothing is shared). */
export async function readShare(db: Db, user: string): Promise<Share | null> {
  return shareOf(
    await db
      .prepare('SELECT workouts, tops, target, names, protein FROM shares WHERE user = ?')
      .bind(user)
      .first<ShareRow>(),
  );
}

/** What a stored card shows now: this week's, read as strictly as when it was sent, with only the areas switched on;
 *  null when that leaves nothing. */
function shown(row: { week: string | null; data: string | null } & ShareRow, week: string): Card | null {
  const s = shareOf(row);
  if (!s || row.week !== week || row.data === null) return null;
  let v: unknown;
  try {
    v = JSON.parse(row.data);
  } catch {
    return null;
  }
  const c = parseCard(v, week);
  if (!c) return null;
  const out = filterCard(c, s);
  return Object.keys(out).length > 1 ? out : null;
}

/**
 * THE permission check for cards: the cards `viewer` may see, either of the person with that handle or of everyone the
 * viewer follows. A person comes back only if the viewer is them or follows them (approved), with no block either
 * way, both shown (not paused by a delete) and the owner with a profile; anyone else is simply left out, so "not
 * allowed" and "no such person" look the same. Each card: only this week's, only the areas switched on now, or null.
 */
export async function readCards(
  db: Db,
  viewer: string,
  which: { handle: string } | 'following',
  now: number = Date.now(),
): Promise<{ handle: string; card: Card | null }[]> {
  const pick =
    which === 'following'
      ? "p.user IN (SELECT followee FROM follows WHERE follower = ? AND status = 'approved')"
      : 'p.handle = ?';
  const { results } = await db
    .prepare(
      `SELECT p.handle, s.workouts, s.tops, s.target, s.names, s.protein, c.week, c.data
       FROM profiles p LEFT JOIN shares s ON s.user = p.user LEFT JOIN cards c ON c.user = p.user
       WHERE ${pick}
         AND p.until IS NULL
         AND EXISTS (SELECT 1 FROM profiles v WHERE v.user = ? AND v.until IS NULL)
         AND (p.user = ? OR EXISTS (SELECT 1 FROM follows f WHERE f.follower = ? AND f.followee = p.user
                                                          AND f.status = 'approved'))
         AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker = ? AND b.blocked = p.user)
                                                 OR (b.blocker = p.user AND b.blocked = ?))
       ORDER BY p.handle LIMIT 1000`,
    )
    .bind(which === 'following' ? viewer : which.handle, viewer, viewer, viewer, viewer, viewer)
    .all<{ handle: string; week: string | null; data: string | null } & ShareRow>();
  const week = weekNow(now);
  return results.map((r) => ({ handle: r.handle, card: shown(r, week) }));
}

/** Takes out of the person's stored card every area their switches, as saved at that moment, have off: the study
 *  target also takes the plans that hit it, and a names area left empty goes too. Run in the same batch as each write
 *  of a card or of the switches, so a card and a switch-off landing at the same time can never leave a switched-off
 *  area stored (reads filter again anyway: readCards). A stored card that isn't good JSON (never written by the app)
 *  is dropped rather than failing the write. Each statement only writes when it has something to take out. */
function trims(db: Db, user: string): Stmt[] {
  const off = (k: string, paths: string[]) =>
    db
      .prepare(
        `UPDATE cards SET data = json_remove(data, ${paths.map(() => '?').join(', ')})
         WHERE user = ? AND (${paths.map(() => 'json_type(data, ?) IS NOT NULL').join(' OR ')})
           AND NOT EXISTS (SELECT 1 FROM shares WHERE user = ? AND ${k} = 1)`,
      )
      .bind(...paths, user, ...paths, user);
  return [
    db.prepare('DELETE FROM cards WHERE user = ? AND NOT json_valid(data)').bind(user),
    off('workouts', ['$.workouts']),
    off('tops', ['$.tops']),
    off('target', ['$.target', '$.names.hit']),
    off('names', ['$.names']),
    off('protein', ['$.protein']),
    db
      .prepare(
        `UPDATE cards SET data = json_remove(data, '$.names') WHERE user = ? AND json_extract(data, '$.names') = '{}'`,
      )
      .bind(user),
  ];
}

/** Saves the switches (only while the person's profile is shown), and takes out of their stored card, in the same
 *  batch, any area now switched off. */
export async function writeShare(db: Db, user: string, s: Share): Promise<void> {
  const v = SHARE_KEYS.map((k) => (s[k] ? 1 : 0));
  await db.batch([
    db
      .prepare(
        `INSERT INTO shares (user, workouts, tops, target, names, protein, updated)
         SELECT ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM profiles WHERE user = ? AND until IS NULL)
         ON CONFLICT(user) DO UPDATE SET workouts = excluded.workouts, tops = excluded.tops, target = excluded.target,
           names = excluded.names, protein = excluded.protein, updated = excluded.updated`,
      )
      .bind(user, ...v, Date.now(), user),
    ...trims(db, user),
  ]);
}

/** Stores the card (already checked, with only the areas switched on), only while the profile is shown and the
 *  person is still on generation `gen` (api.ts ON_GEN: a delete or restore landing meanwhile wins), trimmed in the
 *  same batch to the switches as they are by then. */
export async function writeCard(db: Db, user: string, c: Card, gen: number): Promise<void> {
  await db.batch([
    db
      .prepare(
        `INSERT INTO cards (user, week, data, updated) SELECT ?, ?, ?, ?
       WHERE EXISTS (SELECT 1 FROM profiles WHERE user = ? AND until IS NULL)
         AND COALESCE((SELECT gen FROM gens WHERE user = ?), 0) = ?
       ON CONFLICT(user) DO UPDATE SET week = excluded.week, data = excluded.data, updated = excluded.updated`,
      )
      .bind(user, c.week, JSON.stringify(c), Date.now(), user, user, gen),
    ...trims(db, user),
  ]);
}
