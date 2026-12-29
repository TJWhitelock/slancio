// The reminders API. Each phone that switches reminders on has one row, which only its own person can read or change.
//   GET    /api/push/key   the site's public key, or 404 if reminders are not set up on this site
//   POST   /api/push/get   { endpoint }                                → { morning, evening, meals } or { sub: null }
//   PUT    /api/push       { endpoint, keys: { p256dh, auth }, tz, morning, evening, meals, friends, work, paused, weigh,
//                            study, habits }   every field is required; anything left out or wrong is refused
// meals: an object of meal (breakfast, lunch, snack, dinner) → "HH:MM"; {} for none.
// friends (stage 4): letters from "rkc" for Friends notifications (requests, kudos, comments); "" off. A phone may
// have only these on, with no reminder times.
// work (16 Dec): minutes of warning before a workout (15, 30 or 60); null off.
// paused (phase 2, 16 Dec): true sends this phone nothing at all, the test included, until false.
// study (phase 3.2): 0 reminds at a study block's start, 10 also 10 minutes before; null off.
// habits (18 Dec): habit key → "HH:MM", sent at that time, ticked or not (Tom, 28 Dec) (up to the habits' ceiling,
// MAX_HABITS); {} for none.
// weigh (phase 3.3): true makes the morning reminder say "Weigh-in today." on a weigh-in day.
//   PUT    /api/push/schedule { stamp, items: [[at, k], …], endOnly? }   the person's plan schedule, replaced whole
// endOnly (Just the days, 26 Dec): true sends only "Anything left to tick", on any day, whatever days the schedule
// covers; the app leaves it out with Days and times (false means the same). Anything else is refused.
// items: up to 200, 'w' with "YYYY-MM-DDTHH:MM" (a workout's start), 'x' with "YYYY-MM-DD" (something is owed that
// day), 'o' with "YYYY-MM-DD" (a day off: no morning or meal reminders) or 'n' with "YYYY-MM-DD|b,l" (meals had that
// day, by their letters: no reminder for them). stamp: when the phone worked it out (ms); an
// older one than the stored one is refused (409), so a phone that was behind can't replace a newer schedule. Every
// signed-in copy of the app sends it (a tick on a laptop counts); it is kept only while the person has a phone with
// reminders, and otherwise answered 200 and dropped.
//   GET    /api/push/sent  the bell's reminders sent in the last 2 days → { items: [{ k, a, at, title }] } (phase 2)
//   DELETE /api/push       { endpoint }
//   POST   /api/push/test  { endpoint }                                sends a test reminder to that phone (409 if off)
import { type ApiResult, checkWrite, type Db, isJsonType, overLimit, readBody, refuse } from './api.ts';
import { json } from './headers.ts';
import { NOTES, PLAIN, studyNote, workoutNote } from '../shared/notes.ts';
import {
  AT_DAY,
  AT_WORK,
  ensurePushTable,
  forgetScheduleIfNoPhones,
  isLead,
  isB64u,
  isFriends,
  isPhoneKey,
  isPushEndpoint,
  isStudy,
  cleanMeals,
  cleanHabitTimes,
  AT_HABITS,
  AT_MEALS,
  readMap,
  isTz,
  type PushEnv,
  sendPush,
  studyCapped,
  type Sub,
  TIME,
  vapidReady,
} from './push.ts';

/** How many phones one person can have reminders on. */
export const MAX_PHONES = 10;
/** A phone's save: room for every habit's reminder time, up to the habits' ceiling with the longest keys. */
const MAX_BODY = 8192;
/** The plan schedule: 14 days of workouts and days with something left. */
export const MAX_SCHEDULE = 200;
/** Room for 14 days' habits listed, up to the habits' ceiling with the longest keys, beside the rest. */
const MAX_SCHEDULE_BODY = 65_536;
/** How far ahead of the server's clock a phone's stamp may be. */
const STAMP_AHEAD_MS = 10 * 60_000;

