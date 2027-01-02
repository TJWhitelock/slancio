// Review R3 (walkthrough N9, 1 Jan): cardio with a rota. A suggested cardio week's days are the week's own, as "My
// days off" does for the gym: days off with no workout first (a day after a night shift after the ones with none), then
// days off with a workout, then work days. So a hard session, which the week places on the days given, goes on a day
// off where there is one, and a ride isn't stacked on a workout while a day off has nothing. Only with a repeating rota,
// (or hours set week by week), and only from ROTA_FIT_FROM, so no day gone by reads differently.
import type { CardioPlan } from './cardio.ts';
import { addD, dow } from './dates.ts';
import { viewOn } from './history.ts';
import { spreadDaysOff, workBusy } from './shiftfit.ts';
import type { Cfg } from './types.ts';
import { cleanShift, isWorkBlock, readWork, type Shift, workOn } from './work.ts';

/**
 * RELEASE DAY: the first day cardio weeks fit round a rota. It must be the day these changes reach people, as
 * STUDY_WALK_FROM (app/lib/dated.ts) is; set both to the real release date just before the merge if it is later.
 */
export const ROTA_FIT_FROM = '2027-01-03';

/** One day of the week, as the rota and the gym have it. */
export interface RotaDay {
  date: string;
  /** No shift that day. */
  off: boolean;
  /** No work touching the day at all: no shift, and no night shift running into it. */
  clear: boolean;
  /** A workout that day. */
  gym: boolean;
}

/** Day `d`'s shift as the plan on `asOf` (by default `d` itself) has it (dated.ts shiftOn). */
export function shiftOnCfg(cfg: Cfg, d: string, asOf = d): Shift | null {
  const c = viewOn(cfg, asOf),
    work = readWork(c.settings.work);
  if (work) return workOn(work, d).shift;
  const b = (c.schedule[dow(d)] ?? []).find(isWorkBlock);
  return b ? cleanShift(b) : null;
}
/** Whether the plan on `d` has hours that change week to week: a repeating rota, or each week's own. */
export const rotaOn = (cfg: Cfg, d: string): boolean => {
  const m = readWork(viewOn(cfg, d).settings.work)?.mode;
  return m === 'rota' || m === 'weekly';
};

/** "My days off" (dated.ts daysOffGym, the same rule): the week from Monday `ws`'s workout dates, the week's usual
 *  workouts spread over its days off (no shift, not before the plan's start). */
export function daysOffGymDates(cfg: Cfg, ws: string): string[] {
  const start = cfg.settings.start || '',
    dates = [0, 1, 2, 3, 4, 5, 6].map((i) => addD(ws, i)),
    sch = viewOn(cfg, start > ws ? start : ws).schedule,
    gyms = [1, 2, 3, 4, 5, 6, 0].reduce((n, w) => n + (sch[w] ?? []).filter((b) => b.kind === 'gym').length, 0),
    offs = dates.filter((x) => !(start && x < start) && !shiftOnCfg(cfg, x));
  return spreadDaysOff(offs, gyms);
}

/** "My days off"'s heavy-legs days in the week from `ws`: the days its workouts landed on (daysOffGymDates, in the
 *  same order) whose usual weekday (`legsWeekdays`, the split's) has heavy legs. */
export function daysOffLegs(cfg: Cfg, ws: string, legsWeekdays: readonly number[]): number[] {
  const start = cfg.settings.start || '',
    sch = viewOn(cfg, start > ws ? start : ws).schedule,
    from = [1, 2, 3, 4, 5, 6, 0].flatMap((w) => (sch[w] ?? []).filter((b) => b.kind === 'gym').map(() => w)),
    picked = daysOffGymDates(cfg, ws);
  return picked.flatMap((x, i) => (legsWeekdays.includes(from[i] ?? -1) ? [dow(x)] : []));
}
/** The week from Monday `ws` as the rota has it, with the workout dates given: the shifts as the work hours on `asOf`
 *  have them, so a later change to the hours never moves what the week had planned before it (re-check of R3). */
export function rotaWeek(cfg: Cfg, ws: string, gymDates: readonly string[], asOf: string): RotaDay[] {
  return [0, 1, 2, 3, 4, 5, 6].map((i) => {
    const date = addD(ws, i),
      sh = shiftOnCfg(cfg, date, asOf);
    return {
      date,
      off: !sh,
      clear: !workBusy(sh, shiftOnCfg(cfg, addD(date, -1), asOf)).length,
      gym: gymDates.includes(date),
    };
  });
}

/**
 * A suggested week's days fitted round the rota: of the days you could do cardio (`avail`) still open this week, the
 * clear days with no workout, then the other days off with none (after a night shift), then days off with a workout,
 * then work days without and with one. The first group alone when it holds the week's sessions; otherwise as many as
 * the sessions need, in that order. Plans of your own and goal plans keep their days (their days are the person's).
 * A longer session whose day isn't among them goes on the first of them.
 */
export function rotaDays(c: CardioPlan, week: readonly RotaDay[], avail: readonly number[]): CardioPlan {
  if (c.own || c.goal) return c;
  const open = week.filter((x) => avail.includes(dow(x.date))),
    tiers = [
      open.filter((x) => x.clear && !x.gym),
      open.filter((x) => x.off && !x.clear && !x.gym),
      open.filter((x) => x.off && x.gym),
      open.filter((x) => !x.off && !x.gym),
      open.filter((x) => !x.off && x.gym),
    ].map((t) => t.map((x) => dow(x.date))),
    first = tiers[0] ?? [],
    days = first.length >= c.perWeek ? first : tiers.flat().slice(0, Math.max(c.perWeek, first.length));
  // The longer session's day a work day (or none left this week): it goes on the best day left, the first of them,
  // and the week says so (flow.ts longShiftNote; re-check nit), rather than dropping out.
  if (c.longDay != null && !days.includes(c.longDay) && days.length) return { ...c, days, longDay: days[0] as number };
  return { ...c, days };
}
