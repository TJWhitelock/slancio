// The habits set-up (owner, 28 Dec: the corrected habits set-up, the agreed habits rules): the ready-made starts,
// researched ones only, in one list (Tom's review, 28 Dec), what each start's sheet asks, and the words a habit's row
// shows. The five on "Which habits?" are daily: their sheets ask only their amount (Water nothing: a tick, unless the
// person switches on "Count what you drink", 30 Dec). Nothing arrives with a number. Pure reads.
import { num } from '../../shared/model/dates.ts';
import type { Cfg, Habit, HabitStart, HabitType, HabitWhen } from '../../shared/model/types.ts';
import type { HabitForm } from './changes/plan.ts';
import { MAX_WATER_COUNT, WATER_ML } from '../../shared/model/validate.ts';
import { cfg } from './docs.ts';
import { durWords } from './durwords.ts';
import { isOpen, whenText } from './habits.ts';

/** What a start's sheet asks: a goal a day left empty (Steps), size chips with none selected (Read, Meditate,
 *  Stretch), or nothing: Water is a yes-or-no tick with the recommended amount as a guide (Tom, 28 Dec) unless counted
 *  (30 Dec), Yoga a tick with how often. */
export type StartKind = 'goal' | 'size' | 'water' | 'tick';
export interface StartInfo {
  l: string;
  kind: StartKind;
  /** The one line under its name on "Which habits?": what it asks for. */
  note: string;
  /** Every day, so its sheet asks no "How often" (Tom's review, 28 Dec: "these are daily things anyway"). */
  daily: boolean;
  /** Size chips, in minutes. */
  sizes?: readonly number[];
  /** The one line under the goal (Steps). */
  help?: string;
  /** Its menu: Yoga's or Stretch's routines, Meditate's techniques (yoga batches A and B). */
  routine?: Habit['routine'];
}
/** "2, 5 or 10 minutes". */
const sizesNote = (m: readonly number[]): string => `${m.slice(0, -1).join(', ')} or ${m.at(-1)} minutes`;
/** Water's guide (Tom, 28 Dec; final review S3): the NHS's 6 to 8 glasses of fluid, said as "recommended", never
 *  "have to", on its sheet and under its name on Today. */
export const WATER_LINE = '6 to 8 glasses of fluid a day (recommended)';
/** Under it on the sheet only (the approved mockup's optional line). */
export const WATER_MORE = 'Tea and coffee count too.';
/** Water counted (owner, 30 Dec; the approved mockup): the switch, off by default, and what the person drinks from.
 *  Generic names, no brands. `many` names several, for the guide in that container. */
export const COUNT_DRINKS = 'Count what you drink';
export const DRINK_FROM = [
  { ml: 250, l: 'Glass 250 ml', many: 'glasses' },
  { ml: 500, l: 'Bottle 500 ml', many: 'bottles' },
  { ml: 1200, l: 'Large bottle 1.2 L', many: 'large bottles' },
] as const;
/** What a counted Water is drunk from: "Bottle 500 ml", or a size of the person's own, "330 ml". */
export const drinkFrom = (ml: number): string =>
  DRINK_FROM.find((c) => c.ml === ml)?.l ?? `${ml.toLocaleString('en-GB')} ml`;
/** A glass, as the guide counts them: the Glass on offer. */
const GLASS = 250;
/** The guide (the NHS's 6 to 8 glasses), and in their container where that is a whole number at both ends, never more
 *  than 8 glasses' worth (the habits research): "…, about 3 to 4 bottles". A glass is the guide itself. */
