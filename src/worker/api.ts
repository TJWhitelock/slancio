// The data API: load all of your documents, save one, or delete everything.
// Every query uses bound parameters, so nothing typed in the app can change the SQL.
import { isDocName, MAX_DOC_BYTES, MAX_DOCS, type DocName } from '../shared/limits.ts';
import { carrySave, needsStored, saveFmt } from '../shared/model/carry.ts';
import { cleanDoc } from '../shared/model/validate.ts';
import { json } from './headers.ts';
import { ensurePushTable, localNow } from './push.ts';

export interface Db {
  prepare(sql: string): {
    bind(...values: unknown[]): {
      all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
      first<T = Record<string, unknown>>(): Promise<T | null>;
      run(): Promise<unknown>;
    };
  };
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
   abusive use by a signed-in person, not an exact quota. */
const LIMITS = { read: 60, write: 120, del: 5, test: 5 } as const;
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
  const { results } = await db
    .prepare('SELECT name, t, data FROM docs WHERE user = ?')
    .bind(user)
    .all<{ name: string } & Row>();
  const docs: Record<string, { t: number; data: unknown }> = Object.create(null);
  for (const row of results) {
    const doc = isDocName(row.name) ? parseRow(row) : null;
    if (doc) docs[row.name] = doc;
  }
  // The signed-in email goes back so the app can tell if a different person is now using this phone.
  return { res: json(200, { docs, user }) };
}

/** DELETE /api/docs: every document for the signed-in person, and nobody else's. */
async function deleteAll(request: Request, db: Db, url: URL, user: string): Promise<ApiResult> {
  const bad = checkWrite(request, url, user);
  if (bad) return bad;
  if (overLimit(user, 'del')) return refuse(429, 'too many requests', 'rate limit');
  const deleted = await countDocs(db, user);
  await db.prepare('DELETE FROM docs WHERE user = ?').bind(user).run();
  // Reminders too: nothing is kept that points at this person.
  await ensurePushTable(db);
  await db.prepare('DELETE FROM push WHERE user = ?').bind(user).run();
  return { res: json(200, { ok: true, deleted }), reason: 'deleted all data' };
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
    await db
      .prepare('INSERT INTO docs (user, name, t, data) VALUES (?, ?, ?, ?) ON CONFLICT(user, name) DO NOTHING')
      .bind(user, name, t, data)
      .run();
  } else {
    // Only replaces the row if it is still the version that was read above.
    await db
      .prepare('UPDATE docs SET t = ?, data = ? WHERE user = ? AND name = ? AND t = ?')
      .bind(t, data, user, name, existing.t)
      .run();
  }
  // Confirm the write landed (another request may have saved at the same moment).
  const latest = await readRow(db, user, name);
  if (!latest || latest.t !== t || latest.data !== data) return conflict(latest);
  return { res: json(200, { ok: true, t }) };
}

export async function handleApi(request: Request, db: Db, url: URL, user: string): Promise<ApiResult> {
  const path = url.pathname,
    method = request.method;
  if (path === '/api/docs') {
    if (method === 'GET') return getDocs(db, user);
    if (method === 'DELETE') return deleteAll(request, db, url, user);
  }
  const name = /^\/api\/docs\/([^/]+)$/.exec(path)?.[1];
  if (name !== undefined && method === 'PUT') {
    if (!isDocName(name)) return refuse(400, 'bad name', 'bad name');
    return putDoc(request, db, url, user, name);
  }
  return refuse(404, 'not found', 'not found');
}
