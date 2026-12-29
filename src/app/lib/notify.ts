// Reminder notifications on this phone: one in the morning, one in the evening, and one for each meal chosen, sent by
// the server at the times chosen. Each phone is set up on its own, and the notification says nothing from the plan
// (a meal's says only which meal it is).
import { lsDel, lsGet, lsPut, readJson, REMIND, REMIND_SENT } from './storage.ts';
import { account, booted } from './sync.ts';
import { subscribe } from './events.ts';
import { type Entry, planSchedule } from './remind.ts';
import { cfg } from './docs.ts';
import { eatsOf, slotName, slotsFor } from '../../shared/model/defaults.ts';
import { endOfDayOnly } from './areas.ts';
import { MAX_HABITS } from '../../shared/limits.ts';
import { logsFood } from './foodlog.ts';

/** The meals a reminder can be for, in the order of the day (eating times, 22 Dec: the morning and evening snacks). */
export type MealSlot = 'breakfast' | 'amsnack' | 'lunch' | 'snack' | 'dinner' | 'evesnack';
export type Reminders = {
  morning: string | null;
  evening: string | null;
  meals: Partial<Record<MealSlot, string>>;
  /** Friends notifications on this phone (stage 4): letters from "rkc" (requests, kudos, comments); "": off. */
  friends: string;
  /** Before a workout (16 Dec): minutes of warning, 15, 30 or 60; null: off. */
  work: Lead | null;
  /** "Reminders on this phone" switched off (17 Dec; "Pause all" before): nothing is sent here, Friends included, until
   *  it is switched on. The switches keep their settings meanwhile. */
  paused: boolean;
  /** Phase 3.3: the morning reminder says so on a weigh-in day. */
  weigh: boolean;
  /** Phase 3.2: before study blocks: 0 at the start, 10 also 10 minutes before; null off. */
  study: StudyLead | null;
  /** Habits (owner, 18 Dec): habit key → "HH:MM", a reminder at that time, ticked or not (Tom, 28 Dec). */
  habits: Record<string, string>;
};
export type Lead = 15 | 30 | 60;
export const LEADS: readonly Lead[] = [15, 30, 60];
export const leadOf = (v: unknown): Lead | null => (LEADS.includes(v as Lead) ? (v as Lead) : null);
export type StudyLead = 0 | 10;
export const studyOf = (v: unknown): StudyLead | null => (v === 0 || v === 10 ? v : null);
/** A Friends switch: follow requests, kudos, comments. */
export type FriendSwitch = 'r' | 'k' | 'c';
/** The switches as sent: only r, k and c, once each, in that order. */
export function friendsOf(v: unknown): string {
  return typeof v === 'string' ? (['r', 'k', 'c'] as const).filter((k) => v.includes(k)).join('') : '';
}
/** The meals, in the order of the day. A reminder has no time until one is picked (Tom, 28 Dec: nothing pre-filled). */
const MEAL_SLOTS: readonly MealSlot[] = ['breakfast', 'amsnack', 'lunch', 'snack', 'dinner', 'evesnack'];
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
/** Meal times as stored or sent back: only the six meals, each "HH:MM". */
export function mealTimes(v: unknown): Partial<Record<MealSlot, string>> {
  const out: Partial<Record<MealSlot, string>> = {};
  if (!v || typeof v !== 'object') return out;
  for (const m of MEAL_SLOTS) {
    const at = (v as Record<string, unknown>)[m];
    if (typeof at === 'string' && TIME.test(at)) out[m] = at;
  }
  return out;
}
/** The meals eaten now (eating times, 22 Dec), whose reminders are sent: none unless food is logged, so none with Just
 *  show my targets (batch E) or with Nutrition off (final review S4). Their times are kept on this phone, as for a snack
 *  no longer eaten (Q20), and are sent again once food is logged. */
export const mealsEaten = (): readonly MealSlot[] =>
  logsFood(cfg().settings.track) ? slotsFor(eatsOf(cfg().settings.eats)) : [];
