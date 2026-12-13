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
      data: { name: l.name, ...(l.mins ? { mins: l.mins } : {}) },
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
const GATE = `p.until IS NULL AND po.created > ?2
  AND EXISTS (SELECT 1 FROM profiles me WHERE me.user = ?1 AND me.until IS NULL)
  AND (po.owner = ?1 OR EXISTS (SELECT 1 FROM follows f WHERE f.follower = ?1 AND f.followee = po.owner AND f.status = 'approved'))
  AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker = ?1 AND b.blocked = po.owner) OR (b.blocker = po.owner AND b.blocked = ?1))
  AND ((po.kind = 'w' AND s.workouts = 1) OR (po.kind = 't' AND s.target = 1) OR (po.kind = 'x' AND s.names = 1))`;
const FROM = 'FROM posts po JOIN profiles p ON p.user = po.owner JOIN shares s ON s.user = po.owner';
/** `who` (a column) may take part on the post: its owner or an approved follower of theirs, and shown. */
const PART = (who: string) => `(${who} = po.owner OR EXISTS (SELECT 1 FROM follows f2 WHERE f2.follower = ${who}
  AND f2.followee = po.owner AND f2.status = 'approved'))
  AND EXISTS (SELECT 1 FROM profiles px WHERE px.user = ${who} AND px.until IS NULL)`;
/** No block either way between the viewer (?1) and `who`. */
const CLEAR = (who: string) =>
  `NOT EXISTS (SELECT 1 FROM blocks b2 WHERE (b2.blocker = ?1 AND b2.blocked = ${who}) OR (b2.blocker = ${who} AND b2.blocked = ?1))`;
const COLS = `po.pid, po.owner, po.kind, po.d, po.data, po.created, p.handle, p.name, s.names AS names_on,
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
      created: c.created,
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
    if (!(await gate(db, user, v.pid, now))) return notFound();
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
    return ok({ ok: true });
  }
  if (typeof v.on !== 'boolean') return refuse(400, 'bad request', 'bad kudos');
  if (!(await gate(db, user, v.pid, now))) return notFound();
  await db
    .prepare(
      v.on
        ? 'INSERT INTO kudos (pid, giver, created) VALUES (?, ?, ?) ON CONFLICT DO NOTHING'
        : 'DELETE FROM kudos WHERE pid = ? AND giver = ?',
    )
    .bind(...(v.on ? [v.pid, user, now] : [v.pid, user]))
    .run();
  return ok({ ok: true });
}
