// Social: find people and approve followers (stage 1), and what you share with them (stage 2: a weekly card your own
// app builds from your own data, cards.ts). Beyond their @handle and display name (the app draws the initial from the
// name), people see only the card areas someone has switched on, and only once approved. People are named to each
// other only by @handle: the email each row is keyed on (the signed-in email in lower case, as for the documents)
// never leaves the server.
//   GET  /api/social              your profile (or that Friends is paused after a delete), requests, following,
//                                  followers, blocked, and the counts
//   PUT  /api/social/me           { handle, name }  choose or change your handle and name (anyone can find you by
//                                  either: there is no switch for it since 13 Dec; `findable` from an older app is ignored)
//   GET  /api/social/search?q=    up to 20 people you may find: by any part of a handle (two characters at least), or
//                                  by the start of a name or of a word in it (three at least; 14 Dec)
//   GET  /api/social/handle?h=    { free }  whether a handle can be taken, without taking it (set-up, 14 Dec)
//   GET  /api/social/p/:handle    one person's name and handle, and where you stand with them; once you follow them
//                                  (approved), their card for this week (null: nothing shared this week)
//   GET  /api/social/share        { share }  what you share (null until you have saved "What I share")
//   PUT  /api/social/share        { workouts, tops, target, names, protein }  the switches, all five
//   PUT  /api/social/card         your card for this week (shared/social.ts Card), from your own app
//   GET  /api/social/cards        { cards: [{ handle, card }] }  this week's card of each person you follow
//   POST /api/social/request | cancel | approve | decline | unfollow | remove | block | unblock   { handle, since? }
//   POST /api/social/unblock      { ref }   lifts a block on someone who has since left (their row in Blocked)
//   PUT | DELETE /api/social/pic, GET /api/social/pic/:handle   your profile picture, and others' (pics.ts); each
//                                  person in a list or a profile has `pic` (its version) when they have one
//   GET  /api/social/feed[?before=<pid>]   { posts }  your posts and those of people you follow (posts.ts)
//   GET  /api/social/post/:pid    { post, kudos, comments }  one post, with who gave kudos and its comments
//   POST /api/social/kudos { pid, on } | comment { pid, text } | uncomment { cid }   on a post you may see
//   POST /api/social/unpost { pid }   deletes one of your own posts
// Every change comes from this site, for the signed-in account (api.ts checkWrite), and acts only on that person's own
// follows and blocks, or their own switches and card. Every query uses bound parameters. Search, a profile and trying
// a handle share a stricter rate limit than the rest, and sending a card has a budget of its own. Every read of a card
// goes through one permission check (cards.ts readCards). An answer never says whether a handle exists for someone you can't see, or that someone is
// paused: that is the same "not found" as for a handle nobody has (and unblock always says yes).
// `since`, from a list: when the follow or request on that row began. Unfollow, Remove and Block then act only if that
// is still the follow between you, so a handle that has changed hands since the list was drawn is "not found".
import {
  CARD_MAX,
  filterCard,
  isHandle,
  parseCard,
  parseShare,
  SEARCH_CAP,
  searchQuery,
  socialName,
  fold,
} from '../shared/social.ts';
import { cleanName } from '../shared/model/validate.ts';
import { type ApiResult, checkWrite, type Db, isJsonType, overLimit, readBody, refuse, sameGen } from './api.ts';
import { readCards, readShare, weekNow, writeCard, writeShare } from './cards.ts';
import { json } from './headers.ts';
import { changePic, servePic } from './pics.ts';
import { changePost, markSeen, readActivity, readFeed, readPost, recordPosts, unseenCount } from './posts.ts';
import { localNow } from './push.ts';
import { ensureSocialTables, HOLD_MS, handleOwner } from './socialdb.ts';

const MAX_BODY = 1024;
/** The most people one person can follow or ask to follow at once: a brake on runaway use. */
export const MAX_FOLLOWING = 500;
/** The most rows a list returns (the counts are always the whole number). */
const LIST_CAP = 1000;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const ok = (body: unknown): ApiResult => ({ res: json(200, body) });

