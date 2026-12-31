// Social, stage 3 (approved 13 Dec): the feed, kudos and comments.
//   GET  /api/social/feed?before=   { posts }  the newest 30 posts you may see (yours and those of people you follow);
//                                   with ?before=<pid>, the 30 after that post, or { posts: [], anchor: false } if you
//                                   may no longer see it
//   GET  /api/social/post/:pid      { post, kudos, comments }  one post, who gave kudos, and its comments
//   POST /api/social/kudos          { pid, on }   give kudos, or take it back
//   POST /api/social/comment        { pid, text } a comment (shared/social.ts commentText: no links, no @, 280 at most)
//   POST /api/social/uncomment      { cid }       deletes a comment: your own, or any on your own post
//   POST /api/social/unpost         { pid }       deletes one of your own posts, with its kudos and comments; a
//                                                 note (posts_gone: a fingerprint of which post) stops the card
//                                                 making it again
// A post is made from the card the owner's own app sends (cards.ts), never from anyone's documents: a workout finished,
// the week's study target hit, an exam sat or a plan finished. The card is already filtered by "What I share", so a
// post is only made for an area switched on, and is shown only while that area is on.
//
// postGate is the one gate. Every read of a post, and every kudos or comment on one, goes through it: the viewer is
// the owner, or an approved follower of theirs, with no block either way, both shown (not paused by a delete), the
// post's area switched on now, and the post less than 8 weeks old. Kudos and comments count and show only from the
// post's owner and their approved followers (so removing or blocking someone hides theirs), and a comment by someone
// blocked either way with the viewer is left out for that viewer. People are named only by @handle and name.
import { type Card, commentText } from '../shared/social.ts';
import { type ApiResult, type Db, overLimit, refuse } from './api.ts';
import { json } from './headers.ts';

/** How long posts are kept, in weeks. */
export const POST_WEEKS = 8;
const POST_MS = POST_WEEKS * 7 * 86_400_000;
/** The most posts one person can have at once (a brake on runaway use; a busy week makes a dozen). */
const MAX_POSTS = 300;
const FEED_CAP = 30;
const LIST_CAP = 200;

const ok = (body: unknown): ApiResult => ({ res: json(200, body) });
const notFound = (): ApiResult => refuse(404, 'not found', 'not found');
const isPid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{16}$/.test(v);
const isCid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{24}$/.test(v);

/** A post's key among its owner's: one per workout (day and name), per week's target, per exam or plan finished. */
type Made = { key: string; kind: 'w' | 't' | 'x'; d: string; data: Record<string, unknown> };
/** The posts a card makes (it holds only the areas switched on). */
export function postsFrom(c: Card, today: string): Made[] {
  const out: Made[] = [];
  if (c.workouts) {
    const l = c.workouts.last;
    out.push({
      key: `w|${l.d}|${l.name}`,
      kind: 'w',
      d: l.d,
      data: {
        name: l.name,
        ...(l.mins ? { mins: l.mins } : {}),
        ...(l.sets ? { sets: l.sets } : {}),
        ...(l.bests ? { bests: l.bests } : {}),
        ...(l.best ? { best: l.best } : {}),
      },
    });
  }
  if (c.target)
    out.push({ key: `t|${c.week}`, kind: 't', d: today < c.week ? c.week : today, data: { hit: c.names?.hit ?? [] } });
  for (const x of c.names?.done ?? [])
    out.push({
      key: `x|${x.plan}|${x.exam ?? ''}|${x.d}`,
      kind: 'x',
      d: x.d,
      data: { plan: x.plan, ...(x.exam ? { exam: x.exam } : {}), ...(x.end ? { end: true } : {}) },
    });
  return out;
}

/** What a deleted post's note keeps of it (posts_gone.key): a SHA-256 of the owner and the post's key, so the note
 *  doesn't show the workout, plan or exam name or the day (though someone who guessed them could check). */
async function goneKey(owner: string, key: string): Promise<string> {
  const h = new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`slancio post\n${owner}\n${key}`)),
  );
  return [...h].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Keeps the posts a card makes: new ones added, a workout's length brought up to date, none past the cap. */
