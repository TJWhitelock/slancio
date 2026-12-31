// Phase L3 changes: the work hours (Settings › Planner › Work, and Plan week's days), a time for one day only (Plan
// week's "Move to 19:30"), and "When did you go?" for something ticked off without a timer. Pure, like planchange.ts
// and mealtimes.ts: each takes the plan (and a way to read days) and hands back a Done for actions.ts to commit, with
// Undo. The work hours are a dated setting: every change applies from today, and days gone by keep their hours.
import { addD, iso, today as todayNow, wkStart } from '../../shared/model/dates.ts';
import type { Cfg, Day } from '../../shared/model/types.ts';
import { CLASS_ID } from '../../shared/model/defaults.ts';
import { cleanTime } from '../../shared/model/validate.ts';
import {
  cleanShift,
  cleanWork,
  fromBlocks,
  isWorkBlock,
  type OneOff,
  readWork,
  tidyWork,
  withOnce,
  withWeek,
  type WorkHours,
  type WorkWeek,
  workProblem,
} from '../../shared/model/work.ts';
import { type DayOf, type Done, draft, type Refused, refused } from './planchange.ts';

type Draft = ReturnType<typeof draft>;
const toMin = (t: string): number => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const toTime = (m: number): string => {
  const x = ((Math.round(m) % 1440) + 1440) % 1440;
  return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`;
};

/** The work hours as they are now: the stored ones, or (not stored yet) the ones the weekly plan's "Work" blocks
 *  make, the same each week. Stored as the same each week with no working day (the one-off days' base, or Your week's
 *  No), the Pattern reads as not answered (G2 review): it never looks answered when the person didn't answer it. */
export function workNow(cfg: Cfg): WorkHours {
  const w = readWork(cfg.settings.work);
  if (!w) return fromBlocks(cfg.schedule);
  if (w.mode !== 'same' || w.week.some(Boolean)) return w;
  const out = structuredClone(w);
  delete out.mode;
  return out;
}
/** The hours a one-off day or a week's hours are added to: with no Pattern answered yet (G2), no work (the same each
 *  week, every day off), so what is stored always has a pattern. */
const workBase = (cfg: Cfg): WorkHours => {
  const w = workNow(cfg);
  return w.mode ? w : { ...w, mode: 'same' };
};
/** Whether the hours are stored (Phase L3) rather than the weekly plan's own "Work" blocks. */
export const workStored = (cfg: Cfg): boolean => readWork(cfg.settings.work) !== null;

/** Puts the hours in place from today, tidied, and takes the weekly plan's own "Work" blocks out (from today too, so
 *  days gone by keep them): from now on the hours are the one place work is set. */
function putWork(dr: Draft, cfg: Cfg, w: WorkHours, today: string): void {
  dr.setting('work', tidyWork(w, today));
  for (let d = 0; d < 7; d++)
    if ((cfg.schedule[d] ?? []).some(isWorkBlock)) {
      const list = dr.schedule(d),
        keep = list.filter((b) => !isWorkBlock(b));
      list.splice(0, list.length, ...keep);
    }
}
type WorkRefusal = 'read-only' | 'bad' | 'gone-by';
/** Saves the work hours (a pattern chosen in Settings › Planner › Work), from today. */
export function saveWork(cfg: Cfg, w: WorkHours, today: string = todayNow()): Done | Refused<WorkRefusal> {
  // Checked as given (cleaning would quietly turn a half-made rota into "the same each week"), then as cleaned.
  const clean = cleanWork(w),
    problem = workProblem(w) ?? (clean ? workProblem(clean) : 'Those work hours don’t look right.');
  if (!clean || problem) return refused('bad', problem ?? 'Those work hours don’t look right.');
  // A one-off change saved with the pattern stays as it was (the pattern's page doesn't edit them).
  const was = readWork(cfg.settings.work);
  if (was?.once) clean.once = structuredClone(was.once);
  else delete clean.once;
  // Weeks set in Plan week stay too.
  if (was?.weeks) clean.weeks = { ...structuredClone(was.weeks), ...(clean.weeks ?? {}) };
  const dr = draft(cfg, () => undefined, today);
  putWork(dr, cfg, clean, today);
  return dr.done({});
}
/** One day's work changed just that day: a shift (an extra one, or other hours), leave or a day off; null puts the
 *  usual back. Only today and days to come. */
export function setWorkDay(
  cfg: Cfg,
  d: string,
  o: OneOff | null,
  today: string = todayNow(),
): Done | Refused<WorkRefusal> {
  if (d < today) return refused('gone-by', 'Days gone by stay as they were.');
  if (o?.k === 'shift' && !(cleanTime(o.s) && cleanTime(o.e) && o.s !== o.e))
    return refused('bad', 'Give the shift a start and an end.');
  const dr = draft(cfg, () => undefined, today);
  putWork(dr, cfg, withOnce(workBase(cfg), d, o), today);
  return dr.done({});
}
/** A week's hours, for work that changes every week (set in Plan week): the week of `ws` (its Monday). Only this
 *  week and weeks to come; this week's days gone by keep their hours (the change is dated from today). */
export function setWorkWeek(
  cfg: Cfg,
  ws: string,
  week: WorkWeek,
  today: string = todayNow(),
): Done | Refused<WorkRefusal> {
  if (wkStart(ws) !== ws || addD(ws, 6) < today) return refused('gone-by', 'Weeks gone by stay as they were.');
  // A working day without both times would be cleaned into a day off without a word (H6): say so, as for one day.
  if (week.some((x) => !!x && !cleanShift(x))) return refused('bad', 'Give the shift a start and an end.');
  const dr = draft(cfg, () => undefined, today);
  putWork(dr, cfg, withWeek(workBase(cfg), ws, week), today);
  return dr.done({});
}

/* ----- a time for one day only (Plan week) ----- */
/** Something planned at another time on one day only (a block's id, or "cardio-<id>"), or back to its usual time
 *  (null). Only today and days to come. Nothing else moves. */
export function planAt(
  cfg: Cfg,
  dayOf: DayOf,
  d: string,
  key: string,
  at: { s: string; e: string } | null,
  today: string = todayNow(),
): Done | Refused<'gone-by' | 'bad-time'> {
  if (d < today) return refused('gone-by', 'Days gone by stay as they were.');
  if (at && !(cleanTime(at.s) && cleanTime(at.e) && at.s !== at.e))
    return refused('bad-time', 'Enter a time like 19:30');
  const dr = draft(cfg, dayOf),
    day = dr.day(d),
    map = { ...(day.at ?? {}) };
  if (at) map[key] = { s: at.s, e: at.e };
  else delete map[key];
  if (Object.keys(map).length) day.at = map;
  else delete day.at;
  return dr.done({});
}

/* ----- "When did you go?" ----- */
/** What "When did you go?" is about: a weekly block ticked off by hand (not study, which has its timer), the day's
 *  workout or class, or a cardio session. */
export type When = { k: 'tick'; id: string; mins: number } | { k: 'gym'; mins: number } | { k: 'cardio'; id: string };
/** The message for a time of something done that is later than now (screens r1, in the style of Log time's). */
export const AFTER_NOW = 'That’s after now. Pick an earlier time.';
/** Whether `hhmm` on day `d` is later than now (`nowMs`, this phone's clock, as Log time reads it): only today. */
export function afterNow(d: string, hhmm: string, nowMs: number = Date.now()): boolean {
  const now = new Date(nowMs);
  return d === iso(now) && toMin(hhmm) > now.getHours() * 60 + now.getMinutes();
}
/** When something ticked without a timer really happened (`hhmm`), so its row moves there. A workout timed in the app
 *  keeps its real times (they are what happened). Only today and days gone by, and today never later than now. */
export function setWhen(
  cfg: Cfg,
  dayOf: DayOf,
  d: string,
  what: When,
  hhmm: string,
  today: string = todayNow(),
  nowMs: number = Date.now(),
): Done | Refused<'not-done' | 'bad-time' | 'ahead' | 'timed'> {
  const at = cleanTime(hhmm);
  if (!at) return refused('bad-time', 'Enter a time like 18:30');
  if (d > today) return refused('ahead', 'This can be set on the day');
  if (d === today && afterNow(d, at, nowMs)) return refused('ahead', AFTER_NOW);
  const dr = draft(cfg, dayOf),
    rec: Day = dr.peek(d),
    end = (m: number): string => toTime(toMin(at) + Math.max(1, m || 30));
  if (what.k === 'tick') {
    const t = rec.t?.[what.id];
    if (!t) return refused('not-done', 'Tick it off first');
    if (t.k === 'study') return refused('timed', 'Study keeps the time from its timer or Log time');
    const day = dr.day(d),
      x = day.t?.[what.id];
    if (x) Object.assign(x, { s: at, e: end(what.mins || x.m) });
  } else if (what.k === 'gym') {
    const g = rec.gym;
    if (!g?.done || g.choice === 'none') return refused('not-done', 'Tick it off first');
    if (g.s && g.e && !isClass(g.choice)) return refused('timed', 'This workout kept its own times');
    const day = dr.day(d);
    if (day.gym) Object.assign(day.gym, { s: at, e: end(what.mins) });
  } else {
    const l = rec.cardio?.find((x) => x.id === what.id);
    if (!l) return refused('not-done', 'Tick it off first');
    const day = dr.day(d);
    day.cardio = (day.cardio ?? []).map((x) => (x.id === what.id ? { ...x, at } : x));
  }
  return dr.done({});
}
const isClass = (c: string): boolean => c === CLASS_ID;