type Person = { handle: string; name: string; since?: number; pic?: number | null };
type Me = { handle: string; name: string; until: number | null; pic: number | null };
/** A person's picture version, for a row whose person is in column `col`. */
const PIC = (col: string) => `(SELECT v FROM pics WHERE pics.user = ${col}) AS pic`;
/** `pic` only when there is one. */
const withPic = <T extends object>(x: T, pic: number | null | undefined): T & { pic?: number } =>
  typeof pic === 'number' ? { ...x, pic } : x;
type State = 'none' | 'requested' | 'following';
const stateOf = (status: unknown): State =>
  status === 'approved' ? 'following' : status === 'pending' ? 'requested' : 'none';

/** Shown to others: a profile not hidden by a delete. */
const SHOWN = 'until IS NULL';
/** No block either way between ? and the user in column `col`. Takes (me, me). */
const unblocked = (col: string) =>
  `NOT EXISTS (SELECT 1 FROM blocks WHERE (blocker = ? AND blocked = ${col}) OR (blocker = ${col} AND blocked = ?))`;

const readMe = (db: Db, user: string) =>
  db
    .prepare(`SELECT handle, name, until, ${PIC('profiles.user')} FROM profiles WHERE user = ?`)
    .bind(user)
    .first<Me>();
/** Someone by handle, if they are shown to anyone at all. Their key stays here. */
const shownByHandle = (db: Db, handle: string) =>
  db
    .prepare(`SELECT user, handle, name FROM profiles WHERE handle = ? AND ${SHOWN}`)
    .bind(handle)
    .first<{ user: string; handle: string; name: string }>();

/** Your own profile, shown: or why you can't act yet (none chosen, or paused while deleted data is kept). */
async function needMe(db: Db, user: string): Promise<Me | ApiResult> {
  const me = await readMe(db, user);
  if (!me) return refuse(409, 'no profile', 'no social profile');
  if (me.until !== null) return refuse(409, 'paused', 'social paused');
  return me;
}
const failed = (v: unknown): v is ApiResult => isObj(v) && v.res instanceof Response;

/** Checks a change and reads its body: same site, right account, JSON, small, an object. */
async function readChange(
  request: Request,
  url: URL,
  user: string,
  max = MAX_BODY,
): Promise<ApiResult | Record<string, unknown>> {
  const bad = checkWrite(request, url, user);
  if (bad) return bad;
  if (!isJsonType(request.headers.get('Content-Type'))) return refuse(415, 'json only', 'not json');
  if (overLimit(user, 'write')) return refuse(429, 'too many requests', 'rate limit');
  const b = await readBody(request, max);
  if (b.tooBig) return refuse(413, 'too large', 'too large');
  if (!isObj(b.value)) return refuse(400, 'bad request', 'bad social body');
  return b.value;
}

