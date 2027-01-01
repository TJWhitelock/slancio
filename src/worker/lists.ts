// Shopping lists (31 Dec; tables in listsdb.ts, the rules in src/shared/lists.ts):
//   GET    /api/lists                  { lists: [{ id, name, mine, members }], invites: [{ id, name, from, at }] }
//   POST   /api/lists { name }         a new list, yours alone until you share it   → { id }
//   GET    /api/lists/names            { import, names } the live recipes' shop names (names only), for
//                                       the add box's suggestions (the most used first)
//   GET    /api/lists/:id[?since=ver]  { list: { id, name, mine, ver, members }, ver, items, full }: with `since`, the
//                                       items changed after it (a deleted one as { id, deleted, ver }); without it, or
//                                       from before deleted items were let go (`full`), every item there
//   PATCH  /api/lists/:id { name }     renames it (anyone on it)
//   DELETE /api/lists/:id              deletes it, for everyone (its owner only)
//   POST   /api/lists/:id/invite { handle }   shares it (its owner only) with someone they follow or who follows them
//                                       (approved), with no block between them and anyone on it
//   POST   /api/lists/:id/accept | decline    an invite to you
//   POST   /api/lists/:id/leave       off a list you're on (not your own: delete it instead)
//   POST   /api/lists/:id/remove { handle }   takes someone off (its owner only)
//   POST   /api/lists/:id/ops { batch, ops }  up to 25 changes, applied in order as one batch (shared/lists.ts); the
//                                       same batch again changes nothing → { ver }
// A list is its members' only: to anyone else, or across a block with its owner, every route is "not found", the same as
// for a list that doesn't exist. People are named by @handle only. Every change comes from this site for the signed-in
// account (api.ts checkWrite); every query binds its values. Items someone adds tell each other member who switched
// "Changes to shared lists" on (push.ts, at most one in 15 minutes, never at night, never which list or who).
import { isHandle } from '../shared/social.ts';
import {
  ADDED_STEP,
  cleanText,
  isListId,
  listName,
  MAX_ITEMS,
  MAX_INVITES,
  MAX_LISTS,
  MAX_MEMBERS,
  type Op,
  parseOps,
} from '../shared/lists.ts';
import { type ApiResult, checkWrite, type Db, isJsonType, overLimit, readBody, refuse } from './api.ts';
import { json } from './headers.ts';
import type { FriendNote } from './push.ts';
import { ensureRecipeTables } from './recipesdb.ts';
import { ensureListTables } from './listsdb.ts';
import { ensureSocialTables } from './socialdb.ts';

/** 25 changes of 120 characters (up to 4 bytes each) in text and note, with room. */
const MAX_BODY = 32_768;
const ok = (body: unknown): ApiResult => ({ res: json(200, body) });
const notFound = (): ApiResult => refuse(404, 'not found', 'not found');
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const failed = (v: unknown): v is ApiResult => isObj(v) && v.res instanceof Response;
/** A person's picture version, for a row whose person is in column `col`. */
const PIC = (col: string) => `(SELECT v FROM pics WHERE pics.user = ${col}) AS pic`;
const withPic = <T extends object>(x: T, pic: unknown): T & { pic?: number } =>
  typeof pic === 'number' ? { ...x, pic } : x;
/** No block either way between `a` and `b` (columns or ?). */
const CLEAR = (a: string, b: string) =>
  `NOT EXISTS (SELECT 1 FROM blocks WHERE (blocker = ${a} AND blocked = ${b}) OR (blocker = ${b} AND blocked = ${a}))`;

/** Checks a change and reads its body: same site, right account, JSON, small, an object. */
async function readChange(request: Request, url: URL, user: string): Promise<ApiResult | Record<string, unknown>> {
  const bad = checkWrite(request, url, user);
  if (bad) return bad;
  if (!isJsonType(request.headers.get('Content-Type'))) return refuse(415, 'json only', 'not json');
  if (overLimit(user, 'write')) return refuse(429, 'too many requests', 'rate limit');
  const b = await readBody(request, MAX_BODY);
  if (b.tooBig) return refuse(413, 'too large', 'too large');
  if (!isObj(b.value)) return refuse(400, 'bad request', 'bad list body');
  return b.value;
}