export function waterGuide(ml: number | null): string {
  const c = DRINK_FROM.find((x) => x.ml === ml && x.ml !== GLASS),
    lo = (6 * GLASS) / (c?.ml ?? 1),
    hi = (8 * GLASS) / (c?.ml ?? 1);
  return c && Number.isInteger(lo) && Number.isInteger(hi)
    ? `${WATER_LINE}, about ${lo} to ${hi} ${c.many}`
    : WATER_LINE;
}
export const START: Record<HabitStart, StartInfo> = {
  steps: {
    l: 'Steps',
    kind: 'goal',
    note: 'A goal a day',
    daily: true,
    help: 'Your usual day plus 500 to 1,000 is a good start.',
  },
  water: { l: 'Water', kind: 'water', note: '6 to 8 glasses of fluid a day', daily: true },
  stretch: {
    l: 'Stretch',
    kind: 'size',
    note: sizesNote([2, 5, 10]),
    daily: true,
    sizes: [2, 5, 10],
    routine: 'stretch',
  },
  meditate: {
    l: 'Meditate',
    kind: 'size',
    note: sizesNote([2, 5, 10]),
    daily: true,
    sizes: [2, 5, 10],
    routine: 'meditate',
  },
  read: { l: 'Read', kind: 'size', note: sizesNote([5, 10, 20]), daily: true, sizes: [5, 10, 20] },
  yoga: { l: 'Yoga', kind: 'tick', note: 'Routines to follow', daily: false, routine: 'yoga' },
};
/** The ready-made starts, as "Which habits?" lists them (Tom's review, 28 Dec: researched ones only, one list). */
export const STARTS: readonly HabitStart[] = ['steps', 'water', 'stretch', 'meditate', 'read'];
/** Settings adds Yoga at the end, so its routines can still be reached; set-up does not. */
export const startsFor = (settings: boolean): readonly HabitStart[] => (settings ? [...STARTS, 'yoga'] : STARTS);
/** A daily start's habit: its sheet asks no "How often", and it is every day. */
export const isDaily = (h: Pick<Habit, 'start'>): boolean => !!h.start && START[h.start].daily;
/** The Steps info sheet, opened only from its i button (owner allowed it, 28 Dec). Never shown because a goal is low. */
export const STEPS_INFO =
  'There’s no official UK step target. In large studies most of the benefit came by about 7,000 a day, with smaller gains above that. 10,000 appears to have begun as a pedometer’s name.';
/** The set-up hint on "Which habits?" (the two-months line went, Tom's review, 28 Dec). */
export const PICK_HINT = 'Pick any, or add your own. One to three is a good start.';
/** Under Every day (the agreed rules' slack line). */
export const EVERY_DAY_LINE = 'Every day is the aim. A day or two off in a week is part of the plan.';

/* ---------- the sheet's answers, as the habit to save ---------- */
export type WhenKind = 'day' | 'days' | 'times';
/** What the habit sheet holds. */
export interface SheetAnswers {
  start: HabitStart | '';
  label: string;
  /** How one of your own is logged; null until chosen (nothing assumed). */
  t: HabitType | null;
  goal: string;
  size: number | null;
  kind: WhenKind | null;
  days: number[];
  times: number | null;
  /** Water's "Count what you drink" (left out for any other start). */
  water?: WaterAnswers;
}
/** Water's answers: counting on or off, what it's drunk from (a size in ml, or the person's own), their own size and
 *  how many a day, as typed. Nothing chosen to start. */
export interface WaterAnswers {
  on: boolean;
  from: number | 'own' | null;
  own: string;
  count: string;
}
/** A Water habit's answers as saved: a tick has nothing chosen. */
export function waterOf(h: Habit | undefined): WaterAnswers {
  if (h?.t !== 'count' || !h.ml) return { on: false, from: null, own: '', count: '' };
  const named = DRINK_FROM.some((c) => c.ml === h.ml);
  return { on: true, from: named ? h.ml : 'own', own: named ? '' : String(h.ml), count: String(h.goal ?? '') };
}
/** A whole number typed, or null. */
const wholeOf = (v: string): number | null => (/^\d+$/.test(v.trim()) ? Number(v.trim()) : null);
/** Water counted: the habit to save, or what is missing or out of range. */
function waterForm(w: WaterAnswers): HabitForm | string {
  const need = [
    w.from == null ? 'what you drink from' : w.from === 'own' && !w.own.trim() ? 'your own size' : '',
    w.count.trim() ? '' : 'how many a day',
  ].filter(Boolean);
  if (need.length) return `Choose ${need.join(' and ')}.`;
  const ml = w.from === 'own' ? wholeOf(w.own) : w.from;
  if (ml == null || ml < WATER_ML.lo || ml > WATER_ML.hi)
    return `Enter your own size in ml, from ${WATER_ML.lo} to ${WATER_ML.hi.toLocaleString('en-GB')}.`;
  const goal = wholeOf(w.count);
  if (goal == null || goal < 1 || goal > MAX_WATER_COUNT) return `Enter how many a day, from 1 to ${MAX_WATER_COUNT}.`;
  return { label: START.water.l, t: 'count', goal, ml, start: 'water' };
}
/** The habit to save from the sheet (`h`: the habit changed), or what is missing. A daily start is every day; for any
 *  other, no "How often" is kept as not chosen. */