/** GET /api/social. */
async function mine(db: Db, user: string): Promise<ApiResult> {
  if (overLimit(user, 'read')) return refuse(429, 'too many requests', 'rate limit');
  const empty = {
    requests: [],
    following: [],
    followers: [],
    blocked: [],
    counts: { requests: 0, following: 0, followers: 0 },
  };
  const me = await readMe(db, user);
  if (!me) return ok({ me: null, ...empty });
  if (me.until !== null) return ok({ me: null, paused: { until: me.until }, ...empty });
  // Each list: the other person shown (not hidden by a delete), by handle and name only; for a follow or request,
  // when it began (`since`), which a change from the list sends back.
  const list = (sql: string) =>
    db
      .prepare(`${sql} ORDER BY p.handle LIMIT ${LIST_CAP}`)
      .bind(user)
      .all<Person>()
      .then((r) =>
        r.results.map((x) =>
          withPic(
            typeof x.since === 'number'
              ? { handle: x.handle, name: x.name, since: x.since }
              : { handle: x.handle, name: x.name },
            x.pic,
          ),
        ),
      );
  const count = async (sql: string): Promise<number> =>
    (await db.prepare(`SELECT COUNT(*) AS n ${sql}`).bind(user).first<{ n: number }>())?.n ?? 0;
  const IN = `FROM follows f JOIN profiles p ON p.user = f.follower AND p.${SHOWN} WHERE f.followee = ?`;
  const OUT = `FROM follows f JOIN profiles p ON p.user = f.followee AND p.${SHOWN} WHERE f.follower = ?`;
  const requests = `${IN} AND f.status = 'pending'`,
    followers = `${IN} AND f.status = 'approved'`,
    following = `${OUT} AND f.status = 'approved'`;
  // Blocked: each person shown, by handle and name; and anyone who has since left Slancio (no profile now; the block
  // stays, socialdb.ts) only as "left" with the block's random ref, so it can be lifted without naming them.
  const blocked = (
    await db
      .prepare(
        `SELECT p.handle, p.name, b.ref FROM blocks b LEFT JOIN profiles p ON p.user = b.blocked
         WHERE b.blocker = ? AND (p.user IS NULL OR p.${SHOWN})
         ORDER BY p.handle IS NULL, p.handle, b.ref LIMIT ${LIST_CAP}`,
      )
      .bind(user)
      .all<{ handle: string | null; name: string | null; ref: string }>()
  ).results.map((x) =>
    x.handle !== null && x.name !== null ? { handle: x.handle, name: x.name } : { left: true, ref: x.ref },
  );
  return ok({
    me: withPic({ handle: me.handle, name: me.name }, me.pic),
    requests: await list(`SELECT p.handle, p.name, f.created AS since, ${PIC('p.user')} ${requests}`),
    following: await list(`SELECT p.handle, p.name, f.created AS since, ${PIC('p.user')} ${following}`),
    followers: await list(`SELECT p.handle, p.name, f.created AS since, ${PIC('p.user')} ${followers}`),
    blocked,
    counts: { requests: await count(requests), following: await count(following), followers: await count(followers) },
    // How many of the bell's items came since it was last opened (stage 4): the dot on Home and Feed.
    unseen: await unseenCount(db, user),
  });
}

/** One name everywhere, set once (owner, 15 and 16 Dec; security B-04): the name in the person's plan, as Friends
 *  shows it, or null while the plan has none (or one Friends can't show), when the name typed for Friends is taken.
 *  Built as the app builds it (areas.ts fullName): an older plan with a first name only keeps a Friends name that
 *  starts with it. */
async function planName(db: Db, user: string, had: string | undefined): Promise<string | null> {
  const row = await db
    .prepare("SELECT data FROM docs WHERE user = ? AND name = 'cfg'")
    .bind(user)
    .first<{ data: string }>();
  let s: Record<string, unknown> = {};
  try {
    const c = JSON.parse(row?.data ?? '{}') as { settings?: unknown };
    if (c.settings && typeof c.settings === 'object') s = c.settings as Record<string, unknown>;
  } catch {
    return null;
  }
  const first = cleanName(s.name);
  if (!first) return null;
  if (s.lastName === undefined && had?.startsWith(`${first} `)) return socialName(had);
  return socialName([first, cleanName(s.lastName)].filter(Boolean).join(' '));
}