interface Place {
  owner: string;
  name: string;
  ver: number;
  floor: number;
  status: 'invited' | 'member' | 'declined';
  sent: string | null;
}
/** Where `user` stands on list `id`: null if they aren't on it, or there is a block between them and its owner. */
const placeOn = (db: Db, user: string, id: string) =>
  db
    .prepare(
      `SELECT l.owner, l.name, l.ver, l.floor, m.status, m.sent FROM lists l
       JOIN list_members m ON m.list = l.id AND m.user = ?
       WHERE l.id = ? AND ${CLEAR('?', 'l.owner')}`,
    )
    .bind(user, id, user, user)
    .first<Place>();

/** How many lists someone is on (their own and ones they accepted), or has invites waiting for. */
const listCount = async (db: Db, user: string, status: 'member' | 'invited' = 'member'): Promise<number> =>
  (
    await db
      .prepare('SELECT COUNT(*) AS n FROM list_members WHERE user = ? AND status = ?')
      .bind(user, status)
      .first<{ n: number }>()
  )?.n ?? 0;

type MemberRow = { list: string; handle: string; name: string; pic: number | null; status: string; owner: number };
const member = (r: MemberRow) =>
  withPic({ handle: r.handle, name: r.name, status: r.status, ...(r.owner ? { owner: true } : {}) }, r.pic);

/** GET /api/lists. */
async function overview(db: Db, user: string): Promise<ApiResult> {
  const lists = (
    await db
      .prepare(
        `SELECT l.id, l.name, l.owner = ? AS mine FROM list_members m JOIN lists l ON l.id = m.list
         WHERE m.user = ? AND m.status = 'member' AND ${CLEAR('?', 'l.owner')} ORDER BY l.created, l.id`,
      )
      .bind(user, user, user, user)
      .all<{ id: string; name: string; mine: number }>()
  ).results;
  // Everyone else on them (with a profile: anyone on a shared list has one), invites included.
  const others = (
    await db
      .prepare(
        `SELECT m.list, p.handle, p.name, ${PIC('p.user')}, m.status, m.user = l.owner AS owner
         FROM list_members m JOIN lists l ON l.id = m.list JOIN profiles p ON p.user = m.user
         WHERE m.list IN (SELECT list FROM list_members WHERE user = ? AND status = 'member') AND m.user <> ?
           AND (m.status <> 'declined' OR l.owner = ?)
         ORDER BY m.created, p.handle`,
      )
      .bind(user, user, user)
      .all<MemberRow>()
  ).results;
  const invites = (
    await db
      .prepare(
        `SELECT l.id, l.name, m.created AS at, p.handle, p.name AS pname, ${PIC('p.user')}
         FROM list_members m JOIN lists l ON l.id = m.list JOIN profiles p ON p.user = l.owner
         WHERE m.user = ? AND m.status = 'invited' AND ${CLEAR('?', 'l.owner')} ORDER BY m.created DESC`,
      )
      .bind(user, user, user)
      .all<{ id: string; name: string; at: number; handle: string; pname: string; pic: number | null }>()
  ).results;
  return ok({
    lists: lists.map((l) => ({
      id: l.id,
      name: l.name,
      mine: !!l.mine,
      members: others.filter((o) => o.list === l.id).map(member),
    })),
    invites: invites.map((i) => ({
      id: i.id,
      name: i.name,
      from: withPic({ handle: i.handle, name: i.pname }, i.pic),
      at: Math.floor(i.at / 60_000) * 60_000,
    })),
  });
}

