// The Logbook (Phase J): good weeks, a 14-day momentum line, stamps, the study shelf, an occasional Sunday surprise
// and fresh-start labels. It replaces the streak pill, so nothing here can ever show a broken streak: totals only
// grow, "in a row" disappears quietly when it ends, and days off never count against anything.
//
// Pure: every figure comes from a LogSource, which hands over the app's own rules (onPlan, studyOn, newBests and the
// rest; see logsource.ts). Nothing here reads the store, the clock or the DOM, so tests can feed in made-up days.
import { addD, diffD, dow, earlier, hm, wkStart } from '../../shared/model/dates.ts';
import { CLASS_ID } from '../../shared/model/defaults.ts';
import { cleanWeeks, GOOD_WEEK } from '../../shared/model/rewards.ts';
import type { Day, GymLog, Settings, Track } from '../../shared/model/types.ts';

/** What the Logbook reads. Each function has the same name and meaning as the app function it stands for. */
export interface LogSource {
  /** The app's today, "YYYY-MM-DD" in local time. Nothing after it counts. */
  today: string;
  /** The plan's start and the exam's name (names are not dated). Everything else about the plan is read for its day
   *  below, so a change to the plan never changes a stamp or a figure from a day gone by (J-int r1b #1). */
  settings: Pick<Settings, 'start' | 'examName'>;
  /** dated.trackingOn: the areas tracked on a day, as they were that day. */
  trackingOn(d: string): Track;
  /** dated.figureTargets(d).protein: the day's protein target, as it was that day. */
  proteinOn(d: string): number;
  /** dated.examOn(d).exam: the exam date as the plan had it on a day ("" for none). */
  examOn(d: string): string;
  /** docs.allDays: every day with anything logged, oldest first. */
  allDays(): string[];
  /** docs.readDay. */
  readDay(d: string): Day;
  /** plan.onPlan: true (a day off counts as on plan), false, or null when nothing was planned. */
  onPlan(d: string): boolean | null;
  /** dated.weekScore(ws, upTo).pct: the week's score (0 to 1) counting days up to `upTo`, or null when nothing in it had
   *  a target (the owner, 14 Dec). */
  weekScore(ws: string, upTo: string): number | null;
  /** dated.goodFrom(ws, upTo): the first day the week's score reached GOOD_WEEK, counting days up to that day. */
  goodFrom(ws: string, upTo: string): string | null;
  /** plan.dayCounts (only the day's totals are used). */
  dayCounts(d: string): { done: number; total: number };
  /** plan.liftDone. */
  liftDone(d: string): boolean;
  /** study.studyOn: study minutes done on a day. */
  studyOn(d: string): number;
  /** train.sessionTotals. */
  sessionTotals(g: GymLog | undefined): { kg: number };
  /** train.newBests. */
  newBests(d: string): { id: string; name: string }[];
  /** plan.foodTotals. */
  foodTotals(d: string): { p: number; any: boolean };
  /** plan.PROTEIN_OK: the share of the protein target that counts as on target. */
  proteinOk: number;
  /** study.bySubject. */
  bySubject(from: string, to: string): { sub: string; m: number }[];
  /** study.banked: study done to date and due in all, up to the exam (or the plan's end). */
  banked(d: string): { done: number; total: number; to: string };
  /** The plan phase a day is in, by the goals: goals.logPhaseName, e.g. "Block 2", "Lighter week" or "Plan complete". */
  phaseName(d: string): string;
}

/* ---------- days and weeks ---------- */

/** How a day counts for the Logbook: on plan, off (holiday, sick day, social event), missed, still open (today
 *  before it is on plan, or a later day with something planned), or none (nothing planned, or before the plan
 *  started). */
export type DayMark = 'on' | 'off' | 'missed' | 'open' | 'none';
export function dayMark(src: LogSource, d: string): DayMark {
  const start = src.settings.start;
  if (start && d < start) return 'none';
  // Days off are told apart from days on plan, although onPlan counts both as true, so a week spent entirely off can
  // be paused rather than counted.
  if (src.readDay(d).off) return 'off';
  // A later day counts only if something is planned on it, so a week with few planned days can be good before Sunday.
  if (d > src.today) return src.dayCounts(d).total > 0 ? 'open' : 'none';
  const p = src.onPlan(d);
  if (p === null) return 'none';
  return p ? 'on' : d === src.today ? 'open' : 'missed';
}

export { GOOD_WEEK } from '../../shared/model/rewards.ts';

