// "Your health" answers (backlog C1–C4, owner, 20 Dec: every Recommended answer to the plan's 13 questions). Asked once,
// optional, on the first run straight after About you, and changed in Settings › Your data › Health answers.
//
// Only the data and its cleaning live here: what the answers change is worked out in app/lib/health.ts, which nothing
// that judges days imports (test/data/health-boundary.test.ts). The answers are NOT dated: there is no history of them.
// Their effects on what a day counts (the calorie target, the switches for calories, weigh-ins and measurements, the
// cardio plan) go through the existing dated setters, from the day they are saved, so the days gone by never change.
//
// Private to the person: never in a profile file, a share card, the feed, a CSV, a calendar file or a notification.
// A full backup keeps them (it is everything, for the person themselves).
//
// Blank is "not said": a question left blank is not stored, and changes nothing (Q2, Q6). `{ v: 1 }` alone is a
// skipped or cleared screen: "Not given", and the first run never asks again.
import { iso, pd } from './dates.ts';

export type Baby = 'pregnant' | 'had' | 'no';
/** How long ago the baby was born: under 6 weeks, 6 to 12 weeks, over 12 weeks. */
export type Ago = 'u6' | 'w6' | 'o12';
export type Eating = 'now' | 'past' | 'no';
export interface Health {
  v: 1;
  /** Chest pain, dizziness or fainting when active, or breathless at rest or with very little effort. */
  chest?: boolean;
  /** Told to exercise only with medical supervision. */
  told?: boolean;
  /** Told of a heart condition, high blood pressure, diabetes or kidney disease. */
  cond?: boolean;
  /** Medicine that affects heart rate, blood pressure or blood sugar. */
  meds?: boolean;
  /** "Anything else your training should allow for?": hypermobility. */
  hyper?: true;
  /** "Anything else…": ME/CFS, or long COVID that gets worse after effort. */
  mecfs?: true;
  /** "Anything else…": asthma (health review Q9, 21 Dec): hard sessions start with a longer warm-up. */
  asthma?: true;
  /** Female only: pregnant, had a baby in the last 12 months, or neither. */
  baby?: Baby;
  /** Pregnant: told to limit exercise. */
  limit?: boolean;
  /** Pregnant: the due month, "YYYY-MM" (Q13: 200 kcal more a day from the start of the last three months). */
  due?: string;
  /** Had a baby: how long ago, and the day that was said, so the weeks move on by themselves. */
  ago?: Ago;
  agoOn?: string;
  /** Had a baby: breastfeeding. */
  feed?: boolean;
  /** Breastfeeding: weight loss offered again (only after six weeks). */
  lossOk?: true;
  /** "Is there anything about eating you'd like Slancio to allow for?" */
  eat?: Eating;
  /** Eating, in the past: "Go up" cards switched back on. */
  goUp?: true;
  /** The calories a day these answers have added to the calorie target (breastfeeding 330, the last three months of
   *  pregnancy 200), so a change adds or takes back only the difference, once. */
  added?: number;
  /** When the answers were last saved (ms), so two phones' real answers merge to the newer. Not a history. */
  at?: number;
}

/** Training question 3 or 4 Yes (health review Q5, 21 Dec): gym sets are kept to 8 reps or more, with no long
 *  whole-body holds and a 10-minute cool-down. Read where a split is built (exerciseplan.ts), so it needs no gate. */
export function lift8Of(raw: unknown): boolean {
  const h = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return h.cond === true || h.meds === true;
}

/** The earlier of two dates or months written the same way. */
const earliest = (a: string, b: string): string => (b < a ? b : a);
const yn = (v: unknown): boolean | undefined => (typeof v === 'boolean' ? v : undefined);
const oneOf = <T extends string>(v: unknown, all: readonly T[]): T | undefined =>
  typeof v === 'string' && (all as readonly string[]).includes(v) ? (v as T) : undefined;
const dateOk = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && iso(pd(v)) === v;
const monthOk = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v) && v >= '2000-01' && v <= '2100-12';

/** The answers, each to a known value or left out; a follow-up only with the answer it follows. Null when not there at
 *  all (never asked: a plan from before, or a first run not yet at the screen). Never clamps: a wrong value is "not
 *  said", which changes nothing. */
export function cleanHealth(v: unknown, now = new Date()): Health | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>,
    h: Health = { v: 1 };
  for (const k of ['chest', 'told', 'cond', 'meds'] as const) {
    const b = yn(o[k]);
    if (b !== undefined) h[k] = b;
  }
  if (o.hyper === true) h.hyper = true;
  if (o.mecfs === true) h.mecfs = true;
  if (o.asthma === true) h.asthma = true;
  const baby = oneOf(o.baby, ['pregnant', 'had', 'no'] as const);
  if (baby) h.baby = baby;
  // Today, and ten months on, by the phone's clock: a day said is never in the future, a due month never further.
  const day = iso(now),
    m10 = new Date(now.getFullYear(), now.getMonth() + 10, 1),
    maxDue = `${m10.getFullYear()}-${String(m10.getMonth() + 1).padStart(2, '0')}`;
  if (baby === 'pregnant') {
    const l = yn(o.limit);
    if (l !== undefined) h.limit = l;
    if (monthOk(o.due)) h.due = earliest(o.due, maxDue);
  }
  if (baby === 'had') {
    const ago = oneOf(o.ago, ['u6', 'w6', 'o12'] as const);
    if (ago && dateOk(o.agoOn)) {
      h.ago = ago;
      h.agoOn = earliest(o.agoOn, day);
    }
    const f = yn(o.feed);
    if (f !== undefined) h.feed = f;
    if (f === true && o.lossOk === true) h.lossOk = true;
  }
  const eat = oneOf(o.eat, ['now', 'past', 'no'] as const);
  if (eat) h.eat = eat;
  if (eat === 'past' && o.goUp === true) h.goUp = true;
  if (typeof o.added === 'number' && Number.isInteger(o.added) && o.added > 0 && o.added <= 1000) h.added = o.added;
  if (typeof o.at === 'number' && Number.isInteger(o.at) && o.at > 0) h.at = o.at;
  return h;
}
/** Whether anything was answered ("Given" in Settings), as opposed to a skipped or cleared screen ("Not given"). */
export const healthGiven = (h: Health | null | undefined): boolean =>
  !!h && Object.keys(h).some((k) => k !== 'v' && k !== 'added' && k !== 'at');
