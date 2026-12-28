// The habits set-up (owner, 28 Dec: the corrected habits set-up, the agreed habits rules): the ready-made starts in
// their four groups, what each start's sheet asks, the words a habit's row shows, the habit's moment as kept in its
// Note, and the count behind the one note at a fourth new habit in 28 days. Nothing arrives with a number. Pure reads.
import { addD, num, today } from '../../shared/model/dates.ts';
import type { Cfg, Habit, HabitStart, HabitType, HabitWhen } from '../../shared/model/types.ts';
import type { HabitForm } from './changes/plan.ts';
import { cfg } from './docs.ts';
import { durWords } from './durwords.ts';
import { isOpen, whenText } from './habits.ts';

/** What a start's sheet asks: a goal a day left empty (Steps, Water), size chips with none selected (Read, Meditate,
 *  Stretch), the phone's three equal choices, a blank time (Up by…), or nothing beyond a tick. */
export type StartKind = 'goal' | 'size' | 'phone' | 'upby' | 'tick';
export interface StartInfo {
  l: string;
  kind: StartKind;
  /** Size chips, in minutes. */
  sizes?: readonly number[];
  /** The one line under the goal (the agreed rules name these two only). */
  help?: string;
  /** Its menu: Yoga's or Stretch's routines, Meditate's techniques (yoga batches A and B). */
  routine?: Habit['routine'];
}
export const START: Record<HabitStart, StartInfo> = {
  steps: { l: 'Steps', kind: 'goal', help: 'Your usual day plus 500 to 1,000 is a good start.' },
  water: { l: 'Water', kind: 'goal', help: 'Your usual day plus 1 or 2 is a good start.' },
  teeth: { l: 'Clean between teeth', kind: 'tick' },
  stretch: { l: 'Stretch', kind: 'size', sizes: [2, 5, 10], routine: 'stretch' },
  upby: { l: 'Up by…', kind: 'upby' },
  shower: { l: 'Shower', kind: 'tick' },
  meditate: { l: 'Meditate', kind: 'size', sizes: [2, 5, 10], routine: 'meditate' },
  read: { l: 'Read', kind: 'size', sizes: [5, 10, 20] },
  phone: { l: 'Phone on charge', kind: 'phone' },
  paint: { l: 'Paint or draw', kind: 'tick' },
  instrument: { l: 'Play an instrument', kind: 'tick' },
  language: { l: 'Learn a language', kind: 'tick' },
  call: { l: 'Call a friend or family', kind: 'tick' },
  volunteer: { l: 'Volunteer', kind: 'tick' },
  yoga: { l: 'Yoga', kind: 'tick', routine: 'yoga' },
};
/** The four plain groups, as "Which habits?" shows them. Yoga is added under Body in Settings only, so its routines
 *  can still be reached. */
export const GROUPS: readonly { t: string; starts: readonly HabitStart[] }[] = [
  { t: 'Body', starts: ['steps', 'water', 'teeth', 'stretch', 'upby', 'shower'] },
  { t: 'Mind', starts: ['meditate', 'read', 'phone'] },
  { t: 'Hobbies', starts: ['paint', 'instrument', 'language'] },
  { t: 'People', starts: ['call', 'volunteer'] },
];
export const groupsFor = (settings: boolean): typeof GROUPS =>
  settings ? GROUPS.map((g) => (g.t === 'Body' ? { ...g, starts: [...g.starts, 'yoga' as const] } : g)) : GROUPS;
/** Phone on charge's three equal choices. */
export const WHERE: readonly { v: NonNullable<Habit['where']>; l: string }[] = [
  { v: 'out', l: 'Outside the bedroom' },
  { v: 'across', l: 'Across the room' },
  { v: 'silent', l: 'On silent' },
];
/** Up by…'s name: "Up by 07:00", or "Up by…" with no time. */
export const upByName = (at: string | undefined): string => (at ? `Up by ${at}` : START.upby.l);
/** The Steps info sheet, opened only from its i button (owner allowed it, 28 Dec). Never shown because a goal is low. */
export const STEPS_INFO =
  'There’s no official UK step target. In large studies the pattern levels off at about 7,000 to 8,000 a day. 10,000 began as a pedometer’s name.';
/** The set-up hint and the two-months line (shown once, on "Which habits?"). */
export const PICK_HINT = 'Pick any, or add your own. One to three is a good start.';
export const TWO_MONTHS =
  'Simple daily habits often feel automatic after about two months. It varies a lot. Bigger ones take longer.';
/** Under Every day (the agreed rules' slack line). */
export const EVERY_DAY_LINE = 'Every day is the aim. A day or two off in a week is part of the plan.';
/** The one note at a fourth new habit in 28 days. */
export const FOURTH_NOTE = 'That’s four new ones this month. Add now, or save it for later?';

/* ---------- the habit's moment, kept in its Note (the agreed rules: "When will you do it?") ---------- */
export type CueKind = 'after' | 'time' | 'none';
export const CUES: readonly { v: CueKind; l: string }[] = [
  { v: 'after', l: 'After something I already do' },
  { v: 'time', l: 'At a time' },
  { v: 'none', l: 'No set moment' },
];
const AT = /^At ([01]\d|2[0-3]):([0-5]\d)$/,
  AFTER = /^After (.+)$/i;
/** Whether a Note is a moment this sheet wrote ("After lunch", "At 07:30"), not a note of the person's own. */
const isCue = (sub: string): boolean => AFTER.test(sub.trim()) || AT.test(sub.trim());
/** The Note read back as the sheet's answer: "After lunch" is what it comes after, "At 07:30" a time. Any other note is
 *  the person's own and is no answer (review, 28 Dec: never rewritten). */