/** Notification settings' meal rows: the meals eaten now, named as the day names them. A reminder for a snack no
 *  longer eaten is kept but not sent, and not shown (Q20). */
export function mealRows(): { k: MealSlot; t: string }[] {
  const eaten = mealsEaten();
  return eaten.map((k) => ({ k, t: slotName(k, eaten) }));
}
/** What is sent of the meal reminders: only the meals eaten now. A reminder for a snack no longer eaten is kept on this
 *  phone but not sent (Q20), and is sent again once that snack is eaten again. */
export function mealsToSend(
  meals: Partial<Record<MealSlot, string>>,
  eaten: readonly MealSlot[] = mealsEaten(),
): Partial<Record<MealSlot, string>> {
  return Object.fromEntries(Object.entries(meals).filter(([k]) => eaten.includes(k as MealSlot)));
}
/** Habit reminder times as stored or sent back: up to the habits' ceiling, each a habit key and "HH:MM". */
export function habitTimes(v: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
  for (const [k, at] of Object.entries(v as Record<string, unknown>).slice(0, MAX_HABITS))
    if (/^[A-Za-z0-9_-]{1,40}$/.test(k) && typeof at === 'string' && TIME.test(at)) out[k] = at;
  return out;
}
/** Whether any reminder is switched on (paused or not). */
export const anyOn = (r: Reminders): boolean =>
  !!(
    r.morning ||
    r.evening ||
    Object.keys(r.meals).length ||
    r.friends ||
    r.work ||
    r.study !== null ||
    Object.keys(r.habits).length
  );
/** Whether anything is sent (paused or not): as anyOn, but a reminder for a snack no longer eaten, kept and not sent
 *  (Q20), doesn't count. */
export const sendsAny = (r: Reminders): boolean => anyOn({ ...r, meals: mealsToSend(r.meals) });
/** What is sent now (owner, 26 Dec): with Just the days only "Anything left to tick" and Feed notifications (the
 *  schedule closes the rest, remind.ts); the phone keeps every choice for Days and times. */
export const sentNow = (r: Reminders): Reminders =>
  endOfDayOnly() ? { ...r, morning: null, weigh: false, meals: {}, work: null, study: null, habits: {} } : r;
/** The most reminders one day of the schedule brings this phone (the habits research: say so above 5 a day, "Up to 7 on
 *  a busy day."). Each is counted once per minute, as reminders due together come as one notification; Friends
 *  notifications aren't reminders and aren't counted. `sched` is the schedule as sent (remind.ts). */
export function busiestDay(r: Reminders, sched: readonly Entry[] = planSchedule()): number {
  const want = sentNow(r),
    meals = Object.values(mealsToSend(want.meals)),
    days = new Map<string, Set<string>>(),
    at = (d: string): Set<string> => {
      let x = days.get(d);
      if (!x) days.set(d, (x = new Set()));
      return x;
    },
    less = (t: string, mins: number): string => {
      const m = (Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) - mins + 1440) % 1440;
      return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    };
  const off = new Set(sched.filter(([, k]) => k === 'o').map(([d]) => d));
  for (const [a, k] of sched) {
    const d = a.slice(0, 10);
    if (k === 'x' && want.evening) at(d).add(want.evening);
    if (k === 'w' && want.work) at(d).add(less(a.slice(11), want.work));
    if (k === 'y' && want.study !== null) {
      at(d).add(a.slice(11));
      if (want.study === 10) at(d).add(less(a.slice(11), 10));
    }
    if (k === 'h') for (const key of a.slice(11).split(',')) if (want.habits[key]) at(d).add(want.habits[key]);
  }
  // Every day the schedule covers that isn't a day off has the morning and meal reminders.
  for (const d of new Set(sched.filter(([, k]) => k !== 'u').map(([a]) => a.slice(0, 10))))
    if (!off.has(d)) for (const t of [want.morning, ...meals]) if (t) at(d).add(t);
  return Math.max(0, ...[...days.values()].map((x) => x.size));
}
export const NONE: Reminders = {
  morning: null,
  evening: null,
  meals: {},
  friends: '',
  work: null,
  paused: false,
  weigh: false,
  study: null,
  habits: {},
};
export type ReminderState =
  | { k: 'loading' }
  | { k: 'unsupported' } // this browser can't show web notifications
  | { k: 'nosw' } // the service worker couldn't be installed or didn't start on this phone
  | { k: 'install' } // iPhone or iPad: only works from the Home Screen
  | { k: 'off-site' } // this Slancio has no reminder keys
  | { k: 'blocked' } // notifications are switched off for this site
  | { k: 'error' } // couldn't find out where reminders stand
  | ({ k: 'ready' } & Reminders);
