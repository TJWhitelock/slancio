// The reminders API. Each phone that switches reminders on has one row, which only its own person can read or change.
//   GET    /api/push/key   the site's public key, or 404 if reminders are not set up on this site
//   POST   /api/push/get   { endpoint }                                → { morning, evening, meals } or { sub: null }
//   PUT    /api/push       { endpoint, keys: { p256dh, auth }, tz, morning, evening, meals?, friends? }
// meals: an object of meal (breakfast, lunch, snack, dinner) → "HH:MM"; left out by older apps, which means none.
// friends (stage 4): letters from "rkc" for Friends notifications (requests, kudos, comments); left out means off. A
// phone may have only these on, with no reminder times.
//   DELETE /api/push       { endpoint }
//   POST   /api/push/test  { endpoint }                                sends a test reminder to that phone
import { type ApiResult, checkWrite, type Db, isJsonType, overLimit, readBody, refuse } from './api.ts';
import { json } from './headers.ts';
import {
  ensurePushTable,
  isB64u,
  isFriends,
  isPhoneKey,
  isPushEndpoint,
  cleanMeals,
  readMap,
  isTz,
  type PushEnv,
  sendPush,
  type Sub,
  TIME,
  vapidReady,
} from './push.ts';

/** How many phones one person can have reminders on. */
export const MAX_PHONES = 10;
const MAX_BODY = 2048;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const timeOrNull = (v: unknown): v is string | null => v === null || (typeof v === 'string' && TIME.test(v));

/** Checks a change and reads its body: same site, right account, JSON, small. */
async function body(request: Request, url: URL, user: string): Promise<ApiResult | Record<string, unknown>> {
  const bad = checkWrite(request, url, user);
  if (bad) return bad;
  if (!isJsonType(request.headers.get('Content-Type'))) return refuse(415, 'json only', 'not json');
  const b = await readBody(request, MAX_BODY);
  if (b.tooBig) return refuse(413, 'too large', 'too large');
  if (!isObj(b.value) || !isPushEndpoint(b.value.endpoint)) return refuse(400, 'bad subscription', 'bad push body');
  return b.value;
}
const failed = (v: ApiResult | Record<string, unknown>): v is ApiResult => 'res' in v && v.res instanceof Response;

const mine = (db: Db, user: string, endpoint: string) =>
  db.prepare('SELECT * FROM push WHERE endpoint = ? AND user = ?').bind(endpoint, user).first<Sub>();

export async function handlePush(
  request: Request,
  env: PushEnv & { DB: Db },
  url: URL,
  user: string,
): Promise<ApiResult> {
  const path = url.pathname,
    method = request.method,
    db = env.DB;
  if (path === '/api/push/key' && method === 'GET') {
    if (!(await vapidReady(env))) return { res: json(404, { error: 'not set up' }) };
    return { res: json(200, { key: env.VAPID_PUBLIC }) };
  }
  const known =
    (path === '/api/push' && (method === 'PUT' || method === 'DELETE')) ||
    ((path === '/api/push/get' || path === '/api/push/test') && method === 'POST');
  if (!known) return refuse(404, 'not found', 'not found');
  // Removing a phone always works, even on a site whose reminder keys have since been taken away.
  if (method !== 'DELETE' && !(await vapidReady(env))) return refuse(404, 'not set up', 'push not set up');
  const v = await body(request, url, user);
  if (failed(v)) return v;
  const endpoint = v.endpoint as string;
  await ensurePushTable(db);

  if (path === '/api/push/get') {
    if (overLimit(user, 'read')) return refuse(429, 'too many requests', 'rate limit');
    const row = await mine(db, user, endpoint);
    return {
      res: json(
        200,
        row
          ? {
              morning: row.morning,
              evening: row.evening,
              meals: cleanMeals(readMap(row.meals)) ?? {},
              friends: isFriends(row.friends) ? row.friends : '',
            }
          : { sub: null },
      ),
    };
  }
  if (path === '/api/push/test') {
    if (overLimit(user, 'test')) return refuse(429, 'too many requests', 'rate limit');
    const row = await mine(db, user, endpoint);
    if (!row) return refuse(404, 'no reminders on this phone', 'push test unknown');
    const status = await sendPush(row, 't', env);
    if (status === 404 || status === 410) {
      await db.prepare('DELETE FROM push WHERE endpoint = ? AND user = ?').bind(endpoint, user).run();
      return refuse(410, 'subscription expired', 'push gone');
    }
    if (status < 200 || status >= 300) return refuse(502, 'push service refused', `push failed ${status}`);
    return { res: json(200, { ok: true }) };
  }
  if (overLimit(user, 'write')) return refuse(429, 'too many requests', 'rate limit');
  if (method === 'DELETE') {
    await db.prepare('DELETE FROM push WHERE endpoint = ? AND user = ?').bind(endpoint, user).run();
    return { res: json(200, { ok: true }) };
  }
  // PUT: switch reminders on (or change their times) for this phone.
  const keys = v.keys,
    meals = cleanMeals(v.meals),
    friends = v.friends === undefined ? '' : v.friends;
  if (
    !meals ||
    !isFriends(friends) ||
    !isObj(keys) ||
    !(await isPhoneKey(keys.p256dh)) ||
    !isB64u(keys.auth, 16) ||
    !isTz(v.tz) ||
    !timeOrNull(v.morning) ||
    !timeOrNull(v.evening) ||
    (v.morning === null && v.evening === null && Object.keys(meals).length === 0 && friends === '')
  )
    return refuse(400, 'bad subscription', 'bad push body');
  const existing = await db
    .prepare('SELECT user FROM push WHERE endpoint = ?')
    .bind(endpoint)
    .first<{ user: string }>();
  if (existing?.user !== user) {
    const n =
      (await db.prepare('SELECT COUNT(*) AS n FROM push WHERE user = ?').bind(user).first<{ n: number }>())?.n ?? 0;
    if (n >= MAX_PHONES) return refuse(507, 'too many phones', 'push limit');
  }
  // A phone that someone else had used is taken over by whoever is signed in now; what was sent today starts again.
  await db
    .prepare(
      `INSERT INTO push (endpoint, user, p256dh, auth, tz, morning, evening, meals, friends, t)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(endpoint) DO UPDATE SET
         p256dh = excluded.p256dh, auth = excluded.auth, tz = excluded.tz,
         morning = excluded.morning, evening = excluded.evening, meals = excluded.meals, friends = excluded.friends,
         t = excluded.t,
         friends_sent = CASE WHEN push.user = excluded.user THEN push.friends_sent ELSE NULL END,
         meals_sent = CASE WHEN push.user = excluded.user THEN push.meals_sent ELSE NULL END,
         m_sent = CASE WHEN push.user = excluded.user THEN push.m_sent ELSE NULL END,
         e_sent = CASE WHEN push.user = excluded.user THEN push.e_sent ELSE NULL END,
         user = excluded.user`,
    )
    .bind(
      endpoint,
      user,
      keys.p256dh,
      keys.auth,
      v.tz,
      v.morning,
      v.evening,
      JSON.stringify(meals),
      friends,
      Date.now(),
    )
    .run();
  return { res: json(200, { ok: true }) };
}