/** POST /api/lists { name }. */
async function create(db: Db, user: string, v: Record<string, unknown>): Promise<ApiResult> {
  const name = listName(v.name);
  if (!name) return refuse(400, 'bad name', 'bad list name');
  if ((await listCount(db, user)) >= MAX_LISTS) return refuse(409, 'too many lists', 'list limit');
  const id = [...crypto.getRandomValues(new Uint8Array(8))].map((x) => x.toString(16).padStart(2, '0')).join('');
  const now = Date.now();
  await db.batch([
    db.prepare('INSERT INTO lists (id, owner, name, created, ver) VALUES (?, ?, ?, ?, 0)').bind(id, user, name, now),
    db
      .prepare("INSERT INTO list_members (list, user, status, invited_by, created) VALUES (?, ?, 'member', ?, ?)")
      .bind(id, user, user, now),
  ]);
  return ok({ id });
}

type ItemRow = {
  id: string;
  text: string;
  note: string;
  ticked: number;
  handle: string | null;
  added: number;
  ver: number;
  deleted: number;
};
/** GET /api/lists/:id[?since=]. */
async function readList(db: Db, url: URL, user: string, id: string, at: Place): Promise<ApiResult> {
  const raw = url.searchParams.get('since'),
    since = raw !== null && /^\d{1,15}$/.test(raw) ? Number(raw) : null;
  const full = since === null || since < at.floor;
  const rows = (
    await db
      .prepare(
        `SELECT i.id, i.text, i.note, i.ticked, p.handle, i.added, i.ver, i.deleted FROM list_items i
         LEFT JOIN profiles p ON p.user = i.by
         WHERE i.list = ? AND ${full ? 'i.deleted = 0' : 'i.ver > ?'} ORDER BY i.added, i.id`,
      )
      .bind(...(full ? [id] : [id, since]))
      .all<ItemRow>()
  ).results;
  const members = (
    await db
      .prepare(
        `SELECT m.list, p.handle, p.name, ${PIC('p.user')}, m.status, m.user = l.owner AS owner, m.user = ? AS me
         FROM list_members m JOIN lists l ON l.id = m.list JOIN profiles p ON p.user = m.user
         WHERE m.list = ? AND (m.status <> 'declined' OR l.owner = ?)
         ORDER BY m.user <> l.owner, m.created, p.handle`,
      )
      .bind(user, id, user)
      .all<MemberRow & { me: number }>()
  ).results.map((r) => ({ ...member(r), owner: !!r.owner, ...(r.me ? { me: true } : {}) }));
  return ok({
    list: { id, name: at.name, mine: at.owner === user, ver: at.ver, members },
    ver: at.ver,
    full,
    items: rows.map((r) =>
      r.deleted
        ? { id: r.id, deleted: true, ver: r.ver }
        : {
            id: r.id,
            text: r.text,
            note: r.note,
            ticked: !!r.ticked,
            by: r.handle,
            added: r.added,
            ver: r.ver,
          },
    ),
  });
}