export async function recordPosts(db: Db, user: string, c: Card, today: string, now = Date.now()): Promise<void> {
  const made = postsFrom(c, today);
  if (!made.length) return;
  const gone = await Promise.all(made.map((m) => goneKey(user, m.key)));
  const stmts = made.map((m, i) =>
    db
      .prepare(
        `INSERT INTO posts (owner, key, kind, d, data, created) SELECT ?1, ?2, ?3, ?4, ?5, ?6
         WHERE (SELECT COUNT(*) FROM posts WHERE owner = ?1) < ${MAX_POSTS}
           AND NOT EXISTS (SELECT 1 FROM posts_gone WHERE owner = ?1 AND key = ?7)
         ON CONFLICT(owner, key) DO UPDATE SET data = excluded.data WHERE posts.kind = 'w'`,
      )
      .bind(user, m.key, m.kind, m.d, JSON.stringify(m.data), now, gone[i]),
  );
  await db.batch(stmts);
}

/* ---------- the gate ---------- */
/** The viewer (?1) may see the post `po`: owner or approved follower, no block either way, both shown, the area on
 *  now, and recent (?2 is the oldest `created` kept). Needs `po` (posts), `p` (the owner's profile) and `s` (shares). */
const GATE = `po.created > ?2
  AND EXISTS (SELECT 1 FROM profiles me WHERE me.user = ?1)
  AND (po.owner = ?1 OR EXISTS (SELECT 1 FROM follows f WHERE f.follower = ?1 AND f.followee = po.owner AND f.status = 'approved'))
  AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker = ?1 AND b.blocked = po.owner) OR (b.blocker = po.owner AND b.blocked = ?1))
  AND ((po.kind = 'w' AND s.workouts = 1) OR (po.kind = 't' AND s.target = 1) OR (po.kind = 'x' AND s.names = 1))`;
const FROM = 'FROM posts po JOIN profiles p ON p.user = po.owner JOIN shares s ON s.user = po.owner';
/** `who` (a column) may take part on the post: its owner or an approved follower of theirs, and shown. */
const PART = (who: string) => `(${who} = po.owner OR EXISTS (SELECT 1 FROM follows f2 WHERE f2.follower = ${who}
  AND f2.followee = po.owner AND f2.status = 'approved'))
  AND EXISTS (SELECT 1 FROM profiles px WHERE px.user = ${who})`;
/** No block either way between the viewer (?1) and `who`. */
const CLEAR = (who: string) =>
  `NOT EXISTS (SELECT 1 FROM blocks b2 WHERE (b2.blocker = ?1 AND b2.blocked = ${who}) OR (b2.blocker = ${who} AND b2.blocked = ?1))`;
const COLS = `po.pid, po.owner, po.kind, po.d, po.data, po.created, p.handle, p.name, s.names AS names_on,
  s.tops AS tops_on,
  (SELECT json_object('name', pc.name, 'text', c.text) FROM comments c JOIN profiles pc ON pc.user = c.author
    WHERE c.pid = po.pid AND ${PART('c.author')} AND ${CLEAR('c.author')}
    ORDER BY c.created DESC, c.rowid DESC LIMIT 1) AS latest,
  (SELECT v FROM pics WHERE pics.user = po.owner) AS pic,
  (SELECT COUNT(*) FROM kudos k WHERE k.pid = po.pid AND ${PART('k.giver')} AND ${CLEAR('k.giver')}) AS kudos,
  EXISTS (SELECT 1 FROM kudos k WHERE k.pid = po.pid AND k.giver = ?1) AS given,
  (SELECT COUNT(*) FROM comments c WHERE c.pid = po.pid AND ${PART('c.author')} AND ${CLEAR('c.author')}) AS comments`;
type Row = {
  pid: string;
  owner: string;
  kind: 'w' | 't' | 'x';
  d: string;
  data: string;
  created: number;
  handle: string;
  name: string;
  names_on: number;
  tops_on: number;
  latest: string | null;
  pic: number | null;
  kudos: number;
  given: number;
  comments: number;
};
/** A post as the app gets it: never the owner's key, and never when it was made (that is when the owner's phone sent
 *  its card, which says when they opened the app); its day is enough. The target post names plans only while names
 *  is on. */
