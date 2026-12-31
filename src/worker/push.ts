// Reminders by web push. Everything here uses the platform's own WebCrypto, so there is nothing extra to trust.
// - Which push services a phone's subscription may point at (the Worker never sends anywhere else).
// - When a reminder is due, in the phone's own time zone.
// - Signing (VAPID, RFC 8292) and encrypting (aes128gcm, RFC 8291) a push. The message itself only says which
//   reminder it is, so nothing from anyone's data goes through Apple's, Google's or anyone else's push servers.
import type { Db } from './api.ts';
import { MAX_HABITS, STUDY_PER_DAY } from '../shared/limits.ts';
import { makeTables } from './tables.ts';

/** The reminders tables (schema.sql has the same statements, with a note on each column). */
export const PUSH_TABLES: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS push (
    endpoint TEXT PRIMARY KEY,
    user     TEXT NOT NULL,
    p256dh   TEXT NOT NULL,
    auth     TEXT NOT NULL,
    tz       TEXT NOT NULL,
    morning  TEXT,
    evening  TEXT,
    m_sent   TEXT,
    e_sent   TEXT,
    t        INTEGER NOT NULL,
    meals    TEXT,
    meals_sent TEXT,
    friends  TEXT,
    friends_sent TEXT,
    work     TEXT,
    w_sent   TEXT,
    paused   TEXT,
    weigh    TEXT,
    study    TEXT,
    y_sent   TEXT,
    habits   TEXT,
    habits_sent TEXT
  )`,
  'CREATE INDEX IF NOT EXISTS push_user ON push (user)',
  // The person's schedule from their plan (16 Dec): kind and local time only, replaced whole by any of their phones.
  'CREATE TABLE IF NOT EXISTS remind (user TEXT NOT NULL, at TEXT NOT NULL, k TEXT NOT NULL, PRIMARY KEY (user, at, k))',
  'CREATE TABLE IF NOT EXISTS remind_stamp (user TEXT PRIMARY KEY, stamp INTEGER NOT NULL, t INTEGER)',
  // Reminders sent, for the bell (phase 2, 16 Dec): kind and time only, kept 2 days.
  'CREATE TABLE IF NOT EXISTS sent (user TEXT NOT NULL, k TEXT NOT NULL, ref TEXT NOT NULL, at INTEGER NOT NULL, a TEXT, PRIMARY KEY (user, k, ref))',
];

export type Kind = 'm' | 'mg' | 'e' | 'w' | 'y' | 'h' | MealKind | FriendKind | '+';
/** One reminder due for a phone in a run (phase 3.5): how it is claimed (so two runs can never both send it), and
 *  how the claim is given back if the push doesn't get through. */
interface Due {
  kind: Exclude<Kind, '+'>;
  /** A workout's or study block's start ("HH:MM"), or null. */
  a: string | null;
  /** What the bell's list keys it by (the day, the start, or the study key). */
  ref: string;
  ttl: number;
  claim(): Promise<boolean>;
  giveBack(status: number): Promise<void>;
}
/** Reminders from the plan (16 Dec, phase 1): before a workout ('w'). The phone works the times out (the day's rules
 *  live in the app) and sends the person's next 14 days as kind and local time only: 'w' "YYYY-MM-DDTHH:MM" for each
 *  workout, and 'x' "YYYY-MM-DD" for each day with something left (the evening reminder comes only then). */
export const WORK_LEADS = [15, 30, 60] as const;
export const isLead = (v: unknown): v is (typeof WORK_LEADS)[number] => WORK_LEADS.includes(v as 15);
export const AT_WORK = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])T([01]\d|2[0-3]):[0-5]\d$/;
export const AT_DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
/** How late a workout reminder may still go: 10 minutes after it was due (Fable's review), never after the start. */
export const WORK_LATE_MINS = 10;
/** F2 (16 Dec, owner): a schedule decides the evening reminder for all it covers. With none sent for 7 days (the app
 *  not opened), the evening reminder stops until the app sends one again: nightly pings to someone who has stopped
 *  opening the app are nagging. */
export const FRESH_MS = 7 * 86_400_000;
/** The same for the morning and meal reminders (audit change 2, Tom, 28 Dec): they go only while this person has sent a
 *  schedule, or this phone was saved, in the last 7 days (the app sends both when it is opened, the phone at least once a
 *  day), and come back on the next open. */
export const opened = (scheduleAt: number | null | undefined, phoneAt: number, now: number): boolean =>
  (scheduleAt ?? 0) >= now - FRESH_MS || phoneAt >= now - FRESH_MS;
/** Friends notifications (stage 4): a follow request ('fr'), or kudos and comments together ("New on your posts", 'fp':
 *  Tom, 28 Dec). The push says only which: no names, no text, no post. */
export type FriendKind = 'fr' | 'fp' | 'fl';
/** The switch letter of each: requests, kudos, comments, and (31 Dec) items someone else added to a shared shopping
 *  list ('fl', "Shared list updated": never which list, who or how many). */
export type FriendSwitch = 'r' | 'k' | 'c' | 'l';
/** A phone's Friends switches: letters from "rkcl", each once (none: off). */
export const isFriends = (v: unknown): v is string => typeof v === 'string' && /^(?!.*(.).*\1)[rkcl]{0,4}$/.test(v);
/** Meal reminders: each push says only which meal it is (breakfast, lunch, snack, dinner, and the morning and evening
 *  snacks of eating 5 or 6 times a day, 22 Dec); the words are on the phone. In the order of the day. */
export type MealKind = 'b' | 'l' | 's' | 'd' | 'ma' | 'me';
export const MEAL_KINDS = {
  breakfast: 'b',
  amsnack: 'ma',
  lunch: 'l',
  snack: 's',
  dinner: 'd',
  evesnack: 'me',
} as const satisfies Record<string, MealKind>;
export type MealSlot = keyof typeof MEAL_KINDS;
const MEAL_SLOTS = Object.keys(MEAL_KINDS) as MealSlot[];
/** A phone's meal reminder times, as sent: an object of meal → "HH:MM", only the six meals. Null if anything is off. */
export function cleanMeals(v: unknown): Partial<Record<MealSlot, string>> | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const out: Partial<Record<MealSlot, string>> = {};
  for (const [k, at] of Object.entries(v)) {
    if (!(MEAL_SLOTS as string[]).includes(k) || typeof at !== 'string' || !TIME.test(at)) return null;
    out[k as MealSlot] = at;
  }
  return out;
}
/** Habit reminders (owner, 18 Dec; Tom, 28 Dec: "at this time", ticked or not): per habit on each phone, at a time.
 *  The phone's times are habit key → "HH:MM" (habit keys are the plan's random ids, never names); the schedule says,
 *  per day, which habits are on that day's list ('h' "YYYY-MM-DD|key,key"). The push says only "Habits". */
const HABIT_KEY = /^[A-Za-z0-9_-]{1,40}$/;
export const AT_HABITS = new RegExp(
  `^\\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\\d|3[01])\\|[A-Za-z0-9_-]{1,40}(,[A-Za-z0-9_-]{1,40}){0,${MAX_HABITS - 1}}$`,
);
/** The meals logged or ticked on a day (audit change 3, Tom, 28 Dec): 'n' "YYYY-MM-DD|b,l", by the meals' letters, up
 *  to six. No reminder goes for a meal already had that day. */
export const AT_MEALS = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\|(b|ma|l|s|d|me)(,(b|ma|l|s|d|me)){0,5}$/;
/** A phone's habit reminder times, as sent: up to the habits' ceiling, each a key and "HH:MM". Null if anything is off
 *  or missing. */
export function cleanHabitTimes(v: unknown): Record<string, string> | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const e = Object.entries(v);
  if (e.length > MAX_HABITS) return null;
  const out: Record<string, string> = {};
  for (const [k, at] of e) {
    if (!HABIT_KEY.test(k) || typeof at !== 'string' || !TIME.test(at)) return null;
    out[k] = at;
  }
  return out;
}
/** The habits due now on this phone: their time passed today by less than 30 minutes, not sent today, and on today's
 *  list by the schedule (`listed`: the keys for today). */
export function habitsDue(s: Sub, now: Date, listed: ReadonlySet<string>): string[] {
  if (!isTz(s.tz) || !listed.size) return [];
  const { date, mins } = localNow(now, s.tz),
    times = cleanHabitTimes(readMap(s.habits)) ?? {},
    sent = readMap(s.habits_sent);
  return Object.entries(times)
    .filter(([k, at]) => {
      if (!listed.has(k) || sent[k] === date) return false;
      const t = Number(at.slice(0, 2)) * 60 + Number(at.slice(3, 5));
      return mins >= t && mins < t + LATE_MINS;
    })
    .map(([k]) => k);
}
/** The "sent" record as a JSON object: itself when it is one, otherwise (missing, or junk never written by the app) an
 *  empty object, so a day's claim always sticks and nothing is sent twice. */
const IS_OBJ = "json_valid(meals_sent) AND json_type(meals_sent) = 'object'";
const SENT_OBJ = `CASE WHEN ${IS_OBJ} THEN meals_sent ELSE '{}' END`;
const H_IS_OBJ = "json_valid(habits_sent) AND json_type(habits_sent) = 'object'";
const H_SENT_OBJ = `CASE WHEN ${H_IS_OBJ} THEN habits_sent ELSE '{}' END`;
/** The stored JSON read back (meal times, or the dates each was sent): an empty object for anything unexpected. */
export function readMap(s: string | null | undefined): Record<string, string> {
  try {
    const v = JSON.parse(s ?? '{}') as unknown;
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, string>) : {};
  } catch {
    return {};
  }
}
/** Bytes in a plain ArrayBuffer, as WebCrypto wants them. */
type Bytes = Uint8Array<ArrayBuffer>;

export interface PushEnv {
  VAPID_PUBLIC?: string;
  VAPID_PRIVATE?: string;
  VAPID_SUBJECT?: string;
}

const B64U = /^[A-Za-z0-9_-]+$/;
export const fromB64u = (s: string): Bytes => {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
};
export const toB64u = (b: Bytes): string =>
  btoa(String.fromCharCode(...b))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
/** True if a phone's public key is a real point on the P-256 curve. */
export async function isPhoneKey(p256dh: unknown): Promise<boolean> {
  if (!isB64u(p256dh, 65)) return false;
  try {
    await crypto.subtle.importKey('raw', fromB64u(p256dh), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    return true;
  } catch {
    return false;
  }
}
/** A base64url string that decodes to exactly `bytes` bytes. */
export const isB64u = (s: unknown, bytes: number): s is string => {
  if (typeof s !== 'string' || !B64U.test(s) || s.length > 200) return false;
  try {
    return fromB64u(s).length === bytes;
  } catch {
    return false;
  }
};

/** The push services browsers use. A subscription pointing anywhere else is refused, so the Worker can't be made
 *  to send requests to other addresses. */
const PUSH_HOST = [
  /^fcm\.googleapis\.com$/,
  /^android\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /^[a-z0-9-]+\.push\.services\.mozilla\.com$/,
  /^web\.push\.apple\.com$/,
  /^[a-z0-9-]+\.notify\.windows\.com$/,
];
export const MAX_ENDPOINT = 1000;
export function isPushEndpoint(u: unknown): u is string {
  if (typeof u !== 'string' || u.length > MAX_ENDPOINT) return false;
  let url: URL;
  try {
    url = new URL(u);
  } catch {
    return false;
  }
  return (
    url.protocol === 'https:' &&
    !url.port &&
    !url.username &&
    !url.password &&
    url.href === u &&
    PUSH_HOST.some((r) => r.test(url.hostname))
  );
}

export const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
/** A time zone the platform knows, such as Europe/London. */
export function isTz(tz: unknown): tz is string {
  if (typeof tz !== 'string' || tz.length > 64 || !/^[A-Za-z0-9_+\-/]+$/.test(tz)) return false;
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Today's date and the minutes since midnight, in a time zone. */
export function localNow(now: Date, tz: string): { date: string; mins: number } {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(now)
      .map((x) => [x.type, x.value]),
  );
  return { date: `${p.year}-${p.month}-${p.day}`, mins: Number(p.hour) * 60 + Number(p.minute) };
}

export interface Sub {
  user: string;
  endpoint: string;
  /** When this phone was last saved (ms): the app saves it again at least once a day while it is opened. */
  t: number;
  p256dh: string;
  auth: string;
  tz: string;
  morning: string | null;
  evening: string | null;
  m_sent: string | null;
  e_sent: string | null;
  /** Meal reminder times (JSON: meal → "HH:MM"), and the day each was last sent (JSON: meal → date). */
  meals: string | null;
  meals_sent: string | null;
  /** Friends notifications on (stage 4): letters from "rkc"; null or "": off. */
  friends?: string | null;
  /** When each friend kind was last sent here (JSON: kind -> ms). */
  friends_sent?: string | null;
  /** Before a workout (16 Dec): minutes of warning ("15", "30" or "60"); null: off. */
  work?: string | null;
  /** The last workout entry sent to this phone ("YYYY-MM-DDTHH:MM"). */
  w_sent?: string | null;
  /** "Pause all" on this phone (phase 2, 16 Dec): "1" sends it nothing at all, Friends included; null: as set. */
  paused?: string | null;
  /** Phase 3.3: '1' when this phone's morning reminder says so on a weigh-in day. */
  weigh?: string | null;
  /** Phase 3.2: before study blocks: '0' at the start, '10' also 10 minutes before; null off. */
  study?: string | null;
  /** The last study reminder sent: "<block start>#b" (10 before) or "#s" (at the start), so each goes once. */
  y_sent?: string | null;
  /** Habit reminder times (JSON: habit key → "HH:MM"), and the day each was last sent (JSON: key → date). */
  habits?: string | null;
  habits_sent?: string | null;
}

/** Wall-clock minutes from 2000-01-01 for "YYYY-MM-DDTHH:MM" (or a date and minutes): for comparing local times. */
const wall = (date: string, mins: number): number =>
  Math.round(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)) / 60_000) + mins;
const wallOf = (at: string): number => wall(at.slice(0, 10), +at.slice(11, 13) * 60 + +at.slice(14, 16));
/** The workout to remind this phone of now, if any: the latest entry after the last one sent whose warning time
 *  (start − lead) has come, by no more than 10 minutes, and whose start hasn't. `ats` sorted. */
export function workDue(s: Sub, ats: readonly string[], now: Date): string | null {
  const lead = Number(s.work);
  if (!isLead(lead) || !isTz(s.tz)) return null;
  const { date, mins } = localNow(now, s.tz),
    n = wall(date, mins);
  let pick: string | null = null;
  for (const at of ats) {
    if (!AT_WORK.test(at) || (s.w_sent && at <= s.w_sent)) continue;
    const start = wallOf(at),
      from = start - lead;
    if (n >= from && n <= from + WORK_LATE_MINS && n < start) pick = at;
  }
  return pick;
}
/** Study reminders (phase 3.2): at the start, it may still go for 10 minutes (study can start a little late, unlike a
 *  workout warning); 10 minutes before, only until the start. */
export const STUDY_LATE_MINS = 10;
export const isStudy = (v: unknown): v is '0' | '10' => v === '0' || v === '10';
/** The study reminder due now for this phone, if any: the block's start ("YYYY-MM-DDTHH:MM") and which ("#b" 10
 *  minutes before, "#s" at the start), later than the last one sent. `ats` sorted. */
export function studyDue(s: Sub, ats: readonly string[], now: Date): { at: string; key: string; until: number } | null {
  if (!isStudy(s.study) || !isTz(s.tz)) return null;
  const { date, mins } = localNow(now, s.tz),
    n = wall(date, mins);
  let pick: { at: string; key: string; until: number } | null = null;
  for (const at of ats) {
    if (!AT_WORK.test(at)) continue;
    const start = wallOf(at),
      opts: [string, number, number][] = [[`${at}#s`, start, start + STUDY_LATE_MINS]];
    if (s.study === '10') opts.unshift([`${at}#b`, start - 10, start]);
    for (const [key, from, to] of opts)
      if (n >= from && n < to && (!s.y_sent || key > s.y_sent)) pick = { at, key, until: start + STUDY_LATE_MINS - n };
  }
  return pick;
}
/** The study blocks a reminder may be for: the first 3 a day by time (STUDY_PER_DAY), sorted. Kept by the schedule
 *  route and again when sending (audit change 6, Tom, 28 Dec). */