/** PUT /api/social/me. */
async function setMe(request: Request, db: Db, url: URL, user: string): Promise<ApiResult> {
  const v = await readChange(request, url, user);
  if (failed(v)) return v;
  if (!isHandle(v.handle)) return refuse(400, 'bad handle', 'bad handle');
  const sent = socialName(v.name);
  if (sent === null) return refuse(400, 'bad name', 'bad name');
  const handle = v.handle,
    me = await readMe(db, user);
  if (me && me.until !== null) return refuse(409, 'paused', 'social paused');
  const name = (await planName(db, user, me?.name)) ?? sent;
  // Trying a handle that isn't already yours says whether it is taken: a look-up, on search's budget.
  if (handle !== me?.handle && overLimit(user, 'search')) return refuse(429, 'too many requests', 'rate limit');
  // Everyone can be found (13 Dec): the column stays 1 (older rows may say 0; nothing reads it).
  const findable = 1;
  const taken = (): ApiResult => refuse(409, 'handle taken', 'handle taken');
  const holder = await db.prepare('SELECT user FROM profiles WHERE handle = ?').bind(handle).first<{ user: string }>();
  if (holder && holder.user !== user) return taken();
  // A handle someone else let go in the last 30 days is held for them (socialdb.ts).
  const owner = await handleOwner(user),
    at = Date.now(),
    heldFrom = at - HOLD_MS;
  const NOT_HELD = 'NOT EXISTS (SELECT 1 FROM held_handles WHERE handle = ? AND owner <> ? AND at > ?)';
  const held = await db
    .prepare('SELECT 1 AS y FROM held_handles WHERE handle = ? AND owner <> ? AND at > ?')
    .bind(handle, owner, heldFrom)
    .first();
  if (held) return taken();
  // Once the handle is yours, nothing is held for it any more.
  const unhold = db
    .prepare(
      'DELETE FROM held_handles WHERE handle = ? AND EXISTS (SELECT 1 FROM profiles WHERE user = ? AND handle = ?)',
    )
    .bind(handle, user, handle);
  try {
    if (!me)
      await db.batch([
        db
          .prepare(
            `INSERT INTO profiles (user, handle, name, fold, findable, created) SELECT ?, ?, ?, ?, ?, ? WHERE ${NOT_HELD}
             ON CONFLICT(user) DO NOTHING`,
          )
          .bind(user, handle, name, fold(name), findable, at, handle, owner, heldFrom),
        unhold,
      ]);
    // Only while not hidden: a delete landing meanwhile leaves the profile as the delete left it. The handle let go is
    // held for you, in the same transaction.
    else
      await db.batch([
        db
          .prepare(
            `INSERT OR REPLACE INTO held_handles (handle, owner, at) SELECT handle, ?, ? FROM profiles
             WHERE user = ? AND handle <> ? AND ${SHOWN} AND ${NOT_HELD}`,
          )
          .bind(owner, at, user, handle, handle, owner, heldFrom),
        db
          .prepare(
            `UPDATE profiles SET handle = ?, name = ?, fold = ?, findable = ? WHERE user = ? AND ${SHOWN} AND ${NOT_HELD}`,
          )
          .bind(handle, name, fold(name), findable, user, handle, owner, heldFrom),
        unhold,
      ]);
  } catch {
    // Someone took the handle at the same moment (the UNIQUE rule refused it).
    return taken();
  }
  const now = await readMe(db, user);
  // No profile yet and none made: the handle was taken or held meanwhile.
  if (!now && !me) return taken();
  if (!now || now.until !== null) return refuse(409, 'paused', 'social paused');
  if (now.handle !== handle) return taken();
  return ok({ me: withPic({ handle: now.handle, name: now.name }, now.pic) });
}

/** A name is found from its start or the start of a word in it, from this many letters (14 Dec): any part of a name
 *  from two letters would let anyone list everyone's names in a few searches. Handles match anywhere, as before. */
const NAME_MIN = 3;
/** GET /api/social/handle?h=. Whether `h` can be yours: nobody else has it and it isn't held for someone else. A
 *  look-up, so on search's budget; it needs no profile (set-up asks before there is one) and claims nothing. */
async function handleFree(db: Db, url: URL, user: string): Promise<ApiResult> {
  if (overLimit(user, 'search')) return refuse(429, 'too many requests', 'rate limit');
  const h = url.searchParams.get('h');
  if (!isHandle(h)) return refuse(400, 'bad handle', 'bad handle');
  const holder = await db.prepare('SELECT user FROM profiles WHERE handle = ?').bind(h).first<{ user: string }>();
  if (holder) return ok({ free: holder.user === user });
  const held = await db
    .prepare('SELECT 1 AS y FROM held_handles WHERE handle = ? AND owner <> ? AND at > ?')
    .bind(h, await handleOwner(user), Date.now() - HOLD_MS)
    .first();
  return ok({ free: !held });
}