function shown(r: Row, viewer: string) {
  let data: Record<string, unknown> = {};
  try {
    data = JSON.parse(r.data) as Record<string, unknown>;
  } catch {
    /* nothing to show */
  }
  if (r.kind === 't') data = r.names_on === 1 && Array.isArray(data.hit) && data.hit.length ? { hit: data.hit } : {};
  // A workout's best set shows only while "Heaviest lifts" is on (combined review, 14 Dec).
  if (r.kind === 'w' && r.tops_on !== 1) delete data.best;
  let latest: { name: string; text: string } | null = null;
  try {
    latest = r.latest ? (JSON.parse(r.latest) as { name: string; text: string }) : null;
  } catch {
    /* none */
  }
  return {
    pid: r.pid,
    handle: r.handle,
    name: r.name,
    ...(typeof r.pic === 'number' ? { pic: r.pic } : {}),
    kind: r.kind,
    d: r.d,
    data,
    kudos: r.kudos,
    given: r.given === 1,
    comments: r.comments,
    own: r.owner === viewer,
    ...(latest ? { latest: { name: latest.name, text: latest.text } } : {}),
  };
}
/** The post `pid` if `viewer` may see it (the gate), else null. */
async function gate(db: Db, viewer: string, pid: string, now: number): Promise<Row | null> {
  return db
    .prepare(`SELECT ${COLS} ${FROM} WHERE po.pid = ?3 AND ${GATE}`)
    .bind(viewer, now - POST_MS, pid)
    .first<Row>();
}

/* ---------- the routes ---------- */
/** The feed's order: newest day first, then newest made, then by id (so every post has one place). */
const ORDER = 'ORDER BY po.d DESC, po.created DESC, po.pid DESC';
/** GET /api/social/feed[?before=<pid>]: the newest posts, or those after the post `before` (which must be one the
 *  viewer may still see; if not, no posts and `anchor: false`, so the app starts from an earlier one). */
export async function readFeed(db: Db, viewer: string, url: URL, now = Date.now()): Promise<ApiResult> {
  if (overLimit(viewer, 'read')) return refuse(429, 'too many requests', 'rate limit');
  const before = url.searchParams.get('before');
  let after = '',
    from: [string, number, string] | [] = [];
  if (before !== null) {
    const at = isPid(before) ? await gate(db, viewer, before, now) : null;
    // Not one the viewer may see (any more): nothing, and the answer says so, so the app starts from an earlier one.
    if (!at) return ok({ posts: [], anchor: false });
    after = 'AND (po.d, po.created, po.pid) < (?3, ?4, ?5)';
    from = [at.d, at.created, at.pid];
  }
  const { results } = await db
    .prepare(`SELECT ${COLS} ${FROM} WHERE ${GATE} ${after} ${ORDER} LIMIT ${FEED_CAP}`)
    .bind(viewer, now - POST_MS, ...from)
    .all<Row>();
  return ok({ posts: results.map((r) => shown(r, viewer)) });
}