/** POST /api/lists/:id/invite { handle }: the owner shares with someone they follow or who follows them. */
async function invite(db: Db, user: string, id: string, at: Place, v: Record<string, unknown>): Promise<ApiResult> {
  if (at.owner !== user || at.status !== 'member') return notFound();
  if (!isHandle(v.handle)) return refuse(400, 'bad handle', 'bad handle');
  const them = await db
    .prepare(
      `SELECT p.user, (SELECT status FROM list_members WHERE list = ? AND user = p.user) AS already FROM profiles p
       WHERE p.handle = ? AND p.user <> ?
         AND EXISTS (SELECT 1 FROM follows f WHERE f.status = 'approved'
           AND ((f.follower = ? AND f.followee = p.user) OR (f.follower = p.user AND f.followee = ?)))
         AND NOT EXISTS (SELECT 1 FROM list_members m JOIN blocks b
           ON (b.blocker = m.user AND b.blocked = p.user) OR (b.blocker = p.user AND b.blocked = m.user)
           WHERE m.list = ? AND m.status IN ('member', 'invited'))`,
    )
    .bind(id, v.handle, user, user, user, id)
    .first<{ user: string; already: string | null }>();
  if (!them) return notFound();
  if (them.already && them.already !== 'declined') return ok({ ok: true });
  // Declined invites don't count toward the 6.
  const n =
    (
      await db
        .prepare("SELECT COUNT(*) AS n FROM list_members WHERE list = ? AND status <> 'declined'")
        .bind(id)
        .first<{ n: number }>()
    )?.n ?? 0;
  if (n >= MAX_MEMBERS) return refuse(409, 'list full', 'member limit');
  if ((await listCount(db, them.user)) >= MAX_LISTS || (await listCount(db, them.user, 'invited')) >= MAX_INVITES)
    return refuse(409, 'their lists are full', 'list limit');
  await db
    .prepare(
      `INSERT INTO list_members (list, user, status, invited_by, created) VALUES (?, ?, 'invited', ?, ?)
       ON CONFLICT (list, user) DO UPDATE SET status = 'invited', invited_by = excluded.invited_by, created = excluded.created
       WHERE list_members.status = 'declined'`,
    )
    .bind(id, them.user, user, Date.now())
    .run();
  return ok({ ok: true });
}

/** The last few batches taken from each person on a list (`sent`, newest first, space-separated, at most this many
 *  characters: 8 ids), so one sent again (an answer lost, or a second phone of theirs) changes nothing. */
const SENT_CHARS = 8 * 25;
/** `sent` (of the row being checked) doesn't hold the batch ?. */
const NOT_SENT = "instr(' ' || COALESCE(sent, '') || ' ', ' ' || ? || ' ') = 0";
const wasSent = (sent: string | null, batch: string): boolean => ` ${sent ?? ''} `.includes(` ${batch} `);
/** The changes of one batch as statements, each only while the batch hasn't been taken already and the person is still
 *  on the list (GUARD), stamped with the list's new ver (V). The same rules as shared/lists.ts applyOps. */