export function studyCapped(ats: readonly string[]): string[] {
  const n = new Map<string, number>();
  return [...new Set(ats)].sort().filter((at) => {
    const d = at.slice(0, 10),
      k = (n.get(d) ?? 0) + 1;
    n.set(d, k);
    return k <= STUDY_PER_DAY;
  });
}
/** Minutes from now until a workout's start, on the phone's clock (null if the zone is unknown). */
export function minsTo(at: string, tz: string, now: Date): number | null {
  if (!isTz(tz) || !AT_WORK.test(at)) return null;
  const { date, mins } = localNow(now, tz);
  return wallOf(at) - wall(date, mins);
}
/** Minutes into the day of an "HH:MM". */
const timeMins = (t: string): number => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
/** A night's quiet hours from the schedule (phase 3.4): 'q' from, 'u' until, "YYYY-MM-DDTHH:MM" on the phone's clock. */
export type QuietMark = readonly [at: string, k: 'q' | 'u'];
/** How far back the last mark may be and still say what now is: a night and a bit. Older, or none, means the fixed
 *  hours (no bedtime planned, or a schedule that has run out). */
const QUIET_REACH_MINS = 36 * 60;
/** Quiet now on the phone's clock: by the person's own nights from the schedule (an hour before bed until waking,
 *  phase 3.4), or from 22:00 to 07:00 without them (Fable's review). Friends notifications and the evening check-in
 *  keep it; a time the person chose does not. */