/** The schedule's stamp row: the stamp never lowered, `t` when the server took it, and the end-of-day flag set by the
 *  newest upload only (two landing at once: the older never sets it back). Binds: user, stamp, t, endonly (1 or null). */
export const STAMP_UPSERT = `INSERT INTO remind_stamp (user, stamp, t, endonly) VALUES (?, ?, ?, ?)
  ON CONFLICT(user) DO UPDATE SET stamp = MAX(remind_stamp.stamp, excluded.stamp), t = excluded.t,
    endonly = CASE WHEN excluded.stamp >= remind_stamp.stamp THEN excluded.endonly ELSE remind_stamp.endonly END`;
/** PUT /api/push/schedule: the person's schedule, replaced in one batch. */
async function putSchedule(request: Request, db: Db, url: URL, user: string): Promise<ApiResult> {
  const bad = checkWrite(request, url, user);
  if (bad) return bad;
  if (!isJsonType(request.headers.get('Content-Type'))) return refuse(415, 'json only', 'not json');
  if (overLimit(user, 'write')) return refuse(429, 'too many requests', 'rate limit');
  const b = await readBody(request, MAX_SCHEDULE_BODY);
  if (b.tooBig) return refuse(413, 'too large', 'too large');
  const v = b.value;
  // A stamp from a phone whose clock is far ahead would lock out every other phone: refused (review).
  if (
    !isObj(v) ||
    !Number.isSafeInteger(v.stamp) ||
    (v.stamp as number) <= 0 ||
    (v.stamp as number) > Date.now() + STAMP_AHEAD_MS ||
    !Array.isArray(v.items) ||
    // Just the days (26 Dec): only the end-of-day reminder; true, or false or left out (Days and times).
    (Object.hasOwn(v, 'endOnly') && typeof v.endOnly !== 'boolean')
  )
    return refuse(400, 'bad schedule', 'bad schedule');
  const items = v.items as unknown[];
  if (
    items.length > MAX_SCHEDULE ||
    !items.every(
      (x) =>
        Array.isArray(x) &&
        x.length === 2 &&
        (((x[1] === 'w' || x[1] === 'y' || x[1] === 'q' || x[1] === 'u') &&
          typeof x[0] === 'string' &&
          AT_WORK.test(x[0])) ||
          (x[1] === 'h' && typeof x[0] === 'string' && AT_HABITS.test(x[0])) ||
          (x[1] === 'n' && typeof x[0] === 'string' && AT_MEALS.test(x[0])) ||
          ((x[1] === 'x' || x[1] === 'o' || x[1] === 'g') && typeof x[0] === 'string' && AT_DAY.test(x[0]))),
    )
  )
    return refuse(400, 'bad schedule', 'bad schedule');
  await ensurePushTable(db);
  // No phone with reminders: nothing to send it for, so nothing is kept, and anything left from a phone that has
  // gone is forgotten too (F3, 16 Dec).
  if (!(await db.prepare('SELECT 1 AS n FROM push WHERE user = ? LIMIT 1').bind(user).first())) {
    await forgetScheduleIfNoPhones(db, user);
    return { res: json(200, { ok: true }) };
  }
  const was = await db.prepare('SELECT stamp FROM remind_stamp WHERE user = ?').bind(user).first<{ stamp: number }>();
  if (was && was.stamp > (v.stamp as number)) return refuse(409, 'older schedule', 'schedule older');
  const seen = new Set<string>(),
    // Study: the first 3 blocks a day by time, however many are sent (audit change 6, Tom, 28 Dec).
    study = new Set(studyCapped((items as [string, string][]).filter(([, k]) => k === 'y').map(([at]) => at))),
    rows = (items as [string, string][]).filter(
      ([at, k]) => (k !== 'y' || study.has(at)) && !seen.has(`${at}|${k}`) && seen.add(`${at}|${k}`),
    );
  // Replaced only if no newer schedule landed since the check above (two devices at once: review). The batch runs as
  // one transaction, in order, so the stamp is read before it is raised below.
  const newer = 'EXISTS (SELECT 1 FROM remind_stamp WHERE user = ? AND stamp > ?)';
  await db.batch([
    db.prepare(`DELETE FROM remind WHERE user = ? AND NOT ${newer}`).bind(user, user, v.stamp),
    ...rows.map(([at, k]) =>
      db
        .prepare(`INSERT OR IGNORE INTO remind (user, at, k) SELECT ?, ?, ? WHERE NOT ${newer}`)
        .bind(user, at, k, user, v.stamp),
    ),
    // Never lowered, even by two uploads at once; `t` is when the server took it (the evening reminder trusts a
    // schedule only while it is recent: push.ts). `endonly` (Just the days): only "Anything left to tick" is sent,
    // whatever days the schedule covers; set by the newest upload only, and cleared by one without it.
    db.prepare(STAMP_UPSERT).bind(user, v.stamp, Date.now(), v.endOnly === true ? 1 : null),
  ]);
  return { res: json(200, { ok: true }) };
}