/** GET /api/social/search?q=. Anyone shown (everyone can be found), not you, and with no block either way. */
async function search(db: Db, url: URL, user: string): Promise<ApiResult> {
  if (overLimit(user, 'search')) return refuse(429, 'too many requests', 'rate limit');
  const q = searchQuery(url.searchParams.get('q'));
  if (q === null) return refuse(400, 'bad search', 'bad search');
  const me = await needMe(db, user);
  if (failed(me)) return me;
  const { results } = await db
    .prepare(
      `SELECT p.handle, p.name, (SELECT status FROM follows WHERE follower = ? AND followee = p.user) AS status,
         ${PIC('p.user')}
       FROM profiles p
       WHERE p.${SHOWN} AND p.user <> ? AND ${unblocked('p.user')}
         AND (instr(p.handle, ?) > 0
           OR (length(?) >= ${NAME_MIN} AND (instr(p.fold, ?) = 1 OR instr(p.fold, ' ' || ?) > 0 OR instr(p.fold, '-' || ?) > 0)))
       ORDER BY CASE WHEN p.handle = ? THEN 0 WHEN instr(p.handle, ?) = 1 OR instr(p.fold, ?) = 1 THEN 1 ELSE 2 END,
         p.handle
       LIMIT ${SEARCH_CAP}`,
    )
    .bind(user, user, user, user, q, q, q, q, q, q, q, q)
    .all<Person & { status: string | null }>();
  return ok({
    results: results.map((r) => withPic({ handle: r.handle, name: r.name, state: stateOf(r.status) }, r.pic)),
  });
}

/** Someone you may see: shown, not you, and no block either way (everyone can be found). */
async function visible(db: Db, user: string, handle: string) {
  return db
    .prepare(
      `SELECT p.user, p.handle, p.name, (SELECT status FROM follows WHERE follower = ? AND followee = p.user) AS status,
         ${PIC('p.user')}
       FROM profiles p
       WHERE p.handle = ? AND p.${SHOWN} AND p.user <> ? AND ${unblocked('p.user')}`,
    )
    .bind(user, handle, user, user, user)
    .first<{ user: string; handle: string; name: string; status: string | null; pic: number | null }>();
}

/** GET /api/social/p/:handle. A look-up by handle, so on search's budget as well. */
async function profile(db: Db, user: string, handle: string): Promise<ApiResult> {
  if (overLimit(user, 'read') || overLimit(user, 'search')) return refuse(429, 'too many requests', 'rate limit');
  if (!isHandle(handle)) return refuse(400, 'bad handle', 'bad handle');
  const me = await needMe(db, user);
  if (failed(me)) return me;
  const p = await visible(db, user, handle);
  if (!p) return refuse(404, 'not found', 'not found');
  const state = stateOf(p.status);
  // Stage 2: once you follow them, their card, through the one permission check.
  const card = state === 'following' ? ((await readCards(db, user, { handle: p.handle }))[0]?.card ?? null) : undefined;
  return ok({
    profile: withPic({ handle: p.handle, name: p.name, state, ...(card === undefined ? {} : { card }) }, p.pic),
  });
}

/** GET /api/social/pic/:handle: your own, or that of someone you may see (as for a profile); on its own budget. A
 *  look-up that finds no picture to show also uses the search budget, as a look-up by handle does (the app only asks
 *  for pictures it was told exist, so this is rare in use). */
async function pic(db: Db, url: URL, user: string, handle: string): Promise<ApiResult> {
  if (overLimit(user, 'pic')) return refuse(429, 'too many requests', 'rate limit');
  if (!isHandle(handle)) return refuse(400, 'bad handle', 'bad handle');
  const v = url.searchParams.get('v');
  const me = await readMe(db, user);
  let r: ApiResult | null = null;
  if (me && me.until === null) {
    const who = me.handle === handle ? user : (await visible(db, user, handle))?.user;
    if (who) r = await servePic(db, who, v);
  }
  if (r) return r;
  if (overLimit(user, 'search')) return refuse(429, 'too many requests', 'rate limit');
  return refuse(404, 'not found', 'not found');
}