function opStatements(db: Db, id: string, user: string, batch: string, ops: readonly Op[], now: number) {
  const GUARD = `EXISTS (SELECT 1 FROM list_members WHERE list = ? AND user = ? AND status = 'member' AND ${NOT_SENT})`,
    g = [id, user, batch];
  const V = '(SELECT ver FROM lists WHERE id = ?)';
  const LIVE = `(SELECT COUNT(*) FROM list_items WHERE list = ? AND deleted = 0) < ${MAX_ITEMS}`;
  const SEEN = `CASE WHEN ? = -1 THEN ${V} ELSE ? END`;
  return ops.map((op, n) => {
    switch (op.k) {
      case 'add':
        return db
          .prepare(
            `INSERT INTO list_items (list, id, text, note, ticked, by, added, ver, deleted, at)
             SELECT ?, ?, ?, ?, 0, ?, ${V} * ${ADDED_STEP} + ?, ${V}, 0, ? WHERE ${GUARD} AND ${LIVE}
             ON CONFLICT (list, id) DO NOTHING`,
          )
          .bind(id, op.id, op.text, op.note, user, id, n, id, now, ...g, id);
      case 'edit':
        return db
          .prepare(
            `UPDATE list_items SET text = COALESCE(?, text), note = COALESCE(?, note), deleted = 0, ver = ${V}, at = ?
             WHERE list = ? AND id = ? AND ${GUARD} AND (deleted = 0 OR ${LIVE})`,
          )
          .bind(op.text ?? null, op.note ?? null, id, now, id, op.id, ...g, id);
      case 'tick':
        return db
          .prepare(
            `UPDATE list_items SET ticked = 1, ver = ${V}, at = ? WHERE list = ? AND id = ? AND deleted = 0 AND ${GUARD}`,
          )
          .bind(id, now, id, op.id, ...g);
      // An untick brings back an item cleared meanwhile, as an edit does (review, 31 Dec).
      case 'untick':
        return db
          .prepare(
            `UPDATE list_items SET ticked = 0, deleted = 0, ver = ${V}, at = ?
             WHERE list = ? AND id = ? AND ${GUARD} AND (deleted = 0 OR ${LIVE})`,
          )
          .bind(id, now, id, op.id, ...g, id);
      case 'delete':
        return db
          .prepare(
            `UPDATE list_items SET deleted = 1, ver = ${V}, at = ?
             WHERE list = ? AND id = ? AND deleted = 0 AND ver <= ${SEEN} AND ${GUARD}`,
          )
          .bind(id, now, id, op.id, op.seen, id, op.seen, ...g);
      // Undo of a clear (final re-check, 1 Jan): back only if still as that clear left it (its ver; -1: this batch's).
      case 'restore':
        return db
          .prepare(
            `UPDATE list_items SET deleted = 0, ver = ${V}, at = ?
             WHERE list = ? AND id = ? AND deleted = 1 AND ticked = 1 AND ver = ${SEEN} AND ${GUARD} AND ${LIVE}`,
          )
          .bind(id, now, id, op.id, op.at, id, op.at, ...g, id);
      // Only the ticked items named, each at the ver the person saw it (review, 31 Dec).
      case 'clear':
        return db
          .prepare(
            `UPDATE list_items SET deleted = 1, ver = ${V}, at = ?
             WHERE list = ? AND ticked = 1 AND deleted = 0 AND ${GUARD}
               AND EXISTS (SELECT 1 FROM json_each(?) j WHERE json_extract(j.value, '$.id') = list_items.id
                 AND list_items.ver <= CASE WHEN json_extract(j.value, '$.seen') = -1 THEN ${V}
                   ELSE json_extract(j.value, '$.seen') END)`,
          )
          .bind(id, now, id, ...g, JSON.stringify(op.items), id);
    }
    const unknown: never = op;
    throw new Error(`unknown change ${String(unknown)}`);
  });
}

/** POST /api/lists/:id/ops. */
async function applyBatch(db: Db, user: string, id: string, at: Place, v: Record<string, unknown>): Promise<ApiResult> {
  if (at.status !== 'member') return notFound();
  const b = parseOps(v);
  if (!b) return refuse(400, 'bad request', 'bad ops');
  // Sent again (the answer was lost): already taken, nothing changes and nobody hears of it twice.
  if (wasSent(at.sent, b.batch)) return ok({ ver: at.ver });
  const now = Date.now(),
    guard = `EXISTS (SELECT 1 FROM list_members WHERE list = ? AND user = ? AND status = 'member' AND ${NOT_SENT})`;
  // The batch's own ver, from the statement that moved it on (review, 31 Dec): a later read could see another batch's.
  const out = (await db.batch([
    db.prepare(`UPDATE lists SET ver = ver + 1 WHERE id = ? AND ${guard} RETURNING ver`).bind(id, id, user, b.batch),
    ...opStatements(db, id, user, b.batch, b.ops, now),
    db
      .prepare(
        `UPDATE list_members SET sent = substr(? || ' ' || COALESCE(sent, ''), 1, ${SENT_CHARS})
         WHERE list = ? AND user = ? AND status = 'member' AND ${NOT_SENT}`,
      )
      .bind(b.batch, id, user, b.batch),
  ])) as { results?: { ver?: unknown }[] }[] | undefined;
  const taken = out?.[0]?.results?.[0]?.ver;
  // Not moved on: another copy of this batch was taken first, or they came off the list meanwhile.
  if (typeof taken !== 'number') return ok({ ver: at.ver });
  const ver = taken;
  const res = ok({ ver });
  // Items this batch added: everyone else on the list may hear of it (their switch, the gap and quiet hours: push.ts).
  if (!b.ops.some((o) => o.k === 'add')) return res;
  const added = await db
    .prepare('SELECT COUNT(*) AS n FROM list_items WHERE list = ? AND by = ? AND added >= ?')
    .bind(id, user, ver * ADDED_STEP)
    .first<{ n: number }>();
  if (!added?.n) return res;
  const to = (
    await db
      .prepare("SELECT user FROM list_members WHERE list = ? AND status = 'member' AND user <> ?")
      .bind(id, user)
      .all<{ user: string }>()
  ).results.map((r): FriendNote => ({ to: r.user, kind: 'l' }));
  return to.length ? { ...res, notify: to } : res;
}