export interface WeekResult {
  /** The week's Monday. */
  ws: string;
  marks: DayMark[];
  /** Days on plan so far, and days off so far. */
  on: number;
  off: number;
  /** The week's score so far (0 to 1), or null when nothing in it had a target. */
  pct: number | null;
  good: boolean;
  /** The day the week became good (its score first reached GOOD_WEEK), or null. */
  earned: string | null;
  /** Nothing to do but days off (or nothing planned): no credit, and it never breaks a run. */
  paused: boolean;
}
/** One week, Monday to Sunday. It is good once its score reaches GOOD_WEEK (the owner, 14 Dec: one percentage, not
 *  days on plan). Only days up to today count, so a week is never good in advance; a week that is all days off, or with
 *  nothing to aim at, is paused (no credit, and it never breaks a run). */
export function weekResult(src: LogSource, ws: string): WeekResult {
  const marks = Array.from({ length: 7 }, (_, i) => dayMark(src, addD(ws, i)));
  let on = 0,
    off = 0;
  marks.forEach((m, i) => {
    if (addD(ws, i) > src.today) return;
    if (m === 'on') on++;
    if (m === 'off') off++;
  });
  const end = addD(ws, 6),
    upTo = earlier(end, src.today),
    pct = ws > src.today ? null : src.weekScore(ws, upTo),
    allOff = marks.every((m) => m === 'off' || m === 'none') && off > 0,
    good = pct !== null && pct >= GOOD_WEEK && !allOff;
  // A week still to come (or today with nothing yet) is open, not paused: it is simply not over.
  const future = marks.some((m, i) => m === 'open' && addD(ws, i) > src.today);
  return {
    ws,
    marks,
    on,
    off,
    pct,
    good,
    // The day it became good, so the stamp's date stays put as the week goes on (score review #2).
    earned: good ? (src.goodFrom(ws, upTo) ?? upTo) : null,
    paused: !good && (pct === null || allOff) && !future,
  };
}

/** The first Monday the Logbook looks at: the plan's start week, or the first logged day's if that is earlier. */
function firstWeek(src: LogSource): string {
  const first = src.allDays()[0],
    start = src.settings.start || src.today;
  return wkStart(first && first < start ? first : start);
}

/* ---------- the saved list of good weeks ---------- */

// Kept in the plan (cfg.rewards.weeks): the helpers live in shared/model/rewards.ts, where validate.ts uses them too.
export { cleanWeeks, loadWeeks, type SavedWeeks, saveWeeks } from '../../shared/model/rewards.ts';

export interface GoodWeeks {
  /** Every good week ever (their Mondays), oldest first. Save it and pass it back next time: the total never drops. */
  weeks: string[];
  total: number;
  /** Good weeks in a row up to now, or null below 2 (so a run that ends just disappears). */
  inRow: number | null;
  thisWeek: WeekResult;
}
/** Good weeks. `saved` is the list saved last time (it is cleaned first): weeks in it stay counted even if a tick is
 *  taken off later. For "in a row", this week counts once it is good and never breaks the run while it is still going;
 *  paused weeks are stepped over. */
export function goodWeeks(src: LogSource, saved: readonly string[] = []): GoodWeeks {
  const now = wkStart(src.today),
    kept = new Set(cleanWeeks(saved, src.today).filter((w) => w <= now));
  const from = [firstWeek(src), ...kept].sort()[0] ?? now;
  const results = new Map<string, WeekResult>();
  for (let w = from; w <= now; w = addD(w, 7)) {
    const r = weekResult(src, w);
    results.set(w, r);
    if (r.good) kept.add(w);
  }
  let row = 0;
  for (let w = now; w >= from; w = addD(w, -7)) {
    const r = results.get(w);
    if (kept.has(w)) row++;
    else if (w === now || r?.paused) continue;
    else break;
  }
  const weeks = [...kept].sort();
  return {
    weeks,
    total: weeks.length,
    inRow: row >= 2 ? row : null,
    thisWeek: results.get(now) ?? weekResult(src, now),
  };
}

/* ---------- momentum ---------- */

/** How far one day moves the momentum towards that day's score. Small, so a missed day lowers it by at most this
 *  share of its value: a gentle dip, never a reset. */
export const MOMENTUM_STEP = 0.12;
/** Days looked at before the line starts, so the first point already reflects recent weeks. */
const WARM_UP = 28;

export interface Momentum {
  /** Today's value, 0 to 1. */
  now: number;
  /** The last 14 days, oldest first, ending today. */
  line: { d: string; v: number }[];
}
/** A 14-day momentum line. Each day on plan pulls it towards 1; a missed day pulls it towards how much of the day was
 *  done. Days off and days with nothing planned leave it where it is, and today only counts once it raises it, so
 *  an unfinished day never pulls it down. */