/** GET /api/social/post/:pid. */
export async function readPost(db: Db, viewer: string, pid: string, now = Date.now()): Promise<ApiResult> {
  if (overLimit(viewer, 'read')) return refuse(429, 'too many requests', 'rate limit');
  if (!isPid(pid)) return notFound();
  const r = await gate(db, viewer, pid, now);
  if (!r) return notFound();
  const kudos = await db
    .prepare(
      `SELECT pk.handle, pk.name, (SELECT v FROM pics WHERE pics.user = k.giver) AS pic
       FROM kudos k JOIN posts po ON po.pid = k.pid JOIN profiles pk ON pk.user = k.giver
       WHERE k.pid = ?2 AND ${PART('k.giver')} AND ${CLEAR('k.giver')} ORDER BY k.created, k.rowid LIMIT ${LIST_CAP}`,
    )
    .bind(viewer, pid)
    .all<{ handle: string; name: string; pic: number | null }>();
  const comments = await db
    .prepare(
      `SELECT c.cid, c.author, c.text, c.created, pc.handle, pc.name, (SELECT v FROM pics WHERE pics.user = c.author) AS pic
       FROM comments c JOIN posts po ON po.pid = c.pid JOIN profiles pc ON pc.user = c.author
       WHERE c.pid = ?2 AND ${PART('c.author')} AND ${CLEAR('c.author')} ORDER BY c.created, c.rowid LIMIT ${LIST_CAP}`,
    )
    .bind(viewer, pid)
    .all<{
      cid: string;
      author: string;
      text: string;
      created: number;
      handle: string;
      name: string;
      pic: number | null;
    }>();
  const pic = (v: number | null) => (typeof v === 'number' ? { pic: v } : {});
  return ok({
    post: shown(r, viewer),
    kudos: kudos.results.map((k) => ({ handle: k.handle, name: k.name, ...pic(k.pic) })),
    comments: comments.results.map((c) => ({
      cid: c.cid,
      handle: c.handle,
      name: c.name,
      ...pic(c.pic),
      text: c.text,
      // To the minute, as the bell's (security D-09): when someone commented, never exactly when they were active.
      created: Math.floor(c.created / 60_000) * 60_000,
      mine: c.author === viewer,
      canDelete: c.author === viewer || r.owner === viewer,
    })),
  });
}

/** POST /api/social/kudos | comment | uncomment | unpost, once social.ts has checked the change (site, account, JSON,
 *  size). */
export async function changePost(
  db: Db,
  user: string,
  what: 'kudos' | 'comment' | 'uncomment' | 'unpost',
  v: Record<string, unknown>,
  now = Date.now(),
): Promise<ApiResult> {
  if (what === 'unpost') {
    // Only your own: anyone else's, or an id nobody has, is the same "not found".
    if (!isPid(v.pid)) return notFound();
    const p = await db
      .prepare('SELECT key FROM posts WHERE pid = ? AND owner = ?')
      .bind(v.pid, user)
      .first<{ key: string }>();
    if (!p) return notFound();
    // The note only while the post is still there: a delete of the account landing meanwhile leaves none behind.
    await db.batch([
      db
        .prepare(
          `INSERT INTO posts_gone (owner, key, created) SELECT ?1, ?2, ?3
           WHERE EXISTS (SELECT 1 FROM posts WHERE pid = ?4 AND owner = ?1) ON CONFLICT DO NOTHING`,
        )
        .bind(user, await goneKey(user, p.key), now, v.pid),
      db.prepare('DELETE FROM kudos WHERE pid = ?').bind(v.pid),
      db.prepare('DELETE FROM comments WHERE pid = ?').bind(v.pid),
      db.prepare('DELETE FROM posts WHERE pid = ? AND owner = ?').bind(v.pid, user),
    ]);
    return ok({ ok: true });
  }
  if (what === 'uncomment') {
    if (!isCid(v.cid)) return notFound();
    const c = await db
      .prepare('SELECT pid, author FROM comments WHERE cid = ?')
      .bind(v.cid)
      .first<{ pid: string; author: string }>();
    // Yours (always, even once you no longer follow), or on your own post (while you may see it); anything else is the
    // same "not found" as no comment at all.
    const r = c && c.author !== user ? await gate(db, user, c.pid, now) : null;
    if (!c || (c.author !== user && r?.owner !== user)) return notFound();
    await db.prepare('DELETE FROM comments WHERE cid = ?').bind(v.cid).run();
    return ok({ ok: true });
  }
  if (!isPid(v.pid)) return notFound();
  if (what === 'comment') {
    const text = commentText(v.text);
    if (text === null) return refuse(400, 'bad comment', 'bad comment');
    if (overLimit(user, 'comment')) return refuse(429, 'too many requests', 'rate limit');
    const post = await gate(db, user, v.pid, now);
    if (!post) return notFound();
    // At most LIST_CAP comments on a post. Only those that show count (13 Dec): from the owner or an approved follower
    // of theirs, shown (not paused by a delete), with no block between them and the owner. (Hidden ones that come back,
    // with a re-approval, an unblock or a restore, can take a post over the limit; its page shows the first LIST_CAP.)
    const r = (await db
      .prepare(
        `INSERT INTO comments (pid, author, text, created) SELECT ?1, ?2, ?3, ?4
         WHERE (SELECT COUNT(*) FROM comments c JOIN posts po ON po.pid = c.pid
                WHERE c.pid = ?1 AND ${PART('c.author')}
                  AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker = po.owner AND b.blocked = c.author)
                       OR (b.blocker = c.author AND b.blocked = po.owner))) < ${LIST_CAP}`,
      )
      .bind(v.pid, user, text, now)
      .run()) as { meta?: { changes?: number } } | null;
    if (!r?.meta?.changes) return refuse(409, 'post full', 'too many comments');
    // The owner hears of it (stage 4), unless it is their own.
    return withNote(ok({ ok: true }), post.owner, user, 'c');
  }
  if (typeof v.on !== 'boolean') return refuse(400, 'bad request', 'bad kudos');
  const post = await gate(db, user, v.pid, now);
  if (!post) return notFound();
  const k = (await db
    .prepare(
      v.on
        ? 'INSERT INTO kudos (pid, giver, created) VALUES (?, ?, ?) ON CONFLICT DO NOTHING'
        : 'DELETE FROM kudos WHERE pid = ? AND giver = ?',
    )
    .bind(...(v.on ? [v.pid, user, now] : [v.pid, user]))
    .run()) as { meta?: { changes?: number } } | null;
  // Only new kudos is news (not one taken back, or given again while still there).
  return v.on && k?.meta?.changes ? withNote(ok({ ok: true }), post.owner, user, 'k') : ok({ ok: true });
}
/** A Friends notification for `owner` with the answer (stage 4): never for something people did themselves. */
const withNote = (r: ApiResult, owner: string, actor: string, kind: 'k' | 'c'): ApiResult =>
  owner === actor ? r : { ...r, notify: { to: owner, kind } };

