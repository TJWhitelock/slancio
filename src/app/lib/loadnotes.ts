// Load notes on a study plan (ranked list 5, 17 Dec; the study research's "weekly study beside full-time work" and "work
// plus study"). Facts, then a choice; never a block: the plan saves whatever the notes say.
// - Weekly study, all plans together: above 16 hours a note asking whether it's a short push or the long run; above 20
//   a warning with the ways to bring it down (more weeks, fewer topics, a later sitting).
// - Work plus study, the coming 7 days' work as Your week has it: 48 hours one line; 60 or more a firm line. The app
//   never says a plan harms health.
// - A day's study (a daily plan): on a work day above 2 hours a note, above 3 a warning; on a day without work above
//   5 and 7.
import { addD, dow, hm, today } from '../../shared/model/dates.ts';
import { dailyMins, weeklyMins } from '../../shared/model/studyplans.ts';
import { shiftMins } from '../../shared/model/work.ts';
import { workDay } from './planner.ts';
import { plansOn } from './studyplans.ts';

export interface LoadNote {
  k: 'note' | 'warn';
  text: string;
}
/** The thresholds, in minutes. */
export const WEEK_NOTE = 16 * 60,
  WEEK_WARN = 20 * 60,
  BOTH_NOTE = 48 * 60,
  BOTH_FIRM = 60 * 60,
  WORKDAY_NOTE = 2 * 60,
  WORKDAY_WARN = 3 * 60,
  FREEDAY_NOTE = 5 * 60,
  FREEDAY_WARN = 7 * 60;

/** The coming 7 days' work (from `t`): minutes in all, and which weekdays have work. A night shift counts on the day it
 *  starts (Monday 22:00 to 06:00 makes Monday a work day, not Tuesday). */
export function workAhead(t: string): { mins: number; days: Set<number> } {
  let mins = 0;
  const days = new Set<number>();
  for (let i = 0; i < 7; i++) {
    const d = addD(t, i),
      s = workDay(d).shift;
    if (!s) continue;
    mins += shiftMins(s);
    days.add(dow(d));
  }
  return { mins, days };
}

/** The notes for a plan being set: its weekly minutes, and its minutes for each weekday (a daily plan; null for a
 *  weekly one). `planId` is the plan being changed (left out of the others), or null for a new one. */
export function loadNotes(
  o: { planId: string | null; weekMins: number; dayMins: number[] | null; alone?: boolean },
  t = today(),
): LoadNote[] {
  // `alone`: the set-up flow, where this plan is the only one and work isn't known yet (Your week comes after).
  const rest = o.alone ? [] : plansOn(t).filter((p) => p.id !== o.planId),
    others = rest.reduce((n, p) => n + weeklyMins(p), 0),
    study = others + o.weekMins,
    work = o.alone ? { mins: 0, days: new Set<number>() } : workAhead(t),
    both = study + work.mins,
    out: LoadNote[] = [];
  if (study > WEEK_WARN)
    out.push({
      k: 'warn',
      text: `${hm(study)} of study a week. More weeks, fewer topics or a later sitting would bring it down.`,
    });
  else if (study > WEEK_NOTE)
    out.push({
      k: 'note',
      text: `${hm(study)} of study a week, more than most part-time courses ask (about 16 h). A short push, or the plan for the long run?`,
    });
  // Only with some study in it: work alone never brings a note here (review).
  if (study >= 60 && work.mins > 0 && both >= BOTH_FIRM)
    out.push({ k: 'warn', text: `With work, that’s ${hm(both)} a week. That’s a lot to keep up for long.` });
  else if (study >= 60 && work.mins > 0 && both >= BOTH_NOTE)
    out.push({ k: 'note', text: `With work, that’s ${hm(both)} a week.` });
  // A day's study: this plan's, with the other daily plans' minutes that day added (review).
  const days = o.dayMins?.map((m, d) => m + rest.reduce((n, p) => n + dailyMins(p, d), 0));
  if (days) {
    const worst = (onWork: boolean): number =>
      Math.max(0, ...days.map((m, d) => (work.days.has(d) === onWork ? m : 0)));
    const w = worst(true),
      f = worst(false);
    if (w > WORKDAY_WARN) out.push({ k: 'warn', text: `Over 3 hours of study on a work day.` });
    else if (w > WORKDAY_NOTE) out.push({ k: 'note', text: `Over 2 hours of study on a work day.` });
    if (f > FREEDAY_WARN) out.push({ k: 'warn', text: `Over 7 hours of study on a day without work.` });
    else if (f > FREEDAY_NOTE) out.push({ k: 'note', text: `Over 5 hours of study on a day without work.` });
  }
  return out;
}
