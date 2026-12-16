// The data API: load all of your documents, save one, delete everything (kept for 7 days, or for good), and restore
// or erase what was kept (gen.ts). A delete hides the person's Social profile in the same way (socialdb.ts). Every
// query uses bound parameters, so nothing typed in the app can change the SQL.
import type { FriendNote } from './push.ts';
import { isDocName, MAX_DOC_BYTES, MAX_DOCS, type DocName } from '../shared/limits.ts';
import { carrySave, needsStored, saveFmt } from '../shared/model/carry.ts';
import { cleanDoc } from '../shared/model/validate.ts';
import { accountTag, KEEP_MS, keptUntil, readGen } from './gen.ts';
import { json } from './headers.ts';
import { ensurePushTable, localNow } from './push.ts';
import {
  ensureSocialTables,
  eraseHiddenSocial,
  eraseSocial,
  eraseUnkeptSocial,
  handleOwner,
  hideSocial,
  showSocial,
} from './socialdb.ts';

/** One statement with its values. */
export interface Stmt {
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<unknown>;
}
export interface Db {
  prepare(sql: string): { bind(...values: unknown[]): Stmt };
  /** Runs the statements in order as one transaction: all of them happen, or none (D1's batch). */
  batch(statements: Stmt[]): Promise<unknown>;
}

// Blocks other websites from writing to someone's data using their sign-in.
function sameOrigin(request: Request, url: URL): boolean {
  const origin = request.headers.get('Origin');
  if (origin) return origin === url.origin;
  return request.headers.get('Sec-Fetch-Site') === 'same-origin';
}

/** Exactly application/json (parameters such as charset allowed), not look-alikes such as application/jsonx. */
export const isJsonType = (ct: string | null): boolean =>
  (ct ?? '').split(';')[0]?.trim().toLowerCase() === 'application/json';

/**
 * Reads the body but stops as soon as it passes the size limit, so a large upload
 * (with or without a Content-Length header) is never held in memory.
 */
export async function readBody(request: Request, max = MAX_DOC_BYTES): Promise<{ tooBig?: true; value?: unknown }> {
  const len = Number(request.headers.get('Content-Length') || 0);
  if (len > max) return { tooBig: true };
  if (!request.body) return {};
  const reader = request.body.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => undefined);
      return { tooBig: true };
    }
    parts.push(value);
  }
  const buf = new Uint8Array(total);
  let at = 0;
  for (const p of parts) {
    buf.set(p, at);
    at += p.byteLength;
  }
  try {
    return { value: JSON.parse(new TextDecoder().decode(buf)) as unknown };
  } catch {
    return {};
  }
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/* A simple per-person limit. Each Cloudflare server keeps its own count, so this is a brake on runaway or
   abusive use by a signed-in person, not an exact quota. Searching for people (social.ts) has a tighter one of its
   own, so nobody can page through everyone quickly, and so does sending your weekly card (social.ts, stage 2). */
// pic: profile pictures, one a person in each list drawn (pics.ts), so roomier than other reads.
const LIMITS = { read: 60, write: 120, del: 5, test: 5, search: 30, card: 20, pic: 300, comment: 20 } as const;
const hits = new Map<string, { n: number; until: number }>();
export function overLimit(user: string, kind: keyof typeof LIMITS, now = Date.now()): boolean {
  const k = `${kind}:${user}`,
    h = hits.get(k);
  if (!h || now >= h.until) {
    hits.set(k, { n: 1, until: now + 60_000 });
    if (hits.size > 1000) hits.clear();
    return false;
  }
  h.n++;
  return h.n > LIMITS[kind];
}
export const _resetLimitsForTest = (): void => hits.clear();

export interface ApiResult {
  res: Response;
  reason?: string;
  /** A Friends notification to send once the answer has gone (stage 4: index.ts). */
  notify?: FriendNote;
}
export const refuse = (status: number, error: string, reason: string): ApiResult => ({
  res: json(status, { error }),
  reason,
});