export function momentum(src: LogSource): Momentum {
  const lineFrom = addD(src.today, -13);
  let m = 0;
  const line: { d: string; v: number }[] = [];
  for (let d = addD(lineFrom, -WARM_UP); d <= src.today; d = addD(d, 1)) {
    const mark = dayMark(src, d);
    if (mark === 'on') m += MOMENTUM_STEP * (1 - m);
    else if (mark === 'missed' || mark === 'open') {
      const c = src.dayCounts(d),
        score = c.total ? Math.min(1, c.done / c.total) : 0,
        next = m + MOMENTUM_STEP * (score - m);
      m = mark === 'open' ? Math.max(m, next) : next;
    }
    if (d >= lineFrom) line.push({ d, v: Math.round(m * 1000) / 1000 });
  }
  return { now: line[line.length - 1]?.v ?? 0, line };
}

/* ---------- stamps ---------- */

export type StampKind = 'workout' | 'best' | 'study' | 'protein' | 'week' | 'milestone';
export interface Stamp {
  /** Stable, so the app can tell which stamps are new since last time (e.g. "best:2026-12-01"). The milestone ids
   *  ("milestone:workouts-10", "milestone:study-25", "milestone:volume-1000") also name their design. */
  id: string;
  kind: StampKind;
  /** The day it was earned. */
  d: string;
  label: string;
}
export const WORKOUT_MILESTONES = [10, 25, 50, 100] as const;
export const STUDY_HOUR_MILESTONES = [10, 25, 50, 100] as const;
export const VOLUME_MILESTONE = 1000;

const ORDINAL: Record<number, string> = { 10: '10th', 25: '25th', 50: '50th', 100: '100th' };
/** "1,000": thousands with commas, without relying on the phone's locale. */
export const thousands = (n: number): string => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
/** "Squat", "Squat and Row", "3 new bests". */
function bestsLabel(names: string[]): string {
  if (names.length === 1) return `New best: ${names[0]}`;
  if (names.length === 2) return `New bests: ${names[0]} and ${names[1]}`;
  return `${names.length} new bests`;
}
const classDone = (g: GymLog | undefined): boolean => !!(g?.done && g.choice === CLASS_ID);
/** Protein on target, by the app's rule (90% of the target, never without one), with food tracked that day: both as
 *  they were on the day. */
function proteinHit(src: LogSource, d: string): boolean {
  const t = src.proteinOn(d);
  if (src.trackingOn(d).food === 'off' || !(t > 0)) return false;
  const f = src.foodTotals(d);
  return f.any && f.p >= t * src.proteinOk;
}

/** Every stamp earned up to today, oldest first (on one day: workout, best, study, protein, good week, milestones).
 *  Areas that were switched off on a day give no stamps for it, as they never count elsewhere; each day is read by the
 *  plan it had, so switching an area off later never takes a stamp away. Pass the saved good weeks as `saved`. */
export function stamps(src: LogSource, saved: readonly string[] = []): Stamp[] {
  const out: Stamp[] = [];
  let workouts = 0,
    studied = 0,
    volumeWeek = '',
    volume = 0,
    volumeDone = false;
  const sw = WORKOUT_MILESTONES.slice(),
    sh = STUDY_HOUR_MILESTONES.slice();
  for (const d of src.allDays()) {
    if (d > src.today) break;
    const rec = src.readDay(d),
      tr = src.trackingOn(d);
    if (tr.train) {
      const lift = src.liftDone(d);
      if (lift || classDone(rec.gym)) {
        workouts++;
        out.push({ id: `workout:${d}`, kind: 'workout', d, label: lift ? 'Workout finished' : 'Class finished' });
      }
      const bests = src.newBests(d);
      if (bests.length) out.push({ id: `best:${d}`, kind: 'best', d, label: bestsLabel(bests.map((b) => b.name)) });
    }
    const study = tr.study ? src.studyOn(d) : 0;
    if (study > 0) {
      studied += study;
      out.push({ id: `study:${d}`, kind: 'study', d, label: `Study: ${hm(study)}` });
    }
    if (proteinHit(src, d)) out.push({ id: `protein:${d}`, kind: 'protein', d, label: 'Protein target' });
    while (sw[0] !== undefined && workouts >= sw[0]) {
      const n = sw.shift() ?? 0;
      out.push({ id: `milestone:workouts-${n}`, kind: 'milestone', d, label: `${ORDINAL[n] ?? n} workout` });
    }
    while (sh[0] !== undefined && studied >= sh[0] * 60) {
      const n = sh.shift() ?? 0;
      out.push({ id: `milestone:study-${n}`, kind: 'milestone', d, label: `${n} study hours` });
    }
    if (tr.train && !volumeDone) {
      if (wkStart(d) !== volumeWeek) {
        volumeWeek = wkStart(d);
        volume = 0;
      }
      volume += src.sessionTotals(rec.gym).kg;
      if (volume >= VOLUME_MILESTONE) {
        volumeDone = true;
        out.push({
          id: `milestone:volume-${VOLUME_MILESTONE}`,
          kind: 'milestone',
          d,
          label: `First ${thousands(VOLUME_MILESTONE)} kg week`,
        });
      }
    }
  }
  // Good weeks go on the day they became good (a saved week no longer good: its Sunday, or today if sooner).
  for (const ws of goodWeeks(src, saved).weeks) {
    const r = weekResult(src, ws),
      d = r.earned ?? earlier(addD(ws, 6), src.today);
    out.push({ id: `week:${ws}`, kind: 'week', d, label: 'Good week' });
  }
  const order: StampKind[] = ['workout', 'best', 'study', 'protein', 'week', 'milestone'];
  // A stable sort keeps milestones in the order they were reached.
  return out.sort((a, b) => a.d.localeCompare(b.d) || order.indexOf(a.kind) - order.indexOf(b.kind));
}