/* ---------- the bell (stage 4, approved 13 Dec) ---------- */
/** How far back the bell looks for kudos and comments (a request waiting stays until it is answered). */
export const BELL_MS = 14 * 86_400_000;
/** The most the bell lists. */
export const BELL_CAP = 30;
/** The post's area is still shared by its owner (as the gate asks): a post in one switched off since can't be opened,
 *  so it isn't listed (review r1). */
const SHARED = `EXISTS (SELECT 1 FROM shares s WHERE s.user = po.owner
  AND ((po.kind = 'w' AND s.workouts = 1) OR (po.kind = 't' AND s.target = 1) OR (po.kind = 'x' AND s.names = 1)))`;
/** What the bell lists for ?1 (the owner), from ?2 (two weeks ago): requests waiting from people shown; kudos and
 *  comments on their posts from the owner's approved followers who are shown, with no block either way (as the post's
 *  page shows them), never their own; and (31 Dec) shopping lists shared with them, waiting for an answer ('l': who
 *  shared it, the list's id in the pid column and its name in the text column). One row each: kind, who, the post
 *  (kudos and comments), the comment, when. */
const BELL = `
  SELECT 'r' AS kind, p.handle, p.name, (SELECT v FROM pics WHERE pics.user = p.user) AS pic,
         NULL AS pid, NULL AS text, NULL AS pkind, NULL AS pdata, NULL AS pd, f.created AS at
    FROM follows f JOIN profiles p ON p.user = f.follower
   WHERE f.followee = ?1 AND f.status = 'pending'
  UNION ALL
  SELECT 'k', p.handle, p.name, (SELECT v FROM pics WHERE pics.user = p.user),
         po.pid, NULL, po.kind, po.data, po.d, k.created
    FROM kudos k JOIN posts po ON po.pid = k.pid JOIN profiles p ON p.user = k.giver
   WHERE po.owner = ?1 AND k.giver <> ?1 AND k.created > ?2 AND ${SHARED} AND ${PART('k.giver')} AND ${CLEAR('k.giver')}
  UNION ALL
  SELECT 'c', p.handle, p.name, (SELECT v FROM pics WHERE pics.user = p.user),
         po.pid, c.text, po.kind, po.data, po.d, c.created
    FROM comments c JOIN posts po ON po.pid = c.pid JOIN profiles p ON p.user = c.author
   WHERE po.owner = ?1 AND c.author <> ?1 AND c.created > ?2 AND ${SHARED} AND ${PART('c.author')} AND ${CLEAR('c.author')}
  UNION ALL
  SELECT 'l', p.handle, p.name, (SELECT v FROM pics WHERE pics.user = p.user),
         m.list, l.name, NULL, NULL, NULL, m.created
    FROM list_members m JOIN lists l ON l.id = m.list JOIN profiles p ON p.user = l.owner
   WHERE m.user = ?1 AND m.status = 'invited' AND ${CLEAR('l.owner')}`;