/** Every change must come from this site and say which account it is for. */
export function checkWrite(request: Request, url: URL, user: string): ApiResult | null {
  if (!sameOrigin(request, url)) return refuse(403, 'cross-site request refused', 'cross-site');
  // A save queued on a phone for one person can never land in another person's account,
  // even if someone else has since signed in on that phone.
  const claimed = request.headers.get('X-Slancio-Account');
  if (claimed === null) return refuse(400, 'account missing', 'no account header');
  if (claimed.trim().toLowerCase() !== user) return refuse(403, 'wrong account', 'wrong account');
  return null;
}

type Row = { t: number; data: string };
const parseRow = (row: Row | null): { t: number; data: unknown } | null => {
  if (!row) return null;
  try {
    return { t: row.t, data: JSON.parse(row.data) as unknown };
  } catch {
    return null; // a damaged row is treated as missing
  }
};
const readRow = (db: Db, user: string, name: string) =>
  db.prepare('SELECT t, data FROM docs WHERE user = ? AND name = ?').bind(user, name).first<Row>();
const countDocs = async (db: Db, user: string): Promise<number> =>
  (await db.prepare('SELECT COUNT(*) AS count FROM docs WHERE user = ?').bind(user).first<{ count: number }>())
    ?.count ?? 0;
/** Today's date in the UK, where the app's days are. */
const londonToday = (): string => localNow(new Date(), 'Europe/London').date;
/** A stored row's data, or null if it can't be read (then nothing is carried forward). */
function storedData(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
/** "Someone else saved first": nothing is overwritten, and the saved copy goes back so the app can merge. */
const conflict = (row: Row | null): ApiResult => ({
  res: json(409, { error: 'changed elsewhere', doc: parseRow(row) }),
  reason: 'conflict',
});

/** GET /api/docs: all of the signed-in person's documents. */
async function getDocs(db: Db, user: string): Promise<ApiResult> {
  if (overLimit(user, 'read')) return refuse(429, 'too many requests', 'rate limit');
  // The generation first: a delete or restore landing while the documents are read then leaves this copy with the name
  // from before, so its saves are refused and the phone loads again. Read after, it would label the old copy with the
  // new name, and the phone could bring deleted (or replaced) data back.
  const gen = await readGen(db, user);
  const { results } = await db
    .prepare('SELECT name, t, data FROM docs WHERE user = ?')
    .bind(user)
    .all<{ name: string } & Row>();
  const docs: Record<string, { t: number; data: unknown }> = Object.create(null);
  for (const row of results) {
    const doc = isDocName(row.name) ? parseRow(row) : null;
    if (doc) docs[row.name] = doc;
  }
  // The account name goes back so the app can tell if a different person is now using this phone, or if its copy is
  // from before a delete or restore (gen.ts). And, for 7 days after a delete, until when it can be restored.
  const until = await keptUntil(db, user);
  return { res: json(200, { docs, user: accountTag(user, gen), ...restoreOffer(until) }) };
}
const restoreOffer = (until: number | null) => (until === null ? {} : { restore: { until } });

/** A change that needs the phone's copy to be from the latest delete or restore: the exact account name it was handed
 *  (gen.ts). A phone from before is refused as "wrong account", which every version of the app answers by loading
 *  the account again (and dropping its old copy). Returns the generation. */
export async function sameGen(request: Request, db: Db, user: string): Promise<number | ApiResult> {
  const gen = await readGen(db, user),
    claimed = (request.headers.get('X-Slancio-Account') ?? '').trim();
  if (gen === 0 || claimed === accountTag(user, gen)) return gen;
  return refuse(403, 'wrong account', 'copy from before a delete or restore');
}
/** Only while the person is still on generation `gen`: so a change can never land after a delete or restore that
 *  happened while it was being made. Takes (user, gen). */
const ON_GEN = 'COALESCE((SELECT gen FROM gens WHERE user = ?), 0) = ?';

/** Runs a delete or restore as one transaction, only if nothing else has changed the generation since it was read,
 *  ending with the move to the next one. Null if it didn't happen (another delete or restore came first). */
async function nextGen(db: Db, user: string, gen: number, steps: [string, unknown[]][]): Promise<number | null> {
  await db.prepare('INSERT INTO gens (user, gen) VALUES (?, 0) ON CONFLICT(user) DO NOTHING').bind(user).run();
  await db.batch([
    ...steps.map(([sql, v]) => db.prepare(`${sql} AND ${ON_GEN}`).bind(...v, user, gen)),
    db.prepare('UPDATE gens SET gen = gen + 1 WHERE user = ? AND gen = ?').bind(user, gen),
  ]);
  return (await readGen(db, user)) === gen + 1 ? gen + 1 : null;
}
const changedElsewhere = (): ApiResult => refuse(403, 'wrong account', 'delete or restore came first');

/**
 * DELETE /api/docs: every document for the signed-in person, and nobody else's. They are kept for 7 days (hidden from
 * the app) so they can be restored; with ?forever=1 ("Delete for good now"), they and anything already kept are erased
 * at once. Either way every phone's copy is now from before (gen.ts), so none can bring the data back.
 * Kept: one copy at a time. Deleting again after setting up anew keeps the newer data and erases the older copy (the
 * app says so first); deleting again with nothing set up since leaves the kept copy, and its date, as they were.
 * The production app's delete (no ?forever, its plain account name) is kept for 7 days too.
 */
async function deleteAll(request: Request, db: Db, url: URL, user: string): Promise<ApiResult> {
  const forever = url.search === '?forever=1';
  if (url.search && !forever) return refuse(400, 'bad request', 'bad request');
  const bad = checkWrite(request, url, user);
  if (bad) return bad;
  if (overLimit(user, 'del')) return refuse(429, 'too many requests', 'rate limit');
  // Both kinds need the latest account name, as both can erase what is kept: a phone from before might not know what
  // that is (deleting again after a new set-up erases the older kept copy). A phone from before loads again first. The
  // production app's delete is taken as it is until the first delete or restore (its plain account name).
  const g = await sameGen(request, db, user);
  if (typeof g !== 'number') return g;
  const deleted = await countDocs(db, user),
    now = Date.now(),
    until = now + KEEP_MS,
    owner = await handleOwner(user);
  // Reminders too: they are this phone's and the others', and set-up starts without them. The Social profile is hidden
  // until the kept copy runs out, or removed with everything else, or at once if nothing is kept (socialdb.ts).
  await ensurePushTable(db);
  await ensureSocialTables(db);
  const has = 'EXISTS (SELECT 1 FROM docs WHERE user = ?)';
  const gen = await nextGen(
    db,
    user,
    g,
    forever
      ? [
          ['DELETE FROM kept WHERE user = ?', [user]],
          ['DELETE FROM docs WHERE user = ?', [user]],
          ['DELETE FROM push WHERE user = ?', [user]],
          ['DELETE FROM remind WHERE user = ?', [user]],
          ['DELETE FROM remind_stamp WHERE user = ?', [user]],
          ['DELETE FROM sent WHERE user = ?', [user]],
          ...eraseSocial(user, owner, now),
        ]
      : [
          [`DELETE FROM kept WHERE user = ? AND ${has}`, [user, user]],
          [
            'INSERT INTO kept (user, name, t, data, until) SELECT user, name, t, data, ? FROM docs WHERE user = ?',
            [until, user],
          ],
          ['DELETE FROM docs WHERE user = ?', [user]],
          ['DELETE FROM push WHERE user = ?', [user]],
          ['DELETE FROM remind WHERE user = ?', [user]],
          ['DELETE FROM remind_stamp WHERE user = ?', [user]],
          ['DELETE FROM sent WHERE user = ?', [user]],
          ...hideSocial(user, until),
          ...eraseUnkeptSocial(user, owner, now),
        ],
  );
  if (gen === null) return changedElsewhere();
  // No Clear-Site-Data here (hotfix, 14 Dec): Chrome can hold this answer until the whole cache is cleared, which kept
  // "Deleting…" up for minutes on a phone. The app asks /api/forget for it afterwards, apart.
  return {
    res: json(200, {
      ok: true,
      deleted,
      user: accountTag(user, gen),
      ...restoreOffer(forever ? null : await keptUntil(db, user)),
    }),
    reason: forever ? 'deleted all data for good' : 'deleted all data, kept 7 days',
  };
}

/** Tells the browser to drop its HTTP cache for this site: other people's profile pictures (cached a few minutes,
 *  pics.ts) go at once on sign-out and after Delete all my data (both through /api/forget, asked apart). */
function clearCache(res: Response): Response {
  res.headers.set('Clear-Site-Data', '"cache"');
  return res;
}
/** POST /api/forget: the app's sign-out asks this first (Cloudflare's sign-out page is not ours to add a header to),
 *  and Delete all my data after the delete. */
function forget(request: Request, url: URL, user: string): ApiResult {
  const bad = checkWrite(request, url, user);
  if (bad) return bad;
  return { res: clearCache(json(200, { ok: true })) };
}

/**
 * POST /api/kept/restore: puts the kept data back. What it replaces (anything set up since) is kept for 7 days in its
 * place, so Restore can be undone the same way. Every phone's copy is then from before, and loads again.
 */
async function restoreKept(request: Request, db: Db, url: URL, user: string): Promise<ApiResult> {
  const bad = checkWrite(request, url, user);
  if (bad) return bad;
  if (overLimit(user, 'del')) return refuse(429, 'too many requests', 'rate limit');
  const g = await sameGen(request, db, user);
  if (typeof g !== 'number') return g;
  const now = Date.now();
  // A few seconds' margin, so the scheduled run can't erase it while it is being put back.
  if ((await keptUntil(db, user, now + 10_000)) === null) return refuse(404, 'nothing to restore', 'nothing kept');
  // The current documents step aside under names no document can have ('~' first), the kept ones come back with a
  // new version, and the ones that stepped aside become the kept copy. The Social profile is seen again.
  const aside = "substr(name, 1, 1) = '~'";
  await ensureSocialTables(db);
  const gen = await nextGen(db, user, g, [
    [
      "INSERT INTO kept (user, name, t, data, until) SELECT user, '~' || name, t, data, ? FROM docs WHERE user = ?",
      [now + KEEP_MS, user],
    ],
    ['DELETE FROM docs WHERE user = ?', [user]],
    [
      `INSERT INTO docs (user, name, t, data) SELECT user, name, ?, data FROM kept WHERE user = ? AND NOT ${aside}`,
      [now, user],
    ],
    [`DELETE FROM kept WHERE user = ? AND NOT ${aside}`, [user]],
    [`UPDATE kept SET name = substr(name, 2) WHERE user = ? AND ${aside}`, [user]],
    ...showSocial(user),
  ]);
  if (gen === null) return changedElsewhere();
  return {
    res: json(200, { ok: true, user: accountTag(user, gen), ...restoreOffer(await keptUntil(db, user)) }),
    reason: 'restored kept data',
  };
}

/** DELETE /api/kept: "Delete for good now" on the restore card. Erases the kept copy; the account is as it was. */
async function eraseKept(request: Request, db: Db, url: URL, user: string): Promise<ApiResult> {
  const bad = checkWrite(request, url, user);
  if (bad) return bad;
  if (overLimit(user, 'del')) return refuse(429, 'too many requests', 'rate limit');
  const g = await sameGen(request, db, user);
  if (typeof g !== 'number') return g;
  // Only while still on that generation: a delete or restore landing meanwhile changes what is kept, and that is not
  // what this phone meant to erase. It is then left as it is, and the phone loads again. A Social profile hidden by the
  // delete goes with it (socialdb.ts), under the same check: a Restore landing in between shows it again instead.
  await db.prepare(`DELETE FROM kept WHERE user = ? AND ${ON_GEN}`).bind(user, user, g).run();
  await ensureSocialTables(db);
  const owner = await handleOwner(user);
  await db.batch(
    eraseHiddenSocial(user, owner, Date.now()).map(([sql, v]) =>
      db.prepare(`${sql} AND ${ON_GEN}`).bind(...v, user, g),
    ),
  );
  if ((await readGen(db, user)) !== g) return changedElsewhere();
  return { res: json(200, { ok: true }), reason: 'erased kept data' };
}

/** The body of a save: { t, data, base? }. */
function isSave(
  v: unknown,
): v is { t: number; data: Record<string, unknown>; base?: number; fmt?: unknown; plans?: unknown } {
  return (
    isObj(v) &&
    typeof v.t === 'number' &&
    Number.isFinite(v.t) &&
    v.t > 0 &&
    v.t <= Date.now() + 86_400_000 &&
    isObj(v.data) &&
    (v.base === undefined || (typeof v.base === 'number' && Number.isFinite(v.base) && v.base >= 0))
  );
}

/** PUT /api/docs/:name: save one document. */
async function putDoc(request: Request, db: Db, url: URL, user: string, name: DocName): Promise<ApiResult> {
  const bad = checkWrite(request, url, user);
  if (bad) return bad;
  if (!isJsonType(request.headers.get('Content-Type'))) return refuse(415, 'json only', 'not json');
  if (overLimit(user, 'write')) return refuse(429, 'too many requests', 'rate limit');
  // A copy from before a delete or restore never reaches the account (gen.ts).
  const gen = await sameGen(request, db, user);
  if (typeof gen !== 'number') return gen;
  const body = await readBody(request);
  if (body.tooBig) return refuse(413, 'too large', 'too large');
  const v = body.value;
  if (!isSave(v)) return refuse(400, 'bad document', 'bad document');
  const existing = await readRow(db, user, name);
  // An older app drops what it doesn't know when it saves: what its format (`fmt`) can't know is carried forward from
  // the stored copy (shared/model/carry.ts), then only the fields the app understands are kept, by the same rules the
  // app uses, before anything is stored. A save at this version's format is taken as it is.
  const fmt = saveFmt(v),
    stored = existing && needsStored(name, fmt) ? storedData(existing.data) : null;
  const clean = stored
    ? carrySave(name, v.data, stored, fmt, londonToday())
    : cleanDoc(name, { t: 1, data: v.data }).data;
  const data = JSON.stringify(clean);
  if (data.length > MAX_DOC_BYTES) return refuse(413, 'too large', 'too large');

  let t: number;
  if (v.base !== undefined) {
    // Current app: it says which saved version its change was based on. If the saved copy has moved on
    // (another device saved in between), nothing is overwritten.
    if (existing && existing.t !== v.base) return conflict(existing);
    // The server sets the version from its own clock, so a phone with a wrong clock can't jump ahead.
    t = Math.max(Date.now(), (existing?.t ?? 0) + 1);
  } else {
    // Older app versions, still cached on a phone: keep the previous newest-stamp-wins rule,
    // but never let a fast phone clock stamp more than 5 minutes into the future.
    t = Math.min(v.t, Date.now() + 300_000);
    if (existing && existing.t >= t) return conflict(existing);
  }
  if (!existing) {
    if ((await countDocs(db, user)) >= MAX_DOCS) return refuse(507, 'storage limit reached', 'storage limit');
    // Only while the person is still on the generation checked above (a delete may have come in between).
    await db
      .prepare(
        `INSERT INTO docs (user, name, t, data) SELECT ?, ?, ?, ? WHERE ${ON_GEN} ON CONFLICT(user, name) DO NOTHING`,
      )
      .bind(user, name, t, data, user, gen)
      .run();
  } else {
    // Only replaces the row if it is still the version that was read above, on the same generation.
    await db
      .prepare(`UPDATE docs SET t = ?, data = ? WHERE user = ? AND name = ? AND t = ? AND ${ON_GEN}`)
      .bind(t, data, user, name, existing.t, user, gen)
      .run();
  }
  // Confirm the write landed (another request may have saved at the same moment).
  const latest = await readRow(db, user, name);
  if (!latest || latest.t !== t || latest.data !== data)
    return (await readGen(db, user)) === gen ? conflict(latest) : changedElsewhere();
  return { res: json(200, { ok: true, t }) };
}

export async function handleApi(request: Request, db: Db, url: URL, user: string): Promise<ApiResult> {
  const path = url.pathname,
    method = request.method;
  if (path === '/api/docs') {
    if (method === 'GET') return getDocs(db, user);
    if (method === 'DELETE') return deleteAll(request, db, url, user);
  }
  if (path === '/api/kept' && method === 'DELETE') return eraseKept(request, db, url, user);
  if (path === '/api/forget' && method === 'POST') return forget(request, url, user);
  if (path === '/api/kept/restore' && method === 'POST') return restoreKept(request, db, url, user);
  const name = /^\/api\/docs\/([^/]+)$/.exec(path)?.[1];
  if (name !== undefined && method === 'PUT') {
    if (!isDocName(name)) return refuse(400, 'bad name', 'bad name');
    return putDoc(request, db, url, user, name);
  }
  return refuse(404, 'not found', 'not found');
}