/** The fields of PUT /api/push, all required: anything else is refused. */
const PUT_FIELDS: readonly string[] = [
  'endpoint',
  'keys',
  'tz',
  'morning',
  'evening',
  'meals',
  'friends',
  'work',
  'paused',
  'weigh',
  'study',
  'habits',
];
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
  if (path === '/api/push/schedule' && method === 'PUT') return putSchedule(request, db, url, user);
  // The bell (phase 2, 16 Dec): this person's reminders sent in the last 2 days, newest first. Kind and time only.
  if (path === '/api/push/sent' && method === 'GET') {
    if (overLimit(user, 'read')) return refuse(429, 'too many requests', 'rate limit');
    await ensurePushTable(db);
    // Older ones are erased every 15 minutes (purgeRemind), so what is here is the last 2 days.
    const { results } = await db
      .prepare('SELECT k, a, at FROM sent WHERE user = ? ORDER BY at DESC, k LIMIT 50')
      .bind(user)
      .all<{ k: string; a: string | null; at: number }>();
    // Each with the words its notification had (src/shared/notes.ts), so the app never imports the service worker's
    // words (the worker is a classic script and must not share a chunk with the app).
    const items = results.map((x) => ({
      ...x,
      title: x.k === 'w' ? workoutNote(x.a).title : x.k === 'y' ? studyNote(x.a).title : (NOTES[x.k] ?? PLAIN).title,
    }));
    return { res: json(200, { items }) };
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
              work: isLead(Number(row.work)) ? Number(row.work) : null,
              paused: row.paused === '1',
              weigh: row.weigh === '1',
              study: isStudy(row.study) ? Number(row.study) : null,
              habits: cleanHabitTimes(readMap(row.habits)) ?? {},
            }
          : { sub: null },
      ),
    };
  }
  if (path === '/api/push/test') {
    if (overLimit(user, 'test')) return refuse(429, 'too many requests', 'rate limit');
    const row = await mine(db, user, endpoint);
    if (!row) return refuse(404, 'no reminders on this phone', 'push test unknown');
    // Reminders switched off on this phone (17 Dec): nothing comes, the test included.
    if (row.paused === '1') return refuse(409, 'reminders are off on this phone', 'push test paused');
    const status = await sendPush(row, 't', env);
    if (status === 404 || status === 410) {
      await db.prepare('DELETE FROM push WHERE endpoint = ? AND user = ?').bind(endpoint, user).run();
      await forgetScheduleIfNoPhones(db, user);
      return refuse(410, 'subscription expired', 'push gone');
    }
    if (status < 200 || status >= 300) return refuse(502, 'push service refused', `push failed ${status}`);
    return { res: json(200, { ok: true }) };
  }
  if (overLimit(user, 'write')) return refuse(429, 'too many requests', 'rate limit');
  if (method === 'DELETE') {
    await db.prepare('DELETE FROM push WHERE endpoint = ? AND user = ?').bind(endpoint, user).run();
    await forgetScheduleIfNoPhones(db, user);
    return { res: json(200, { ok: true }) };
  }
  // PUT: switch reminders on (or change their times) for this phone.
  const keys = v.keys,
    meals = cleanMeals(v.meals),
    friends = v.friends,
    work = v.work,
    paused = v.paused,
    weigh = v.weigh,
    study = v.study,
    habits = cleanHabitTimes(v.habits);
  if (
    !Object.keys(v).every((k) => PUT_FIELDS.includes(k)) ||
    typeof paused !== 'boolean' ||
    typeof weigh !== 'boolean' ||
    (study !== null && study !== 0 && study !== 10) ||
    !meals ||
    !habits ||
    !isFriends(friends) ||
    (work !== null && !isLead(work)) ||
    !isObj(keys) ||
    !(await isPhoneKey(keys.p256dh)) ||
    !isB64u(keys.auth, 16) ||
    !isTz(v.tz) ||
    !timeOrNull(v.morning) ||
    !timeOrNull(v.evening) ||
    (v.morning === null &&
      v.evening === null &&
      Object.keys(meals).length === 0 &&
      Object.keys(habits).length === 0 &&
      friends === '' &&
      work === null &&
      study === null)
  )
    return refuse(400, 'bad subscription', 'bad push body');
  const existing = await db
    .prepare('SELECT user, p256dh, auth FROM push WHERE endpoint = ?')
    .bind(endpoint)
    .first<{ user: string; p256dh: string; auth: string }>();
  // Someone else's phone moves to whoever is signed in only as the same browser subscription: its keys, which the API
  // never gives out (security A-5). Knowing the address alone takes nothing; the owner removes the row first.
  if (existing && existing.user !== user && (existing.p256dh !== keys.p256dh || existing.auth !== keys.auth))
    return refuse(409, 'phone in use', 'push in use');
  if (existing?.user !== user) {
    const n =
      (await db.prepare('SELECT COUNT(*) AS n FROM push WHERE user = ?').bind(user).first<{ n: number }>())?.n ?? 0;
    if (n >= MAX_PHONES) return refuse(507, 'too many phones', 'push limit');
  }
  // A phone that someone else had used (the same subscription, above) is taken over by whoever is signed in now; what
  // was sent today starts again. The same check is in the statement, so a row changed in between is never taken.
  await db
    .prepare(
      `INSERT INTO push (endpoint, user, p256dh, auth, tz, morning, evening, meals, friends, work, t, paused, weigh, study, habits)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(endpoint) DO UPDATE SET
         p256dh = excluded.p256dh, auth = excluded.auth, tz = excluded.tz,
         morning = excluded.morning, evening = excluded.evening, meals = excluded.meals, friends = excluded.friends,
         work = excluded.work,
         paused = excluded.paused, weigh = excluded.weigh, study = excluded.study, habits = excluded.habits,
         habits_sent = CASE WHEN push.user = excluded.user THEN push.habits_sent ELSE NULL END,
         y_sent = CASE WHEN push.user = excluded.user THEN push.y_sent ELSE NULL END,
         w_sent = CASE WHEN push.user = excluded.user THEN push.w_sent ELSE NULL END,
         t = excluded.t,
         friends_sent = CASE WHEN push.user = excluded.user THEN push.friends_sent ELSE NULL END,
         meals_sent = CASE WHEN push.user = excluded.user THEN push.meals_sent ELSE NULL END,
         m_sent = CASE WHEN push.user = excluded.user THEN push.m_sent ELSE NULL END,
         e_sent = CASE WHEN push.user = excluded.user THEN push.e_sent ELSE NULL END,
         user = excluded.user
       WHERE push.user = excluded.user OR (push.p256dh = excluded.p256dh AND push.auth = excluded.auth)`,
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
      work === null ? null : String(work as number),
      Date.now(),
      paused === true ? '1' : null,
      weigh === true ? '1' : null,
      study === 0 || study === 10 ? String(study) : null,
      JSON.stringify(habits),
    )
    .run();
  return { res: json(200, { ok: true }) };
}