export function cueOf(sub: string): { kind: CueKind | null; text: string; time: string } {
  const s = sub.trim(),
    t = AT.exec(s),
    a = AFTER.exec(s);
  if (t) return { kind: 'time', text: '', time: `${t[1]}:${t[2]}` };
  if (a) return { kind: 'after', text: a[1] ?? '', time: '' };
  return { kind: null, text: '', time: '' };
}
/** The moment as the sheet opens on it: "No set moment" when that was the answer. */
export const cueKindOf = (h: Habit): CueKind | null => (h.noCue ? 'none' : cueOf(h.sub).kind);
/** The Note for an answer: "After lunch" from "lunch" (or as written when it already starts with "after"), "At 07:30",
 *  or nothing. */
export function cueText(kind: CueKind | null, text: string, time: string): string {
  if (kind === 'time') return time ? `At ${time}` : '';
  if (kind !== 'after') return '';
  const t = text.trim();
  if (!t) return '';
  return /^after\b/i.test(t) ? t[0]?.toUpperCase() + t.slice(1) : `After ${t}`;
}

/* ---------- the sheet's answers, as the habit to save ---------- */
export type WhenKind = 'day' | 'days' | 'times';
/** What the habit sheet holds. `cueTouched`: "When will you do it?" was answered on this sheet. */
export interface SheetAnswers {
  start: HabitStart | '';
  label: string;
  /** How one of your own is logged; null until chosen (nothing assumed). */
  t: HabitType | null;
  goal: string;
  size: number | null;
  where: Habit['where'] | null;
  at: string;
  kind: WhenKind | null;
  days: number[];
  times: number | null;
  cueKind: CueKind | null;
  cueTouched: boolean;
  cueAfter: string;
  cueTime: string;
  fresh: 'yes' | 'no' | null;
}
/** The habit to save from the sheet (`h`: the habit changed), or what is missing. No "How often" is kept as not chosen.
 *  The Note changes only when the moment was answered here: a note of the person's own stays exactly as typed. */
export function formOf(a: SheetAnswers, h: Habit | undefined): HabitForm | string {
  if (a.kind === 'times' && !a.times) return 'Choose how many times a week';
  if (a.start === '' && !a.t) return 'Choose how you log it';
  const when: HabitWhen | undefined =
    a.kind === null
      ? { open: true }
      : a.kind === 'days'
        ? { days: a.days }
        : a.kind === 'times' && a.times
          ? { times: a.times }
          : undefined;
  const old = h?.sub ?? '',
    written = a.cueTouched ? cueText(a.cueKind, a.cueAfter, a.cueTime) : '',
    sub = written || (a.cueTouched && isCue(old) ? '' : old),
    noCue = a.cueTouched ? a.cueKind === 'none' : !!h?.noCue;
  const info = a.start ? START[a.start] : null,
    own = a.start === '',
    kind = info?.kind,
    tt: HabitType = own ? (a.t ?? 'tick') : kind === 'goal' && a.goal.trim() !== '' ? 'count' : 'tick',
    routine = h?.routine ?? info?.routine;
  return {
    label: own ? a.label : kind === 'upby' ? upByName(a.at) : (info?.l ?? a.label),
    sub,
    t: tt,
    goal: tt === 'tick' ? null : num(a.goal),
    when,
    ...(tt === 'tick' && (own || kind === 'size') && a.size ? { size: a.size } : {}),
    ...(a.start ? { start: a.start } : {}),
    ...(kind === 'phone' && a.where ? { where: a.where } : {}),
    ...(kind === 'upby' && a.at ? { at: a.at } : {}),
    ...(a.fresh ? { fresh: a.fresh === 'yes' } : {}),
    ...(noCue ? { noCue: true } : {}),
    // A routine habit stays one while it's a tick (a changed one keeps what it was).
    ...(tt === 'tick' && routine ? { routine } : {}),
  };
}

/* ---------- a habit's row (set-up's Your habits and Settings › Habits) ---------- */
/** Nothing set on the sheet yet: no goal, size, choice, time, how often, moment or answer. */
export function notSetUp(h: Habit): boolean {
  return !h.t && !h.size && !h.where && !h.at && isOpen(h) && !h.sub.trim() && h.fresh === undefined && !h.noCue;
}
/** The row's line: "Tap to set up" until set, then "4,500 a day · Every day · After lunch" or "Tick · 3 times a week ·
 *  In bed". Goals left out while numbers are hidden. */
export function rowText(h: Habit, hideNumbers = false): string {
  if (notSetUp(h)) return 'Tap to set up';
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
          : h.where
            ? (WHERE.find((x) => x.v === h.where)?.l ?? '')
            : 'Tick';
  return [amount, whenText(h), h.sub.trim()].filter(Boolean).join(' · ');
}

/* ---------- a fourth new habit in 28 days (the agreed rules: one note, no cap) ---------- */
/** Habits added in the last 28 days (today included) that are new for the person (not "Most days already"). */
export function newInMonth(c: Cfg = cfg(), t = today()): number {
  const from = addD(t, -27);
  return c.habits.filter((h) => !!h.added && h.added >= from && h.added <= t && h.fresh !== false).length;
}
/** The plan's Steps habit, if it has one: a Steps start opens it rather than make a second (re-review, 28 Dec). */
export const stepsKey = (c: Cfg = cfg()): string | undefined => c.habits.find((h) => h.start === 'steps')?.k;
/** Settings' "+ Add a habit": the next one would be the fourth new one this month, so the note comes first, before
 *  anything is typed (owner, 28 Dec). */
export const addAsksFirst = (c: Cfg = cfg()): boolean => newInMonth(c) === 3;