/* ---------- stage 2: what you share ---------- */
/** GET /api/social/share. With no profile yet nothing is shared: null, not an error (readiness R18). */
async function getShare(db: Db, user: string): Promise<ApiResult> {
  if (overLimit(user, 'read')) return refuse(429, 'too many requests', 'rate limit');
  if (!(await readMe(db, user))) return ok({ share: null });
  const me = await needMe(db, user);
  if (failed(me)) return me;
  return ok({ share: await readShare(db, user) });
}
/** PUT /api/social/share: all five switches. An area switched off is gone from what followers see at once. */
async function putShare(request: Request, db: Db, url: URL, user: string): Promise<ApiResult> {
  const v = await readChange(request, url, user);
  if (failed(v)) return v;
  const s = parseShare(v);
  if (!s) return refuse(400, 'bad request', 'bad share');
  const me = await needMe(db, user);
  if (failed(me)) return me;
  await writeShare(db, user, s);
  const now = await readShare(db, user);
  if (!now) return refuse(409, 'paused', 'social paused');
  return ok({ share: now });
}
/** PUT /api/social/card: your own card for this week, from your own app. Checked strictly (shared/social.ts
 *  parseCard) and kept with only the areas switched on. From this site, for this account, from a phone whose copy is
 *  from the latest delete or restore (api.ts sameGen), on a budget of its own. */
async function putCard(request: Request, db: Db, url: URL, user: string): Promise<ApiResult> {
  const bad = checkWrite(request, url, user);
  if (bad) return bad;
  if (!isJsonType(request.headers.get('Content-Type'))) return refuse(415, 'json only', 'not json');
  if (overLimit(user, 'card')) return refuse(429, 'too many requests', 'rate limit');
  const gen = await sameGen(request, db, user);
  if (typeof gen !== 'number') return gen;
  const b = await readBody(request, CARD_MAX);
  if (b.tooBig) return refuse(413, 'too large', 'too large');
  const c = parseCard(b.value, weekNow());
  if (!c) return refuse(400, 'bad card', 'bad card');
  const me = await needMe(db, user);
  if (failed(me)) return me;
  const s = await readShare(db, user);
  if (!s) return refuse(409, 'not sharing', 'not sharing');
  const kept = filterCard(c, s);
  await writeCard(db, user, kept, gen);
  // Stage 3: the posts this card makes (posts.ts), from the same areas switched on.
  await recordPosts(db, user, kept, localNow(new Date(), 'Europe/London').date);
  return ok({ ok: true });
}
/** GET /api/social/cards: this week's card of everyone you follow (approved), through the one permission check. */
async function followingCards(db: Db, user: string): Promise<ApiResult> {
  if (overLimit(user, 'read')) return refuse(429, 'too many requests', 'rate limit');
  const me = await needMe(db, user);
  if (failed(me)) return me;
  return ok({ cards: await readCards(db, user, 'following') });
}

const notFound = (): ApiResult => refuse(404, 'not found', 'not found');
/** Whether the row (follower, followee) has this status, and began at `since` if that is given. */
const hasRow = async (db: Db, follower: string, followee: string, status: 'pending' | 'approved', since?: number) =>
  !!(await db
    .prepare(
      `SELECT 1 AS y FROM follows WHERE follower = ? AND followee = ? AND status = ?${since === undefined ? '' : ' AND created = ?'}`,
    )
    .bind(...[follower, followee, status, ...(since === undefined ? [] : [since])])
    .first());

/** Someone you may block: anyone shown who isn't you and isn't blocking you (as for seeing their profile), or someone
 *  you have already blocked. Anyone else is "not found". */
const blockable = (db: Db, user: string, handle: string) =>
  db
    .prepare(
      `SELECT p.user FROM profiles p
       WHERE p.handle = ? AND p.${SHOWN} AND p.user <> ?
         AND NOT EXISTS (SELECT 1 FROM blocks WHERE blocker = p.user AND blocked = ?)`,
    )
    .bind(handle, user, user)
    .first<{ user: string }>();