/** What saving can come back with, besides a new state: the prompt was dismissed, or the save didn't reach the server. */
export type SaveResult = ReminderState | { k: 'dismissed' } | { k: 'not-saved' };

/** What this phone last saved, so it can be sent again if the browser renews its subscription or the phone moves time
 *  zone. Cleared on sign-out with everything else. */
const SAVED = REMIND;

const iOS = (): boolean =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const fromHome = (): boolean =>
  matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const tz = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** What this browser can do, before asking the server anything. */
export function support(): 'ok' | 'unsupported' | 'install' {
  const can = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (can) return 'ok';
  return iOS() && !fromHome() ? 'install' : 'unsupported';
}

/** `keepalive`: carried on if the page is left (signing out). */
async function call(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown,
  keepalive = false,
): Promise<Response> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (method !== 'GET') {
    headers['X-Slancio-Account'] = account;
    headers['Content-Type'] = 'application/json';
  }
  return fetch(path, {
    method,
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'manual',
    headers,
    ...(keepalive ? { keepalive } : {}),
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

const fromB64u = (s: string): Uint8Array<ArrayBuffer> => {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
};
/** True if the subscription was made with this site key (it changes if the keys are ever replaced). */
function sameKey(sub: PushSubscription, key: string): boolean {
  const had = sub.options?.applicationServerKey;
  if (!had) return true; // the browser doesn't say, so assume it is
  const a = new Uint8Array(had),
    b = fromB64u(key);
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

/** Forgets a subscription on the server and in the browser. If the server can't be reached, the push service will
 *  answer the next reminder with "gone", and the server then removes it itself. */
async function drop(sub: PushSubscription): Promise<void> {
  await call('DELETE', '/api/push', { endpoint: sub.endpoint }).catch(() => undefined);
  await sub.unsubscribe();
}

/** Sign-out or Delete all my data has begun (review, 28 Dec): from then on nothing on this page subscribes this phone or
 *  registers it with the site again, whatever was already under way when it began. Never cleared: the page leaves for
 *  the sign-out page, or reloads. Without it, the refresh 5 seconds after opening (or one from Settings) could land
 *  while either waited, after the browser had unsubscribed, and subscribe and register the phone again. */
let leaving = false;
/** Sets `leaving` and cancels the refresh waiting to start: first, before anything waits. */
function stopForGood(): void {
  leaving = true;
  clearTimeout(refreshT);
}
/** The refresh waiting to run after the app opened (refreshLater). */
let refreshT: ReturnType<typeof setTimeout> | undefined;
/** Subscribes this phone, unless sign-out has begun, before or while the browser subscribes it. */
async function subscribeHere(r: ServiceWorkerRegistration, k: string): Promise<PushSubscription> {
  if (leaving) throw new Error('signing out');
  const sub = await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromB64u(k) });
  if (leaving) {
    await sub.unsubscribe().catch(() => false);
    throw new Error('signing out');
  }
  return sub;
}

/** Found once, so a tap can go straight to the permission prompt without waiting on the network first. */
let key: string | null | undefined, reg: ServiceWorkerRegistration | null | undefined;
/** The phone's push registration. Gives up after a few seconds if the offline helper isn't running. */
async function registration(): Promise<ServiceWorkerRegistration | null> {
  reg ??= await Promise.race([
    navigator.serviceWorker.ready,
    new Promise<null>((ok) => setTimeout(() => ok(null), 5000)),
  ]);
  return reg;
}
async function siteKey(): Promise<string | null | 'error'> {
  if (key !== undefined) return key;
  try {
    const r = await call('GET', '/api/push/key');
    if (r.status === 404) return (key = null);
    if (!r.ok) return 'error';
    const v = (await r.json()) as { key?: unknown };
    return typeof v.key === 'string' ? (key = v.key) : 'error';
  } catch {
    return 'error';
  }
}

/** Where reminders stand on this phone. */
export async function loadReminders(): Promise<ReminderState> {
  const s = support();
  if (s !== 'ok') return { k: s };
  const k = await siteKey();
  if (k === null) return { k: 'off-site' };
  if (k === 'error') return { k: 'error' };
  if (Notification.permission === 'denied') return { k: 'blocked' };
  const r = await registration();
  if (!r) return { k: 'nosw' };
  const sub = await r.pushManager.getSubscription();
  if (!sub || !sameKey(sub, k)) return { k: 'ready', ...offHere() };
  try {
    const res = await call('POST', '/api/push/get', { endpoint: sub.endpoint });
    if (!res.ok) return { k: 'error' };
    const v = (await res.json()) as Partial<Reminders> & { sub?: null };
    // No row on the server: only a snack no longer eaten is on (send, below), so the main switch is as this phone kept it.
    const was = readJson(SAVED),
      kept = v.sub === null && was.account === account && was.endpoint === sub.endpoint;
    return {
      k: 'ready',
      morning: v.morning ?? null,
      evening: v.evening ?? null,
      meals: withKept(mealTimes(v.meals), sub.endpoint),
      friends: friendsOf(v.friends),
      work: leadOf(v.work),
      paused: kept ? was.paused === true : v.paused === true,
      weigh: v.weigh === true,
      study: studyOf(v.study),
      habits: habitTimes(v.habits),
    };
  } catch {
    return { k: 'error' };
  }
}

/** Nothing on. */
const offHere = (): Reminders => ({ ...NONE });
/** The server's meal times with this phone's kept ones for meals not eaten now (sent again once they are). */
function withKept(meals: Partial<Record<MealSlot, string>>, endpoint: string): Partial<Record<MealSlot, string>> {
  const was = readJson(SAVED);
  if (was.account !== account || was.endpoint !== endpoint) return meals;
  const eaten = mealsEaten(),
    kept = Object.entries(mealTimes(was.meals)).filter(([k]) => !eaten.includes(k as MealSlot) && !(k in meals));
  return { ...meals, ...Object.fromEntries(kept) };
}
/** Whether saving these choices sends the schedule at once: it decides workout, evening, study and habit reminders,
 *  the morning and meal ones' days off and meals had (audit change 3), and with a chosen Just the days it is what stops
 *  kept morning and meal reminders (re-review 5), so a phone that subscribes again never gets those while the server
 *  has no schedule. */
export const scheduleNeeded = (want: Reminders): boolean =>
  !!(
    want.morning ||
    Object.keys(want.meals).length ||
    want.work ||
    want.evening ||
    want.study !== null ||
    Object.keys(want.habits).length ||
    endOfDayOnly()
  );
/** Sends this phone's subscription and times to the server, and remembers what was sent. */
async function send(sub: PushSubscription, want: Reminders): Promise<boolean> {
  if (leaving) return false;
  const keys = sub.toJSON().keys ?? {},
    zone = tz(),
    sent = mealsToSend(want.meals),
    // Only a snack no longer eaten is on (eating times, 22 Dec): nothing to send, so the server forgets this phone
    // for now (it takes no phone with nothing on), and the kept times stay here for when that snack is eaten again.
    nothing = !anyOn({ ...want, meals: sent });
  const r = nothing
    ? await call('DELETE', '/api/push', { endpoint: sub.endpoint })
    : await call('PUT', '/api/push', {
        endpoint: sub.endpoint,
        keys: { p256dh: keys.p256dh, auth: keys.auth },
        tz: zone,
        morning: want.morning,
        evening: want.evening,
        meals: sent,
        friends: want.friends,
        work: want.work,
        paused: want.paused,
        weigh: want.weigh,
        study: want.study,
        habits: want.habits,
      });
  const kept = {
    morning: want.morning,
    evening: want.evening,
    meals: want.meals,
    friends: want.friends,
    work: want.work,
    paused: want.paused,
    weigh: want.weigh,
    study: want.study,
    habits: want.habits,
  };
  // `at`: when it was last sent, so the app sends it again once a day (WebKit can drop subscriptions: Fable's review).
  // Every meal time is kept (`meals`), with what was sent (`sent`), so a snack eaten again gets its reminder back.
  if (r.ok) lsPut(SAVED, JSON.stringify({ account, endpoint: sub.endpoint, tz: zone, at: Date.now(), ...kept, sent }));
  if (r.ok && scheduleNeeded(want)) {
    // Kept up to date from now on, in this visit too (review).
    watchSchedule();
    void sendSchedule(true);
  }
  return r.ok;
}

/** Switches reminders on, off, or changes their times. All off forgets this phone. Call it straight from a tap: the
 *  permission prompt comes first, because browsers only allow it during the tap. */
export async function saveReminders(want: Reminders): Promise<SaveResult> {
  if (leaving) return { k: 'not-saved' };
  const on = anyOn(want);
  if (on && Notification.permission !== 'granted') {
    const p = await Notification.requestPermission();
    if (p === 'denied') return { k: 'blocked' };
    if (p !== 'granted') return { k: 'dismissed' };
  }
  const k = await siteKey();
  if (k === null) return { k: 'off-site' };
  if (k === 'error') return { k: 'not-saved' };
  const r = await registration();
  if (!r) return { k: 'nosw' };
  try {
    let sub = await r.pushManager.getSubscription();
    if (!on) {
      if (sub) {
        if (!(await call('DELETE', '/api/push', { endpoint: sub.endpoint })).ok) return { k: 'not-saved' };
        await sub.unsubscribe();
      }
      lsDel(SAVED);
      return { k: 'ready', ...offHere() };
    }
    // Made with keys this site no longer uses: the push services would refuse it, so start again.
    if (sub && !sameKey(sub, k)) {
      await drop(sub);
      sub = null;
    }
    sub ??= await subscribeHere(r, k);
    return (await send(sub, want)) ? { k: 'ready', ...want } : { k: 'not-saved' };
  } catch {
    return { k: 'not-saved' };
  }
}

/** A reminder already sent (the bell, phase 2): its kind ("m", "e", "w", a meal's letter), a workout's time, when, and
 *  the words its notification had ("Workout at 18:00"). */
export type SentItem = { k: string; a: string | null; at: number; title: string };
/** "Today 17:45", "Yesterday 07:30", or "Mon 14 Dec 07:30", on this device's clock. */
export function sentWhen(at: number, now = new Date()): string {
  const d = new Date(at),
    hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`,
    day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(),
    gap = Math.round((day(now) - day(d)) / 86_400_000);
  if (gap <= 0) return `Today ${hm}`;
  if (gap === 1) return `Yesterday ${hm}`;
  return `${d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })} ${hm}`;
}
/** The words each notification arrives with (title and body), as the service worker shows them: shared/notes.ts,
 *  which the app may not import (it would become a chunk the classic service worker can't load), so they are written
 *  here too and a test holds the two together. A workout's and study's carry their own start time. */
export const ARRIVES: Readonly<Record<string, { title: string; body: string }>> = {
  m: { title: 'Good morning', body: 'Your plan for today is ready.' },
  mg: { title: 'Good morning', body: 'Weigh-in today.' },
  e: { title: 'Evening check-in', body: 'A minute to tick off today?' },
  w: { title: 'Workout at 18:00', body: '' },
  y: { title: 'Study at 19:00', body: '' },
  b: { title: 'Breakfast', body: 'Time for breakfast.' },
  ma: { title: 'Snack', body: 'Time for a snack.' },
  l: { title: 'Lunch', body: 'Time for lunch.' },
  s: { title: 'Snack', body: 'Time for a snack.' },
  d: { title: 'Dinner', body: 'Time for dinner.' },
  me: { title: 'Snack', body: 'Time for a snack.' },
  h: { title: 'Habits', body: '' },
  fr: { title: 'New follow request', body: '' },
  fp: { title: 'New on your posts', body: '' },
};
/** A row's second line in Notification settings (Tom, 28 Dec): the words that arrive, in quotes. Its title is left
 *  out where the row is already named it ("Lunch": “Time for lunch.”). */
export function arrives(k: string, row = ''): string {
  const n = ARRIVES[k];
  if (!n) return '';
  return `“${!n.body ? n.title : n.title === row ? n.body : `${n.title}. ${n.body}`}”`;
}
/** The meal reminders' kinds, by meal (as the server names them). */
export const MEAL_KIND: Readonly<Record<MealSlot, string>> = {
  breakfast: 'b',
  amsnack: 'ma',
  lunch: 'l',
  snack: 's',
  dinner: 'd',
  evesnack: 'me',
};
/** The tab a reminder belongs to (Tom, 28 Dec): a workout's Exercise, study's Study, a meal's Nutrition, the rest
 *  Today. The service worker opens the same (shared/notes.ts reminderHome; a test holds them together). */
export function sentTab(k: string): 'gym' | 'study' | 'food' | 'today' {
  if (k === 'w') return 'gym';
  if (k === 'y') return 'study';
  return ['b', 'ma', 'l', 's', 'd', 'me'].includes(k) ? 'food' : 'today';
}
/** Whether this phone sends anything now, as it last saved (the bell's empty page offers Notification settings when
 *  not). */
export const onHere = (): boolean => {
  const r = savedReminders();
  return !r.paused && sendsAny(sentNow(r));
};
/** The last list read, so the bell opens with it at once (and tests can set it). */
let sentCache: SentItem[] | null | undefined;
export const cachedSent = (): SentItem[] | null | undefined => sentCache;
export function _setSentForTest(v: SentItem[] | null | undefined): void {
  sentCache = v;
}
/** The reminders sent to this person in the last 2 days, newest first, or null if they couldn't be read. */
export async function loadSent(): Promise<SentItem[] | null> {
  const v = await readSent();
  sentCache = v;
  return v;
}
async function readSent(): Promise<SentItem[] | null> {
  if (!account) return [];
  try {
    const r = await call('GET', '/api/push/sent');
    if (!r.ok) return null;
    const v = (await r.json()) as { items?: unknown };
    return Array.isArray(v.items)
      ? v.items.filter(
          (x): x is SentItem =>
            !!x &&
            typeof x === 'object' &&
            typeof (x as SentItem).k === 'string' &&
            typeof (x as SentItem).at === 'number' &&
            typeof (x as SentItem).title === 'string' &&
            ((x as SentItem).a === null || typeof (x as SentItem).a === 'string'),
        )
      : null;
  } catch {
    return null;
  }
}

/** Notification settings, if it is open: told when the app has sent the reminders again by itself (below), so a page
 *  opened before that (straight after a reload) shows them as they now are. */
const watchers = new Set<() => void>();
export function watchReminders(f: () => void): () => void {
  watchers.add(f);
  return () => {
    watchers.delete(f);
  };
}

/** When the app opens: if this phone had reminders on, send them again when the browser has renewed its subscription
 *  or the phone is in a different time zone, so they keep coming. Quiet: it never asks for anything. */
export async function refreshReminders(): Promise<void> {
  if (leaving) return;
  // The schedule goes from every signed-in copy, reminders on here or not (F3).
  if (account) watchSchedule();
  const was = readJson(SAVED);
  if (!account || was.account !== account || support() !== 'ok' || Notification.permission !== 'granted') return;
  const want: Reminders = {
    morning: typeof was.morning === 'string' ? was.morning : null,
    evening: typeof was.evening === 'string' ? was.evening : null,
    meals: mealTimes(was.meals),
    friends: friendsOf(was.friends),
    work: leadOf(was.work),
    paused: was.paused === true,
    weigh: was.weigh === true,
    study: studyOf(was.study),
    habits: habitTimes(was.habits),
  };
  if (!anyOn(want)) return;
  try {
    const k = await siteKey(),
      r = await registration();
    if (typeof k !== 'string' || k === 'error' || !r) return;
    let sub = await r.pushManager.getSubscription();
    if (sub && !sameKey(sub, k)) {
      await drop(sub);
      sub = null;
    }
    sub ??= await subscribeHere(r, k);
    const stale = typeof was.at !== 'number' || Date.now() - was.at > DAY_MS,
      // The meals eaten changed since (eating times, 22 Dec): a snack's reminder stops, or comes back.
      meals = JSON.stringify(mealsToSend(want.meals)) !== JSON.stringify(mealTimes(was.sent ?? was.meals));
    if ((sub.endpoint !== was.endpoint || tz() !== was.tz || stale || meals) && (await send(sub, want)))
      for (const f of watchers) f();
  } catch {
    /* tried again next time the app opens */
  }
}

/** refreshReminders once the app has settled after opening (main.tsx); sign-out cancels it. */
export function refreshLater(ms: number): void {
  clearTimeout(refreshT);
  refreshT = setTimeout(() => void refreshReminders(), ms);
}

/** On signing out: stop this phone's reminders, so the next person to use it doesn't get them. The browser stops them
 *  first, so none can arrive even if the site is slow or can't be told; then the site forgets this phone (kept alive
 *  through leaving for the sign-out page). Notifications still showing are closed. */
export async function forgetThisPhone(): Promise<void> {
  // First, before anything waits: nothing subscribes or registers this phone again from here on.
  stopForGood();
  try {
    if (support() !== 'ok') return;
    const r = await registration(),
      sub = await r?.pushManager.getSubscription();
    // Closing what is showing never stops the unsubscribe.
    try {
      for (const n of (await r?.getNotifications?.()) ?? []) n.close();
    } catch {
      /* nothing showing that can be closed */
    }
    if (!sub) return;
    const endpoint = sub.endpoint;
    await sub.unsubscribe().catch(() => false);
    await call('DELETE', '/api/push', { endpoint }, true).catch(() => undefined);
  } catch {
    /* signing out carries on regardless */
  }
}

/** After Delete all my data, before the reload: stop this phone's reminders in the browser, and stop anything on this
 *  page from subscribing or registering it again (the site has already forgotten it, with the rest of the data). */
export async function unsubscribeForGood(): Promise<void> {
  stopForGood();
  await unsubscribeOnly();
}
/** When someone else turns out to be signed in on this phone: stop the previous person's reminders here. The server
 *  can't be told (that person is no longer signed in), so it forgets them when the push service says they're gone. */
export async function unsubscribeOnly(): Promise<void> {
  try {
    if (support() !== 'ok') return;
    await (await (await registration())?.pushManager.getSubscription())?.unsubscribe();
  } catch {
    /* nothing more to do */
  }
}

const DAY_MS = 86_400_000;
/** The server takes up to 200 entries. */
const MAX_ITEMS = 200;
/** The schedule last sent from this copy of the app, with when ("ms\nbody", kept on the device). */
const lastSent = (): string => lsGet(REMIND_SENT) ?? '';
/** How often an unchanged schedule is sent again: the server stops the evening reminder after a week with none (F2),
 *  and a plan can go two weeks with the same 14 days ahead, so someone still using the app must keep it fresh. */
export const RESEND_MS = DAY_MS;
/** Whether to send `body` now, given what was last sent (`stored`, "ms\nbody"; anything else counts as never). */
export function needsSend(stored: string, body: string, now: number): boolean {
  const cut = stored.indexOf('\n'),
    at = Number(stored.slice(0, cut));
  return cut < 0 || !Number.isFinite(at) || stored.slice(cut + 1) !== body || now - at >= RESEND_MS || now < at;
}
/** The schedule as sent (remind.ts), and with Just the days the server's end-of-day flag (owner, 26 Dec): only
 *  "Anything left to tick" comes, on any day, even once the 14 days run out. Left out with Days and times. */
export function scheduleBody(): { items: ReturnType<typeof planSchedule>; endOnly?: true } {
  const items = planSchedule().slice(0, MAX_ITEMS);
  return endOfDayOnly() ? { items, endOnly: true } : { items };
}
/** Sends the person's plan schedule (remind.ts) when it has changed, from every signed-in copy of the app (F3, 16 Dec:
 *  a tick on a laptop counts, so the phone's evening reminder knows). The server keeps it only while the person has a
 *  phone with reminders. `force`: send it even if the same, as when a reminder has just been switched on. Quiet: tried
 *  again at the next change. */
export async function sendSchedule(force = false, keepalive = false): Promise<void> {
  if (!account) return;
  // Never before the first check with the server: an empty copy would wipe the schedule (review).
  if (!booted) return;
  const sched = scheduleBody(),
    body = JSON.stringify([account, sched.items, sched.endOnly ?? false]);
  if (!force && !needsSend(lastSent(), body, Date.now())) return;
  try {
    const r = await call('PUT', '/api/push/schedule', { stamp: Date.now(), ...sched }, keepalive);
    if (r.ok) lsPut(REMIND_SENT, `${Date.now()}\n${body}`);
  } catch {
    /* sent at the next change */
  }
}
/** Sends the schedule again a few seconds after the plan or a day changes (a tick, a move, a skip). Once per run. A
 *  change still waiting goes at once when the app is hidden (review S4, 28 Dec): a meal ticked just before the phone is
 *  locked stops its reminder, though a suspended app's timer would never fire. Kept alive, so it goes as the app
 *  leaves. */
let watching = false,
  waiting = false,
  timer: ReturnType<typeof setTimeout> | undefined;
export function watchSchedule(): void {
  if (watching) return;
  watching = true;
  void sendSchedule();
  subscribe(() => {
    waiting = true;
    clearTimeout(timer);
    timer = setTimeout(() => {
      waiting = false;
      void sendSchedule();
    }, 4000);
  });
  // Kept fresh while the app stays open for days, and each time it comes back to the front (review).
  setInterval(() => void sendSchedule(), 3_600_000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void sendSchedule();
    else if (waiting) {
      waiting = false;
      clearTimeout(timer);
      void sendSchedule(false, true);
    }
  });
}

/** What this phone last saved (for a tap that must ask for permission at once, before any network call). */
export function savedReminders(): Reminders {
  const was = readJson(SAVED);
  if (was.account !== account) return offHere();
  return {
    morning: typeof was.morning === 'string' ? was.morning : null,
    evening: typeof was.evening === 'string' ? was.evening : null,
    meals: mealTimes(was.meals),
    friends: friendsOf(was.friends),
    work: leadOf(was.work),
    paused: was.paused === true,
    weigh: was.weigh === true,
    study: studyOf(was.study),
    habits: habitTimes(was.habits),
  };
}