export const quietNow = (tz: string, now: Date, marks: readonly QuietMark[] = []): boolean => {
  if (!isTz(tz)) return false;
  const { date, mins } = localNow(now, tz);
  return quietAt(date, mins, marks);
};
/** Quiet at a wall-clock moment (a day and minutes into it). The last mark at or before it decides, if recent and
 *  only while a later mark follows it: the schedule running out (or cut short) means the fixed hours that same night
 *  (review). Two marks at one time: 'q' wins (quieter). */
export function quietAt(date: string, mins: number, marks: readonly QuietMark[] = []): boolean {
  const here = wall(date, mins),
    ok = marks.filter((m) => AT_WORK.test(m[0]));
  let last: QuietMark | undefined;
  for (const m of ok)
    if (wallOf(m[0]) <= here && (!last || m[0] > last[0] || (m[0] === last[0] && m[1] === 'q'))) last = m;
  const followed = !!last && ok.some((m) => last && m[0] > last[0]);
  if (last && followed && here - wallOf(last[0]) <= QUIET_REACH_MINS) return last[1] === 'q';
  return mins >= 22 * 60 || mins < 7 * 60;
}

/** How late a reminder may still go out, and how long it may wait on the way (F4, 16 Dec): "Time for lunch" at 13:25
 *  is noise. The check runs every minute, and can itself run late. */