/* ---------- the shop names (the add box's suggestions) ---------- */
/** The most names sent. */
const NAMES_CAP = 1500;
/** Per live import, once per Worker instance: reading every recipe is a few hundred milliseconds of D1's time. */
const namesCache = new Map<string, string[]>();
export const _resetListNamesForTest = (): void => namesCache.clear();
async function shopNames(db: Db): Promise<ApiResult> {
  await ensureRecipeTables(db);
  const live = await db
    .prepare('SELECT import_id FROM recipe_live WHERE one = 1')
    .bind()
    .first<{ import_id: string | null }>();
  const imp = live?.import_id ?? null;
  if (!imp) return ok({ import: null, names: [] });
  let names = namesCache.get(imp);
  if (!names) {
    const rows = (
      await db
        .prepare(
          `SELECT json_extract(i.value, '$.shop') AS n, COUNT(*) AS c
           FROM recipes r, json_each(r.body, '$.ingredients') i
           WHERE r.import_id = ? AND json_valid(r.body) AND json_type(i.value, '$.shop') = 'text'
           GROUP BY n ORDER BY c DESC, n LIMIT 6000`,
        )
        .bind(imp)
        .all<{ n: string; c: number }>()
    ).results;
    // Each name once, whatever its case (the rows come most used first).
    const seen = new Set<string>();
    names = [];
    for (const r of rows) {
      const n = cleanText(r.n),
        k = n?.toLowerCase();
      if (!n || !k || seen.has(k)) continue;
      seen.add(k);
      names.push(n);
      if (names.length >= NAMES_CAP) break;
    }
    namesCache.clear();
    namesCache.set(imp, names);
  }
  return ok({ import: imp, names });
}

/** "Not found", and, to someone who was on the list, why it went (taken off, or deleted) and its name then: nobody
 *  else learns that a list was ever there. */
async function goneFor(db: Db, user: string, id: string): Promise<ApiResult> {
  const g = await db
    .prepare('SELECT why, name FROM list_gone WHERE user = ? AND list = ?')
    .bind(user, id)
    .first<{ why: string; name: string }>();
  return g ? { res: json(404, { error: 'not found', gone: g.why, name: g.name }), reason: 'not found' } : notFound();
}

const ACTS = new Set(['invite', 'accept', 'decline', 'leave', 'remove', 'ops']);