/* ---------- the study shelf ---------- */

/** Study minutes that make one book on the shelf (10 hours). */
export const BOOK_MIN = 600;
export interface Shelf {
  minutes: number;
  /** One entry per book, by subject (most studied first): full books (fill 1), then a part-read one. "" is study
   *  with no subject. */
  books: { sub: string; fill: number }[];
  /** Towards the exam, when there is a date: days to go (null once it has passed) and study done of what is due. */
  exam: {
    name: string;
    date: string;
    daysLeft: number | null;
    done: number;
    total: number;
    fraction: number | null;
  } | null;
}
/** Hours studied as books on a shelf, and how far along the way to the exam. Null with study switched off today and
 *  nothing studied (books already on the shelf stay, as Progress keeps a chart for an area off today that has data). */
export function shelf(src: LogSource): Shelf | null {
  const s = src.settings,
    on = src.trackingOn(src.today).study;
  const first = src.allDays()[0],
    from = first && (!s.start || first < s.start) ? first : s.start || src.today;
  const books: Shelf['books'] = [];
  let minutes = 0;
  for (const { sub, m } of src.bySubject(from, src.today)) {
    minutes += m;
    for (let i = 0; i < Math.floor(m / BOOK_MIN); i++) books.push({ sub, fill: 1 });
    const part = Math.round(((m % BOOK_MIN) / BOOK_MIN) * 100) / 100;
    if (part > 0) books.push({ sub, fill: part });
  }
  if (!on && !minutes) return null;
  let exam: Shelf['exam'] = null;
  const examDate = src.examOn(src.today);
  if (on && examDate) {
    const b = src.banked(src.today),
      left = diffD(examDate, src.today);
    exam = {
      name: s.examName,
      date: examDate,
      daysLeft: left >= 0 ? left : null,
      done: b.done,
      total: b.total,
      fraction: b.total > 0 ? Math.min(1, Math.round((b.done / b.total) * 100) / 100) : null,
    };
  }
  return { minutes, books, exam };
}

/* ---------- the Sunday surprise ---------- */

export interface Surprise {
  kind: 'studyBest' | 'bests' | 'volume' | 'protein' | 'book';
  text: string;
}
/** Familiar things to compare a week's kg with, heaviest first. Rough figures, said as "about". */
const HEAVY: readonly { kg: number; one: string; many: string }[] = [
  { kg: 12000, one: 'a double-decker bus', many: 'double-decker buses' },
  { kg: 6000, one: 'an African elephant', many: 'African elephants' },
  { kg: 2000, one: 'a black cab', many: 'black cabs' },
  { kg: 1000, one: 'a small car', many: 'small cars' },
  { kg: 700, one: 'a red phone box', many: 'red phone boxes' },
  { kg: 500, one: 'a concert grand piano', many: 'concert grand pianos' },
];
/** "about as heavy as 2 black cabs", or null under 500 kg. */
export function heavyAs(kg: number): string | null {
  const h = HEAVY.find((x) => kg >= x.kg);
  if (!h) return null;
  const r = kg / h.kg,
    n = r < 2 ? Math.round(r * 2) / 2 : Math.round(r);
  return `about as heavy as ${n === 1 ? h.one : `${n} ${h.many}`}`;
}
/** A small, fixed hash of a date, so a week always gets the same pick. */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
/** Study minutes in the week starting `ws`, up to today. */
function weekStudy(src: LogSource, ws: string): number {
  let m = 0;
  for (let i = 0; i < 7; i++) {
    const d = addD(ws, i);
    if (d <= src.today) m += src.studyOn(d);
  }
  return m;
}
/** Everything the Sunday review could say about the week holding `d`: records first (always worth saying), then
 *  ordinary observations. All light and positive; never weight, calories or eating less. */