/** POST /api/social/<what> { handle, since? }. */
async function change(request: Request, db: Db, url: URL, user: string, what: string): Promise<ApiResult> {
  const v = await readChange(request, url, user);
  if (failed(v)) return v;
  if (what === 'unblock' && v.ref !== undefined) {
    // A block on someone who has since left, by its ref (from your Blocked list). Only ever your own block.
    if (typeof v.ref !== 'string' || !/^[0-9a-f]{32}$/.test(v.ref)) return refuse(400, 'bad request', 'bad ref');
    const me = await needMe(db, user);
    if (failed(me)) return me;
    await db.prepare('DELETE FROM blocks WHERE blocker = ? AND ref = ?').bind(user, v.ref).run();
    return ok({ ok: true });
  }
  if (!isHandle(v.handle)) return refuse(400, 'bad handle', 'bad handle');
  const handle = v.handle;
  const since = v.since;
  if (since !== undefined && !(Number.isSafeInteger(since) && (since as number) >= 0))
    return refuse(400, 'bad request', 'bad since');
  const at = since as number | undefined;
  const me = await needMe(db, user);
  if (failed(me)) return me;
  if (handle === me.handle) return refuse(400, 'that is you', 'self');

  if (what === 'request') {
    const them = await visible(db, user, handle);
    if (!them) return notFound();
    if (them.status) return ok({ ok: true, state: stateOf(them.status) });
    const n =
      (await db.prepare('SELECT COUNT(*) AS n FROM follows WHERE follower = ?').bind(user).first<{ n: number }>())?.n ??
      0;
    if (n >= MAX_FOLLOWING) return refuse(409, 'too many', 'social limit');
    // In one statement, so a block or a delete landing meanwhile is still respected.
    const made = (await db
      .prepare(
        `INSERT INTO follows (follower, followee, status, created)
         SELECT ?, p.user, 'pending', ? FROM profiles p
         WHERE p.handle = ? AND p.${SHOWN} AND p.user <> ? AND ${unblocked('p.user')}
           AND EXISTS (SELECT 1 FROM profiles WHERE user = ? AND ${SHOWN})
         ON CONFLICT(follower, followee) DO NOTHING`,
      )
      .bind(user, Date.now(), handle, user, user, user, user)
      .run()) as { meta?: { changes?: number } } | null;
    const now = await visible(db, user, handle);
    if (!now?.status) return notFound();
    const res = ok({ ok: true, state: stateOf(now.status) });
    // A new request: the person asked hears of it (stage 4). Asking again changes nothing, so says nothing.
    return made?.meta?.changes ? { ...res, notify: { to: now.user, kind: 'r' } } : res;
  }

  if (what === 'block') {
    // Anyone you could see. Ends any follow either way; they are not told. From a list, only while the follow on that
    // row is still the one between you.
    const them = await blockable(db, user, handle);
    if (!them) return notFound();
    if (
      at !== undefined &&
      !(await db
        .prepare(
          'SELECT 1 AS y FROM follows WHERE ((follower = ? AND followee = ?) OR (follower = ? AND followee = ?)) AND created = ?',
        )
        .bind(user, them.user, them.user, user, at)
        .first())
    )
      return notFound();
    await db.batch([
      db
        .prepare('DELETE FROM follows WHERE (follower = ? AND followee = ?) OR (follower = ? AND followee = ?)')
        .bind(user, them.user, them.user, user),
      db.prepare('INSERT INTO blocks (blocker, blocked) VALUES (?, ?) ON CONFLICT DO NOTHING').bind(user, them.user),
    ]);
    return ok({ ok: true });
  }
  if (what === 'unblock') {
    // Only your own block, of someone shown. Always the same answer, whether or not there was one or they exist.
    await db
      .prepare(
        `DELETE FROM blocks WHERE blocker = ? AND blocked = (SELECT user FROM profiles WHERE handle = ? AND ${SHOWN})`,
      )
      .bind(user, handle)
      .run();
    return ok({ ok: true });
  }
  const them = await shownByHandle(db, handle);
  if (what === 'approve') {
    // Only a request made to you (followee is you), still waiting, from someone still shown. No request, no such
    // person and someone paused are the same "not found".
    if (them)
      await db
        .prepare(
          `UPDATE follows SET status = 'approved' WHERE follower = ? AND followee = ? AND status = 'pending'
           AND EXISTS (SELECT 1 FROM profiles WHERE user = ? AND ${SHOWN})`,
        )
        .bind(them.user, user, them.user)
        .run();
    if (!them || !(await hasRow(db, them.user, user, 'approved'))) return notFound();
    return ok({ ok: true });
  }
  if (!them) return notFound();

  // The rest end a follow between you and them: (follower, followee) is the row, and one of them is you.
  const row = {
    cancel: [user, them.user, 'pending'],
    unfollow: [user, them.user, 'approved'],
    decline: [them.user, user, 'pending'],
    remove: [them.user, user, 'approved'],
  } as const;
  const r = Object.hasOwn(row, what) ? row[what as keyof typeof row] : undefined;
  if (!r) return notFound();
  const [follower, followee, status] = r;
  if (!(await hasRow(db, follower, followee, status, at))) return refuse(404, 'not found', 'no such follow');
  await db
    .prepare(
      `DELETE FROM follows WHERE follower = ? AND followee = ? AND status = ?${at === undefined ? '' : ' AND created = ?'}`,
    )
    .bind(...[follower, followee, status, ...(at === undefined ? [] : [at])])
    .run();
  return ok({ ok: true });
}