export async function handleLists(request: Request, db: Db, url: URL, user: string): Promise<ApiResult> {
  const method = request.method,
    sub = url.pathname.slice('/api/lists'.length);
  const m = /^\/([^/]+)(?:\/([a-z]+))?$/.exec(sub),
    id = m?.[1],
    act = m?.[2];
  const known =
    (sub === '' && (method === 'GET' || method === 'POST')) ||
    (sub === '/names' && method === 'GET') ||
    (!!id && isListId(id) && !act && (method === 'GET' || method === 'PATCH' || method === 'DELETE')) ||
    (!!id && isListId(id) && !!act && ACTS.has(act) && method === 'POST');
  if (!known) return notFound();
  if (overLimit(user, 'lists')) return refuse(429, 'too many requests', 'rate limit');
  if (sub === '/names') return shopNames(db);
  await ensureSocialTables(db);
  await ensureListTables(db);
  if (sub === '') {
    if (method === 'GET') return overview(db, user);
    const v = await readChange(request, url, user);
    return failed(v) ? v : create(db, user, v);
  }
  const lid = id as string;
  // A change is checked (site, account, body) before anything about the list is said.
  let v: Record<string, unknown> = {};
  if (method === 'DELETE') {
    const bad = checkWrite(request, url, user);
    if (bad) return bad;
    if (overLimit(user, 'write')) return refuse(429, 'too many requests', 'rate limit');
  } else if (method !== 'GET') {
    const got = await readChange(request, url, user);
    if (failed(got)) return got;
    v = got;
  }
  const at = await placeOn(db, user, lid);
  if (!at) return goneFor(db, user, lid);
  if (act === 'accept' || act === 'decline') {
    if (at.status === 'member') return act === 'accept' ? ok({ ok: true }) : notFound();
    if (at.status !== 'invited') return notFound();
    if (act === 'accept' && (await listCount(db, user)) >= MAX_LISTS)
      return refuse(409, 'too many lists', 'list limit');
    // Declined: kept as 'declined', so its owner sees it (persona walkthrough, 31 Dec); accepted: any old notice of
    // why it went for you goes.
    await db.batch([
      db
        .prepare(
          act === 'accept'
            ? "UPDATE list_members SET status = 'member' WHERE list = ? AND user = ? AND status = 'invited'"
            : "UPDATE list_members SET status = 'declined' WHERE list = ? AND user = ? AND status = 'invited'",
        )
        .bind(lid, user),
      db.prepare('DELETE FROM list_gone WHERE list = ? AND user = ?').bind(lid, user),
    ]);
    return ok({ ok: true });
  }
  // Everything else is for people on the list (an invite alone opens nothing).
  if (at.status !== 'member') return notFound();
  if (method === 'GET') return readList(db, url, user, lid, at);
  if (method === 'PATCH') {
    const name = listName(v.name);
    if (!name) return refuse(400, 'bad name', 'bad list name');
    await db.prepare('UPDATE lists SET name = ? WHERE id = ?').bind(name, lid).run();
    return ok({ ok: true });
  }
  if (method === 'DELETE') {
    if (at.owner !== user) return notFound();
    await db.prepare('DELETE FROM lists WHERE id = ? AND owner = ?').bind(lid, user).run();
    return ok({ ok: true });
  }
  if (act === 'ops') return applyBatch(db, user, lid, at, v);
  if (act === 'invite') return invite(db, user, lid, at, v);
  if (act === 'leave') {
    if (at.owner === user) return refuse(409, 'owner', 'owner cannot leave');
    await db.prepare('DELETE FROM list_members WHERE list = ? AND user = ?').bind(lid, user).run();
    return ok({ ok: true });
  }
  // remove { handle }: the owner takes someone off (or takes back an invite).
  if (at.owner !== user) return notFound();
  if (!isHandle(v.handle)) return refuse(400, 'bad handle', 'bad handle');
  const who = await db
    .prepare(
      `SELECT m.user, m.status FROM list_members m JOIN profiles p ON p.user = m.user
       WHERE m.list = ? AND m.user <> ? AND p.handle = ?`,
    )
    .bind(lid, user, v.handle)
    .first<{ user: string; status: string }>();
  if (!who) return notFound();
  // Someone on it is told they were taken off (persona walkthrough, 31 Dec); an invite taken back says nothing.
  await db.batch([
    ...(who.status === 'member'
      ? [
          db
            .prepare("INSERT OR REPLACE INTO list_gone (user, list, name, why, at) VALUES (?, ?, ?, 'removed', ?)")
            .bind(who.user, lid, at.name, Date.now()),
        ]
      : []),
    db.prepare('DELETE FROM list_members WHERE list = ? AND user = ?').bind(lid, who.user),
  ]);
  return ok({ ok: true });
}