export const LATE_MINS = 30;
/** Friends notifications may wait an hour on the way, as before (F4 is for the clock-time reminders). */
const FRIENDS_TTL = 60 * 60;
/** The reminders due now: their time has passed today, by less than 30 minutes, and they have not been sent today.
 *  Morning and evening first, then the meals in the order of the day. `off`: today is a day off (F5), so no morning
 *  and no meals. */
export function due(s: Sub, now: Date, off = false): ('m' | 'e' | MealKind)[] {
  const { date, mins } = localNow(now, s.tz),
    out: ('m' | 'e' | MealKind)[] = [];
  const meals = cleanMeals(readMap(s.meals)) ?? {},
    sentOn = readMap(s.meals_sent);
  for (const [k, at, sent] of [
    ['m', s.morning, s.m_sent],
    ['e', s.evening, s.e_sent],
    ...MEAL_SLOTS.map((m) => [MEAL_KINDS[m], meals[m] ?? null, sentOn[m] ?? null] as const),
  ] as const) {
    if (!at || !TIME.test(at) || sent === date || (off && k !== 'e')) continue;
    const [h, m] = at.split(':').map(Number),
      t = (h ?? 0) * 60 + (m ?? 0);
    if (mins >= t && mins < t + LATE_MINS) out.push(k);
  }
  return out;
}

/** The site's signing key, made from its reminder keys, or null if they are missing or don't belong together. */
const keyCache = new Map<string, Promise<CryptoKey | null>>();
function siteKey(env: PushEnv): Promise<CryptoKey | null> {
  if (!isB64u(env.VAPID_PUBLIC, 65) || !isB64u(env.VAPID_PRIVATE, 32)) return Promise.resolve(null);
  const id = `${env.VAPID_PUBLIC}.${env.VAPID_PRIVATE}`;
  let k = keyCache.get(id);
  if (!k) {
    const pub = fromB64u(env.VAPID_PUBLIC);
    const jwk = { kty: 'EC', crv: 'P-256', x: toB64u(pub.slice(1, 33)), y: toB64u(pub.slice(33, 65)) };
    k = (async () => {
      try {
        const key = await crypto.subtle.importKey(
          'jwk',
          { ...jwk, d: env.VAPID_PRIVATE },
          { name: 'ECDSA', namedCurve: 'P-256' },
          false,
          ['sign'],
        );
        // Importing alone doesn't prove the halves match, so sign and check with the public half.
        const pubKey = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, [
          'verify',
        ]);
        const probe = utf8('slancio'),
          alg = { name: 'ECDSA', hash: 'SHA-256' };
        return (await crypto.subtle.verify(alg, pubKey, await crypto.subtle.sign(alg, key, probe), probe)) ? key : null;
      } catch {
        return null;
      }
    })();
    keyCache.set(id, k);
  }
  return k;
}
/** True when this site has working reminder keys: both halves, belonging together, and a contact address. */
export const vapidReady = async (env: PushEnv): Promise<boolean> =>
  /^(https:\/\/|mailto:)\S+$/.test(env.VAPID_SUBJECT ?? '') && (await siteKey(env)) !== null;

const enc = new TextEncoder();
const utf8 = (t: string): Bytes => new Uint8Array(enc.encode(t));

/** The Authorization header for one push service: a short-lived token signed with the site's private key. */
export async function vapidAuth(endpoint: string, env: PushEnv, now = Date.now()): Promise<string> {
  const key = await siteKey(env);
  if (!key) throw new Error('reminder keys not set up');
  const h = toB64u(utf8(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const c = toB64u(
    utf8(
      JSON.stringify({
        aud: new URL(endpoint).origin,
        exp: Math.floor(now / 1000) + 12 * 3600,
        sub: env.VAPID_SUBJECT,
      }),
    ),
  );
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, utf8(`${h}.${c}`)));
  return `vapid t=${h}.${c}.${toB64u(sig)}, k=${env.VAPID_PUBLIC}`;
}