const CHANGES = new Set(['request', 'cancel', 'approve', 'decline', 'unfollow', 'remove', 'block', 'unblock']);
const POST_CHANGES = new Set(['kudos', 'comment', 'uncomment', 'unpost']);

export async function handleSocial(request: Request, db: Db, url: URL, user: string): Promise<ApiResult> {
  const path = url.pathname,
    method = request.method;
  const sub = path.slice('/api/social'.length);
  const p = /^\/p\/([^/]+)$/.exec(sub)?.[1],
    picOf = /^\/pic\/([^/]+)$/.exec(sub)?.[1],
    pid = /^\/post\/([^/]+)$/.exec(sub)?.[1];
  const known =
    (sub === '' && method === 'GET') ||
    (sub === '/me' && method === 'PUT') ||
    (sub === '/search' && method === 'GET') ||
    (sub === '/handle' && method === 'GET') ||
    (p !== undefined && method === 'GET') ||
    (sub === '/share' && (method === 'GET' || method === 'PUT')) ||
    (sub === '/card' && method === 'PUT') ||
    (sub === '/cards' && method === 'GET') ||
    (sub === '/pic' && (method === 'PUT' || method === 'DELETE')) ||
    (picOf !== undefined && method === 'GET') ||
    (sub === '/feed' && method === 'GET') ||
    (sub === '/activity' && method === 'GET') ||
    (sub === '/seen' && method === 'POST') ||
    (pid !== undefined && method === 'GET') ||
    (POST_CHANGES.has(sub.slice(1)) && sub.startsWith('/') && method === 'POST') ||
    (CHANGES.has(sub.slice(1)) && sub.startsWith('/') && method === 'POST');
  if (!known) return refuse(404, 'not found', 'not found');
  await ensureSocialTables(db);
  if (sub === '') return mine(db, user);
  if (sub === '/me') return setMe(request, db, url, user);
  if (sub === '/search') return search(db, url, user);
  if (sub === '/handle') return handleFree(db, url, user);
  if (sub === '/share') return method === 'GET' ? getShare(db, user) : putShare(request, db, url, user);
  if (sub === '/card') return putCard(request, db, url, user);
  if (sub === '/cards') return followingCards(db, user);
  if (p !== undefined) return profile(db, user, p);
  if (picOf !== undefined) return pic(db, url, user, picOf);
  if (
    sub === '/feed' ||
    sub === '/activity' ||
    sub === '/seen' ||
    pid !== undefined ||
    POST_CHANGES.has(sub.slice(1))
  ) {
    const me = await needMe(db, user);
    if (failed(me)) return me;
    if (sub === '/feed') return readFeed(db, user, url);
    // The bell (stage 4): what friends did, and opening it.
    if (sub === '/activity') return readActivity(db, user);
    if (sub === '/seen') {
      const v = await readChange(request, url, user, 64);
      if (failed(v)) return v;
      return markSeen(db, user, v.upTo);
    }
    if (pid !== undefined) return readPost(db, user, pid);
    // A comment can be 280 characters of 4 bytes each.
    const v = await readChange(request, url, user, 2048);
    if (failed(v)) return v;
    return changePost(db, user, sub.slice(1) as 'kudos' | 'comment' | 'uncomment' | 'unpost', v);
  }
  if (sub === '/pic')
    return changePic(request, db, url, user, async (d, u) => {
      const m = await readMe(d, u);
      return !!m && m.until === null;
    });
  return change(request, db, url, user, sub.slice(1));
}