interface BellRow {
  kind: 'r' | 'k' | 'c' | 'l';
  handle: string;
  name: string;
  pic: number | null;
  pid: string | null;
  text: string | null;
  pkind: string | null;
  pdata: string | null;
  pd: string | null;
  at: number;
}
/** What the bell says of the post: a workout's name, an exam's; a study target's plan names never (as on the feed
 *  while names are off), just that it was hit. */
function bellData(kind: string | null, raw: string | null): Record<string, unknown> {
  if (kind === 't' || !raw) return {};
  try {
    const d = JSON.parse(raw) as unknown;
    return d && typeof d === 'object' && !Array.isArray(d) ? (d as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
/** When `user` last opened the bell (0: never). */
const seenAt = async (db: Db, user: string): Promise<number> =>
  (await db.prepare('SELECT at FROM social_seen WHERE user = ?').bind(user).first<{ at: number }>())?.at ?? 0;
/** How many of the bell's items came after it was last opened (for the dot, on Friends' own answer). */
export async function unseenCount(db: Db, user: string, now = Date.now()): Promise<number> {
  const r = await db
    .prepare(`SELECT COUNT(*) AS n FROM (${BELL}) WHERE at > ?3`)
    .bind(user, now - BELL_MS, await seenAt(db, user))
    .first<{ n: number }>();
  return Math.min(r?.n ?? 0, BELL_CAP);
}
/** GET /api/social/activity: the bell's items, newest first, and when it was last opened. */
export async function readActivity(db: Db, user: string, now = Date.now()): Promise<ApiResult> {
  if (overLimit(user, 'read')) return refuse(429, 'too many requests', 'rate limit');
  const { results } = await db
    .prepare(`SELECT * FROM (${BELL}) ORDER BY at DESC LIMIT ${BELL_CAP}`)
    .bind(user, now - BELL_MS)
    .all<BellRow>();
  const items = results.map((x) => ({
    kind: x.kind,
    handle: x.handle,
    name: x.name,
    ...(typeof x.pic === 'number' ? { pic: x.pic } : {}),
    // A shopping list's invite: its id and name.
    ...(x.kind === 'l'
      ? { list: x.pid, text: x.text }
      : {
          ...(x.pid ? { pid: x.pid, post: { kind: x.pkind, d: x.pd, data: bellData(x.pkind, x.pdata) } } : {}),
          ...(x.text ? { text: x.text } : {}),
        }),
    // To the minute: "5 min ago" needs no more (review r1).
    at: Math.floor(x.at / 60_000) * 60_000,
  }));
  return ok({ items, seen: await seenAt(db, user) });
}
/** POST /api/social/seen { upTo }: the bell was opened, and what it showed, up to `upTo` (the newest item's time) is
 *  seen. Anything that came after it was loaded stays new (review r1). Never later than now, and never back. */
export async function markSeen(db: Db, user: string, upTo: unknown, now = Date.now()): Promise<ApiResult> {
  if (overLimit(user, 'write')) return refuse(429, 'too many requests', 'rate limit');
  if (typeof upTo !== 'number' || !Number.isFinite(upTo) || upTo < 0) return refuse(400, 'bad request', 'bad seen');
  // The list gives times to the minute: the end of that minute, so the item itself counts as seen.
  const at = Math.min(now, Math.floor(upTo / 60_000) * 60_000 + 59_999);
  await db
    .prepare(
      'INSERT INTO social_seen (user, at) VALUES (?, ?) ON CONFLICT(user) DO UPDATE SET at = MAX(social_seen.at, excluded.at)',
    )
    .bind(user, at)
    .run();
  return ok({ ok: true });
}