const cat = (...a: Bytes[]): Bytes => {
  const out = new Uint8Array(a.reduce((n, x) => n + x.length, 0));
  let at = 0;
  for (const x of a) {
    out.set(x, at);
    at += x.length;
  }
  return out;
};
const hkdf = async (salt: Bytes, ikm: Bytes, info: Bytes, bytes: number): Promise<Bytes> =>
  new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'HKDF', hash: 'SHA-256', salt, info },
      await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']),
      bytes * 8,
    ),
  );

/** Encrypts a message for one phone (RFC 8291, aes128gcm, one record). Only that phone can read it. */
export async function encrypt(
  message: Bytes,
  p256dh: string,
  auth: string,
  salt: Bytes = crypto.getRandomValues(new Uint8Array(16)),
  serverKeys?: CryptoKeyPair, // only for checking against the RFC's worked example
): Promise<Bytes> {
  const ua = fromB64u(p256dh),
    secret = fromB64u(auth);
  const mine =
    serverKeys ??
    ((await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair);
  const asPub = new Uint8Array((await crypto.subtle.exportKey('raw', mine.publicKey)) as ArrayBuffer);
  const theirs = await crypto.subtle.importKey('raw', ua, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(
    await crypto.subtle.deriveBits(
      // The standard name is `public`; the Workers type definitions spell it `$public`.
      { name: 'ECDH', public: theirs } as unknown as Parameters<typeof crypto.subtle.deriveBits>[0],
      mine.privateKey,
      256,
    ),
  );
  const ikm = await hkdf(secret, shared, cat(utf8('WebPush: info\0'), ua, asPub), 32);
  const cek = await hkdf(salt, ikm, utf8('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, utf8('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const body = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, cat(message, new Uint8Array([2]))),
  );
  const rs = new Uint8Array([0, 0, 16, 0]); // record size 4096
  return cat(salt, rs, new Uint8Array([asPub.length]), asPub, body);
}

/** Sends one reminder to one phone. Returns the push service's status (0 if it couldn't be reached). */
export async function sendPush(
  s: Pick<Sub, 'endpoint' | 'p256dh' | 'auth'>,
  kind: Kind,
  env: PushEnv,
  fetchFn: typeof fetch = fetch,
  /** A workout's start ("HH:MM", shown as "Workout at 18:00"), how long the push may wait before it is pointless, and
   *  for '+' (phase 3.5) the reminders it carries, each with its start where it has one. */
  opts?: { a?: string; ttl?: number; x?: { k: Kind; a?: string }[] },
): Promise<number> {
  if (!isPushEndpoint(s.endpoint)) return 0;
  try {
    const msg = opts?.x ? { k: kind, x: opts.x } : opts?.a ? { k: kind, a: opts.a } : { k: kind };
    const body = await encrypt(utf8(JSON.stringify(msg)), s.p256dh, s.auth);
    const r = await fetchFn(s.endpoint, {
      method: 'POST',
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
      headers: {
        Authorization: await vapidAuth(s.endpoint, env),
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: String(opts?.ttl ?? LATE_MINS * 60),
        // A reminder before a workout is worth waking a dozing phone for (Fable's review); the rest can wait a little.
        Urgency: kind === 'w' || opts?.x?.some((i) => i.k === 'w') ? 'high' : 'normal',
      },
      body,
    });
    return r.status;
  } catch {
    return 0;
  }
}

/** With no phone left for reminders, the schedule is no longer needed: it goes (review). */
export async function forgetScheduleIfNoPhones(db: Db, user: string): Promise<void> {
  const n =
    (await db.prepare('SELECT COUNT(*) AS n FROM push WHERE user = ?').bind(user).first<{ n: number }>())?.n ?? 0;
  if (n) return;
  await db.batch([
    db.prepare('DELETE FROM remind WHERE user = ?').bind(user),
    db.prepare('DELETE FROM remind_stamp WHERE user = ?').bind(user),
    db.prepare('DELETE FROM sent WHERE user = ?').bind(user),
  ]);
}
/** How long the bell keeps a reminder that was sent (phase 2, 16 Dec). */
export const SENT_KEEP_MS = 2 * 86_400_000;
/** Records a reminder the push service took, for the bell: one row per reminder (`ref`: the workout's start, or the
 *  day of a daily one), however many phones got it. Kind and time only. */
async function noteSent(db: Db, user: string, k: string, ref: string, a: string | null, now: Date): Promise<void> {
  // The bell's list is a nicety: a failure here must never stop the run or the other reminders (review).
  try {
    await db
      .prepare('INSERT OR IGNORE INTO sent (user, k, ref, at, a) VALUES (?, ?, ?, ?, ?)')
      .bind(user, k, ref, now.getTime(), a)
      .run();
  } catch {
    /* the reminder went; only its line in the bell is missing */
  }
}
/** The reminders tables. Deploys don't run schema.sql, so the Worker makes them on first use (once per instance). The
 *  same statements are in schema.sql. */
let ready = false;
export async function ensurePushTable(db: Db): Promise<void> {
  if (ready) return;
  await makeTables(db, PUSH_TABLES);
  ready = true;
}
export const _resetPushTableForTest = (): void => {
  ready = false;
};

/** The scheduled run: sends what is due, forgets phones whose subscription has gone, and logs one line of counts. */
export async function runReminders(
  env: PushEnv & { DB?: Db },
  now = new Date(),
  fetchFn: typeof fetch = fetch,
): Promise<{ sent: number; gone: number; failed: number }> {
  const n = { sent: 0, gone: 0, failed: 0 },
    codes: Record<string, number> = {};
  if (!env.DB || !(await vapidReady(env))) return n;
  const db = env.DB;
  await ensurePushTable(db);
  const { results } = await db.prepare('SELECT * FROM push').bind().all<Sub>();
  // The plan schedules (16 Dec): workouts by person, the days with something left, and who has sent one.
  const sched = (
      await db
        .prepare('SELECT user, at, k FROM remind ORDER BY at')
        .bind()
        .all<{ user: string; at: string; k: string }>()
    ).results,
    stampRows = (await db.prepare('SELECT user, t FROM remind_stamp').bind().all<{ user: string; t: number | null }>())
      .results,
    // Who has sent a schedule, and whether within 7 days (F2): a recent one decides the evening reminder for all it
    // covers; an old one, or none yet, stops it.
    stamps = new Map(
      stampRows.map((r) => [r.user, r.t == null ? undefined : r.t >= now.getTime() - FRESH_MS] as const),
    ),
    // When each person last sent a schedule (ms), for the morning and meal reminders.
    stampAt = new Map(stampRows.map((r) => [r.user, r.t] as const)),
    works = new Map<string, string[]>(),
    studies = new Map<string, string[]>(),
    quiets = new Map<string, QuietMark[]>(),
    left = new Set<string>(),
    offs = new Set<string>(),
    weighs = new Set<string>(),
    // Habits on each day's list, by person and day: "user|day" → keys.
    listedHabits = new Map<string, Set<string>>(),
    // Meals had, by person and day: "user|day" → the meals' letters.
    mealsHad = new Map<string, Set<string>>();
  for (const r of sched)
    if (r.k === 'w') works.set(r.user, [...(works.get(r.user) ?? []), r.at]);
    else if (r.k === 'y') studies.set(r.user, [...(studies.get(r.user) ?? []), r.at]);
    else if (r.k === 'q' || r.k === 'u') quiets.set(r.user, [...(quiets.get(r.user) ?? []), [r.at, r.k]]);
    else if (r.k === 'x') left.add(`${r.user}|${r.at}`);
    else if (r.k === 'o') offs.add(`${r.user}|${r.at}`);
    else if (r.k === 'g') weighs.add(`${r.user}|${r.at}`);
    else if (r.k === 'h' && AT_HABITS.test(r.at))
      listedHabits.set(`${r.user}|${r.at.slice(0, 10)}`, new Set(r.at.slice(11).split(',')));
    else if (r.k === 'n' && AT_MEALS.test(r.at))
      mealsHad.set(`${r.user}|${r.at.slice(0, 10)}`, new Set(r.at.slice(11).split(',')));
  /** The evening reminder: only on a day the schedule says has something left, and only while it is fresh. */
  const eveningOk = (user: string, day: string): boolean => stamps.get(user) === true && left.has(`${user}|${day}`);
  const jobs: (() => Promise<void>)[] = [];
  for (const s of results) {
    // Paused on this phone: nothing at all until it is switched back on (phase 2).
    if (!isTz(s.tz) || s.paused === '1') continue;
    // Everything due for this phone in this run (phase 3.5): claimed one by one, then sent as one push, so two
    // reminders due in the same minute make one notification ("Workout at 18:00 · Dinner"). Nothing is moved.
    const items: Due[] = [];
    const at = workDue(s, works.get(s.user) ?? [], now);
    if (at)
      items.push({
        kind: 'w',
        a: at.slice(11),
        ref: at,
        // Never shown after the start, even by a phone that was offline: it may wait only until then (review).
        ttl: Math.max(60, (minsTo(at, s.tz, now) ?? Number(s.work)) * 60),
        claim: async () =>
          !!(await db
            .prepare(
              'UPDATE push SET w_sent = ? WHERE endpoint = ? AND (w_sent IS NULL OR w_sent < ?) RETURNING endpoint',
            )
            .bind(at, s.endpoint, at)
            .first()),
        // Given back only when another go may work (busy, a server error, no answer); a refusal keeps the claim.
        giveBack: async (status) => {
          if (status === 0 || status === 429 || status >= 500)
            await db
              .prepare('UPDATE push SET w_sent = ? WHERE endpoint = ? AND w_sent = ?')
              .bind(s.w_sent ?? null, s.endpoint, at)
              .run();
        },
      });
    const y = studyDue(s, studyCapped(studies.get(s.user) ?? []), now);
    if (y)
      items.push({
        kind: 'y',
        a: y.at.slice(11),
        ref: y.key,
        // Pointless once the block is 10 minutes in: it may wait only until then.
        ttl: Math.max(60, y.until * 60),
        claim: async () =>
          !!(await db
            .prepare(
              'UPDATE push SET y_sent = ? WHERE endpoint = ? AND (y_sent IS NULL OR y_sent < ?) RETURNING endpoint',
            )
            .bind(y.key, s.endpoint, y.key)
            .first()),
        giveBack: async (status) => {
          if (status === 0 || status === 429 || status >= 500)
            await db
              .prepare('UPDATE push SET y_sent = ? WHERE endpoint = ? AND y_sent = ?')
              .bind(s.y_sent ?? null, s.endpoint, y.key)
              .run();
        },
      });
    const today = localNow(now, s.tz).date;
    // Habits at their time, ticked or not (Tom, 28 Dec): one push for all due in this run, saying only "Habits". A time
    // the person chose still comes in quiet hours, as their other chosen times do.
    const hk = habitsDue(s, now, listedHabits.get(`${s.user}|${today}`) ?? new Set());
    if (hk.length) {
      // All of them claimed in one statement, however many (review, 28 Dec): only while the "sent" record is as this run
      // read it, so another run that got there first sends them and this one sends nothing.
      items.push({
        kind: 'h',
        a: null,
        ref: `${today}|h`,
        ttl: LATE_MINS * 60,
        claim: async () =>
          !!(await db
            .prepare(
              `UPDATE push SET habits_sent = json_patch(${H_SENT_OBJ}, ?) WHERE endpoint = ? AND habits_sent IS ?
               RETURNING endpoint`,
            )
            .bind(JSON.stringify(Object.fromEntries(hk.map((k) => [k, today]))), s.endpoint, s.habits_sent ?? null)
            .first()),
        // Each one back as it was (null takes it out), in one statement too.
        giveBack: async () => {
          const was = readMap(s.habits_sent);
          await db
            .prepare(`UPDATE push SET habits_sent = json_patch(${H_SENT_OBJ}, ?) WHERE endpoint = ?`)
            .bind(
              JSON.stringify(Object.fromEntries(hk.map((k) => [k, typeof was[k] === 'string' ? was[k] : null]))),
              s.endpoint,
            )
            .run();
        },
      });
    }
    // The evening check-in keeps the person's quiet hours, when the schedule has them (phase 3.4); with none (no
    // bedtime planned) it comes at its time.
    // Judged at the time it is set for, not when the run gets to it (it may run up to 30 minutes late), so the server
    // agrees with what the Reminders page says under the time (review).
    const quietUser = quiets.get(s.user),
      eveningQuiet =
        !!quietUser && !!s.evening && TIME.test(s.evening) && quietAt(today, timeMins(s.evening), quietUser);
    const recent = opened(stampAt.get(s.user), Number(s.t), now.getTime()),
      had = mealsHad.get(`${s.user}|${today}`);
    for (const k of due(s, now, offs.has(`${s.user}|${today}`)).filter((k) =>
      k === 'e' ? eveningOk(s.user, today) && !eveningQuiet : recent && !had?.has(k),
    )) {
      const date = today,
        meal = k === 'm' || k === 'e' ? null : (MEAL_SLOTS.find((m) => MEAL_KINDS[m] === k) ?? null),
        col = k === 'm' ? 'm_sent' : 'e_sent', // morning and evening only
        path = `$.${meal}`; // meals only
      items.push({
        // On a weigh-in day, the morning reminder says so, if this phone asked (phase 3.3).
        kind: k === 'm' && s.weigh === '1' && weighs.has(`${s.user}|${date}`) ? 'mg' : k,
        a: null,
        ref: date,
        ttl: LATE_MINS * 60,
        // Claim today's reminder first, so two overlapping runs can never both send it.
        claim: async () =>
          !!(meal
            ? await db
                .prepare(
                  `UPDATE push SET meals_sent = json_set(${SENT_OBJ}, ?, ?)
                 WHERE endpoint = ? AND COALESCE(CASE WHEN ${IS_OBJ} THEN json_extract(meals_sent, ?) END, '') IS NOT ?
                 RETURNING endpoint`,
                )
                .bind(path, date, s.endpoint, path, date)
                .first()
            : await db
                .prepare(
                  `UPDATE push SET ${col} = ? WHERE endpoint = ? AND (${col} IS NULL OR ${col} <> ?) RETURNING endpoint`,
                )
                .bind(date, s.endpoint, date)
                .first()),
        // Not delivered: give it back, so the next run can try again while it is still within the time allowed.
        giveBack: async () => {
          if (meal) {
            const before = readMap(s.meals_sent)[meal];
            await db
              .prepare(
                typeof before === 'string'
                  ? `UPDATE push SET meals_sent = json_set(${SENT_OBJ}, ?, ?) WHERE endpoint = ?`
                  : `UPDATE push SET meals_sent = json_remove(${SENT_OBJ}, ?) WHERE endpoint = ?`,
              )
              .bind(...(typeof before === 'string' ? [path, before, s.endpoint] : [path, s.endpoint]))
              .run();
          } else
            await db
              .prepare(`UPDATE push SET ${col} = ? WHERE endpoint = ?`)
              .bind(k === 'm' ? s.m_sent : s.e_sent, s.endpoint)
              .run();
        },
      });
    }
    if (items.length)
      jobs.push(async () => {
        // A claim that fails (a database error) counts as not claimed; the others still go (review).
        const mine: Due[] = [];
        for (const it of items) if (await it.claim().catch(() => false)) mine.push(it);
        const [one] = mine;
        if (!one) return;
        // One reminder: as it always was. Two or more: one push listing them, kept only as long as the shortest may.
        const status =
          mine.length === 1
            ? await sendPush(s, one.kind, env, fetchFn, { ...(one.a ? { a: one.a } : {}), ttl: one.ttl })
            : await sendPush(s, '+', env, fetchFn, {
                x: mine.map((i) => (i.a ? { k: i.kind, a: i.a } : { k: i.kind })),
                ttl: Math.min(...mine.map((i) => i.ttl)),
              });
        if (status >= 200 && status < 300) {
          n.sent++;
          for (const i of mine) await noteSent(db, s.user, i.kind, i.ref, i.a, now);
        } else if (status === 404 || status === 410) {
          n.gone++;
          await db.prepare('DELETE FROM push WHERE endpoint = ?').bind(s.endpoint).run();
          await forgetScheduleIfNoPhones(db, s.user);
        } else {
          n.failed++;
          codes[status] = (codes[status] ?? 0) + 1;
          // Each given back on its own, so one failing doesn't keep the others claimed (review).
          await Promise.allSettled(mine.map((i) => i.giveBack(status)));
        }
      });
  }
  // A few at a time, so a slow push service can't hold everything up. Each phone's part on its own (security A-10): a
  // failure (a database error) is counted and logged by its type only, and the run goes on to the rest.
  const alone = (j: () => Promise<void>) =>
    j().catch((e: unknown) => {
      n.failed++;
      console.log(JSON.stringify({ at: 'slancio', job: 'reminder', error: e instanceof Error ? e.name : 'unknown' }));
    });
  for (let i = 0; i < jobs.length; i += 6) await Promise.all(jobs.slice(i, i + 6).map(alone));
  // Counts and push service status codes only: nothing about anyone.
  if (jobs.length) console.log(JSON.stringify({ at: 'slancio', job: 'reminders', ...n, codes }));
  return n;
}

/** Follow requests: at most one per phone in this long (the owner, 13 Dec), so they come at once. */
export const FRIEND_GAP_MS = 15 * 60_000;
/** Kudos and comments together: at most one push per phone an hour, "New on your posts" (Tom, 28 Dec). */
export const POSTS_GAP_MS = 60 * 60_000;
/** Shared shopping lists (31 Dec): at most one push per phone in 15 minutes, whichever list. */
export const LIST_GAP_MS = 15 * 60_000;
/** Something a friend did that the person `to` may hear about (stage 4): set by the social routes, sent after the
 *  answer (index.ts). Never for something people did themselves (the routes see to that). */
export interface FriendNote {
  to: string;
  kind: FriendSwitch;
}
/** Sends a Friends notification to each of `to`'s phones with that switch on: a follow request at most once per phone
 *  in 15 minutes; kudos and comments as one "New on your posts", at most once per phone an hour (claimed in the
 *  database first, so two at once can't both go). One that can't go then is dropped: the bell lists it. Forgets phones
 *  that have gone. */
export async function sendFriendPush(
  env: PushEnv & { DB?: Db },
  n: FriendNote,
  now = Date.now(),
  fetchFn: typeof fetch = fetch,
): Promise<number> {
  if (!env.DB || !(await vapidReady(env))) return 0;
  const db = env.DB;
  await ensurePushTable(db);
  const { results } = await db
    .prepare(
      "SELECT * FROM push WHERE user = ? AND instr(COALESCE(friends, ''), ?) > 0 AND COALESCE(paused, '') <> '1'",
    )
    .bind(n.to, n.kind)
    .all<Sub>();
  let sent = 0;
  // Kudos and comments share one record ('p': on your posts) and one push; a list's change has its own ('l').
  const posts = n.kind === 'k' || n.kind === 'c',
    rec = n.kind === 'l' ? 'l' : posts ? 'p' : 'r',
    path = `$.${rec}`,
    gap = n.kind === 'l' ? LIST_GAP_MS : posts ? POSTS_GAP_MS : FRIEND_GAP_MS,
    push: FriendKind = n.kind === 'l' ? 'fl' : posts ? 'fp' : 'fr';
  // Their nights from the schedule (phase 3.4); without them, 22:00 to 07:00.
  const marks = results.length
    ? (
        await db
          .prepare("SELECT at, k FROM remind WHERE user = ? AND k IN ('q', 'u') ORDER BY at")
          .bind(n.to)
          .all<{ at: string; k: 'q' | 'u' }>()
      ).results.map((r) => [r.at, r.k] as const)
    : [];
  for (const s of results) {
    if (quietNow(s.tz, new Date(now), marks)) continue;
    const claimed = await db
      .prepare(
        `UPDATE push SET friends_sent = json_set(${FRIENDS_SENT}, ?, ?)
         WHERE endpoint = ? AND user = ? AND instr(COALESCE(friends, ''), ?) > 0
           AND COALESCE(CASE WHEN ${FRIENDS_IS_OBJ} THEN json_extract(friends_sent, ?) END, 0) <= ?
         RETURNING endpoint`,
      )
      .bind(path, now, s.endpoint, n.to, n.kind, path, now - gap)
      .first();
    if (!claimed) continue;
    const status = await sendPush(s, push, env, fetchFn, { ttl: FRIENDS_TTL });
    if (status >= 200 && status < 300) sent++;
    // Busy, a server error or no answer: the claim goes back (only if still this one), so the next can go. A refusal
    // keeps it.
    else if (status === 0 || status === 429 || status >= 500) {
      const before = readMap(s.friends_sent)[rec];
      await db
        .prepare(
          typeof before === 'number'
            ? `UPDATE push SET friends_sent = json_set(${FRIENDS_SENT}, ?, ?) WHERE endpoint = ? AND json_extract(friends_sent, ?) = ?`
            : `UPDATE push SET friends_sent = json_remove(${FRIENDS_SENT}, ?) WHERE endpoint = ? AND json_extract(friends_sent, ?) = ?`,
        )
        .bind(...(typeof before === 'number' ? [path, before] : [path]), s.endpoint, path, now)
        .run();
    } else if (status === 404 || status === 410) {
      await db.prepare('DELETE FROM push WHERE endpoint = ?').bind(s.endpoint).run();
      await forgetScheduleIfNoPhones(db, s.user);
    }
  }
  return sent;
}
/** friends_sent as a JSON object (anything else, or nothing, starts again from {}). */
const FRIENDS_IS_OBJ = "json_valid(friends_sent) AND json_type(friends_sent) = 'object'";
const FRIENDS_SENT = `CASE WHEN ${FRIENDS_IS_OBJ} THEN friends_sent ELSE '{}' END`;

/** Days gone from the plan schedules (kept two days, for phones a day behind or ahead). Runs with the 15-minute jobs. */
export async function purgeRemind(db: Db, now = new Date()): Promise<void> {
  await ensurePushTable(db);
  const cut = new Date(now.getTime() - 2 * 86_400_000).toISOString().slice(0, 10);
  await db.prepare('DELETE FROM remind WHERE at < ?').bind(cut).run();
  await db
    .prepare('DELETE FROM sent WHERE at < ?')
    .bind(now.getTime() - SENT_KEEP_MS)
    .run();
}