export function formOf(a: SheetAnswers, h: Habit | undefined): HabitForm | string {
  const info = a.start ? START[a.start] : null,
    daily = !!info?.daily;
  if (a.start === 'water' && a.water?.on) return waterForm(a.water);
  if (!daily && a.kind === 'times' && !a.times) return 'Choose how many times a week';
  if (a.start === '' && !a.t) return 'Choose how you log it';
  const when: HabitWhen | undefined = daily
    ? undefined
    : a.kind === null
      ? { open: true }
      : a.kind === 'days'
        ? { days: a.days }
        : a.kind === 'times' && a.times
          ? { times: a.times }
          : undefined;
  const own = a.start === '',
    kind = info?.kind,
    tt: HabitType = own ? (a.t ?? 'tick') : kind === 'goal' && a.goal.trim() !== '' ? 'count' : 'tick',
    routine = h?.routine ?? info?.routine;
  return {
    label: own ? a.label : (info?.l ?? a.label),
    t: tt,
    goal: tt === 'tick' ? null : num(a.goal),
    when,
    ...(tt === 'tick' && (own || kind === 'size') && a.size ? { size: a.size } : {}),
    ...(a.start ? { start: a.start } : {}),
    // A routine habit stays one while it's a tick (a changed one keeps what it was).
    ...(tt === 'tick' && routine ? { routine } : {}),
  };
}

/* ---------- a habit's row (set-up's Your habits and Settings › Habits) ---------- */
/** Nothing set on the sheet yet: Steps with no goal, a size start with no size; any other habit with no goal, size or
 *  how often. Water has nothing to set. */
export function notSetUp(h: Habit): boolean {
  const kind = h.start ? START[h.start].kind : null;
  if (kind === 'water') return false;
  if (kind === 'goal') return !h.t;
  if (kind === 'size') return !h.size;
  return !h.t && !h.size && isOpen(h);
}
/** The row's line: "Tap to set up" until set, then "4,500 a day", "10 min" or "A tick each day" for a daily start
 *  (every day, so not said), "2 a day · Bottle 500 ml" for a counted Water, or "Tick · 3 times a week". Goals left out
 *  while numbers are hidden. */
export function rowText(h: Habit, hideNumbers = false): string {
  if (notSetUp(h)) return 'Tap to set up';
  if (h.ml && h.t === 'count') return hideNumbers ? '' : `${h.goal ?? 1} a day · ${drinkFrom(h.ml)}`;
  const amount =
    h.t === 'count'
      ? hideNumbers
        ? ''
        : `${(h.goal ?? 1).toLocaleString('en-GB')} a day`
      : h.t === 'mins'
        ? hideNumbers
          ? ''
          : `${h.goal ?? 1} minutes a day`
        : h.size
          ? durWords(h.size)
          : h.start === 'water'
            ? 'A tick each day'
            : 'Tick';
  return [amount, isDaily(h) ? '' : whenText(h)].filter(Boolean).join(' · ');
}
/** The plan's Steps habit, if it has one: a Steps start opens it rather than make a second (re-review, 28 Dec). */
export const stepsKey = (c: Cfg = cfg()): string | undefined => c.habits.find((h) => h.start === 'steps')?.k;