export function surpriseTexts(src: LogSource, d: string): (Surprise & { record: boolean })[] {
  const ws = wkStart(d),
    out: (Surprise & { record: boolean })[] = [];
  const days = Array.from({ length: 7 }, (_, i) => addD(ws, i)).filter((x) => x <= src.today);
  // The areas as the week had them (its latest day so far), so a later change never changes a week gone by.
  const tr = src.trackingOn(days[days.length - 1] ?? ws);
  if (tr.study) {
    const m = weekStudy(src, ws);
    // A record needs a few earlier weeks with study to beat, so the first weeks of a plan aren't all "bests".
    const prior: number[] = [];
    for (let w = firstWeek(src); w < ws; w = addD(w, 7)) prior.push(weekStudy(src, w));
    if (m >= 60 && prior.filter((x) => x > 0).length >= 3 && prior.every((x) => m > x))
      out.push({ kind: 'studyBest', text: `Your best study week yet: ${hm(m)}`, record: true });
    if (m >= BOOK_MIN) out.push({ kind: 'book', text: 'This week’s study was a whole book’s worth', record: false });
  }
  if (tr.train) {
    const bests = days.reduce((n, x) => n + src.newBests(x).length, 0);
    if (bests >= 2) out.push({ kind: 'bests', text: `${bests} new bests this week`, record: true });
    const kg = days.reduce((n, x) => n + src.sessionTotals(src.readDay(x).gym).kg, 0),
      like = heavyAs(kg);
    if (like) out.push({ kind: 'volume', text: `${thousands(kg)} kg lifted this week: ${like}`, record: false });
  }
  // Each day by its own food tracking and protein target.
  const n = days.filter((x) => proteinHit(src, x)).length;
  if (n >= 5) out.push({ kind: 'protein', text: `Protein on target ${n} days this week`, record: false });
  return out;
}
/** At most one surprise for the Sunday review of the week holding `d`, the same whichever day of the week is passed.
 *  A record is always picked when there is one; otherwise an ordinary observation, on about half of weeks, so it
 *  stays a surprise. */
export function surprise(src: LogSource, d: string): Surprise | null {
  const ws = wkStart(d),
    h = hash(ws),
    all = surpriseTexts(src, d),
    records = all.filter((x) => x.record),
    plain = all.filter((x) => !x.record);
  const pick = records.length
    ? records[h % records.length]
    : h % 2 === 0
      ? plain[(h >>> 1) % (plain.length || 1)]
      : undefined;
  return pick ? { kind: pick.kind, text: pick.text } : null;
}

/* ---------- fresh starts ---------- */

/** Days with nothing done before "Welcome back" shows. */
export const GAP_DAYS = 3;
export interface FreshStart {
  kind: 'back' | 'phase' | 'month' | 'week';
  text: string;
}
/** A gentle label for the top of Today: "Welcome back" after 3 or more days with nothing done, or a fresh page on a new
 *  plan phase, the 1st of a month or a Monday (in that order). Null on other days; before anything was ever done, only
 *  a new phase is named. */
export function freshStart(src: LogSource): FreshStart | null {
  const t = src.today;
  let last: string | null = null;
  const ds = src.allDays();
  for (let i = ds.length - 1; i >= 0; i--) {
    const d = ds[i] ?? '';
    if (d < t && src.dayCounts(d).done > 0) {
      last = d;
      break;
    }
  }
  if (last && diffD(t, last) - 1 >= GAP_DAYS) return { kind: 'back', text: 'Welcome back' };
  // A new phase is named even before anything is done, so a new plan's first Monday says "New plan, fresh page".
  if (dow(t) === 1) {
    const now = src.phaseName(t);
    if (now !== src.phaseName(addD(t, -7)) && now !== 'Plan complete') {
      const text = now.startsWith('Block')
        ? 'New block, fresh page'
        : now === 'Settle in'
          ? 'New plan, fresh page'
          : `${now}, fresh page`;
      return { kind: 'phase', text };
    }
  }
  // Nothing ever done otherwise: no label yet (Today has its own first-day welcome).
  if (!last) return null;
  if (t.endsWith('-01')) return { kind: 'month', text: 'New month, fresh page' };
  if (dow(t) === 1) return { kind: 'week', text: 'New week, fresh page' };
  return null;
}
