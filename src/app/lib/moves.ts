// Phase I glue for moving study and skipping a block, in the same pure style as weekplan.ts (which moves workouts):
// each takes the plan and a way to read days and hands back a Done (planchange.ts) or a refusal, so the app stores it
// with changes/dated.ts commit() and gets an exact Undo.
import { addD, dayFull, dow, uid } from '../../shared/model/dates.ts';
import type { Block, Cfg, Day } from '../../shared/model/types.ts';
import { templateOn } from './history.ts';
import { blockMinutes } from './plan.ts';
import { combine, type DayOf, type Done, draft, type Refused, refused } from './planchange.ts';
import { dayStudy } from './studyplace.ts';
import { type BlockInput, setWeekday } from './weekplan.ts';

/** A block as the weekday editor sends it to setWeekday. */
export const asInput = (b: Block): BlockInput => ({
  id: b.id,
  label: b.label,
  s: b.s,
  e: b.e,
  kind: b.kind,
  ...(b.m != null ? { m: b.m } : {}),
  ...(b.txt ? { txt: b.txt } : {}),
  ...(b.p ? { p: b.p } : {}),
  ...(b.by ? { by: b.by } : {}),
});
/** The days as a change has left them, over the stored ones: for a second change worked out on the first. */
export const after =
  (r: Done, dayOf: DayOf): DayOf =>
  (d: string): Day | undefined =>
    d in r.days ? (r.days[d] ?? undefined) : dayOf(d);

/**
 * A change with each day it touched keeping set-up's study off that day's own workouts (re-review 2: a workout moved
 * just this once), in the same change and Undo: the study moves for that date only (Day.at). The weekly plan's study
 * is placed when the plan is saved (docs.ts save).
 */
export function withDayStudy(r: Done, dayOf: DayOf): Done {
  const dr = draft(r.cfg, after(r, dayOf));
  let any = false;
  for (const [d, day] of Object.entries(r.days)) {
    if (!day) continue;
    const at = dayStudy(r.cfg, dow(d), day);
    if (!at) continue;
    const x = dr.day(d);
    if (Object.keys(at).length) x.at = at;
    else delete x.at;
    any = true;
  }
  return any ? combine(r, dr.done({})) : r;
}

/** Skips a weekly block on one day (the row menu's "Skip today"), as a change with an Undo. */
export function skipOn(cfg: Cfg, dayOf: DayOf, d: string, id: string): Done {
  const dr = draft(cfg, dayOf),
    r = dr.day(d);
  (r.skip ??= {})[id] = { to: '' };
  if (r.t) delete r.t[id];
  return dr.done({});
}

export type StudyRefusal = 'not-found' | 'same-day' | 'past' | 'too-far' | 'day-off' | 'not-in-template';
/** Where a study block can go: today to six days on, as for a workout (weekplan.ts moveChoices). */
export interface StudyChoice {
  date: string;
  week: true | StudyRefusal;
  every: true | StudyRefusal;
}
/** The weekly study block with this id on a day, in the plan in effect then. */
const studyOn = (cfg: Cfg, d: string, id: string): Block | undefined =>
  templateOn(cfg, d).find((b) => b.id === id && b.kind === 'study');

/** The days a study block on `from` can move to, today to six days on, and whether each kind of move is allowed. */
export function studyChoices(cfg: Cfg, dayOf: DayOf, from: string, id: string, today: string): StudyChoice[] {
  const weekly = !!studyOn(cfg, from, id);
  return Array.from({ length: 7 }, (_, i) => {
    const date = addD(today, i);
    return {
      date,
      week: !weekly ? 'not-found' : date === from ? 'same-day' : dayOf(date)?.off ? 'day-off' : true,
      every: !weekly ? 'not-in-template' : dow(date) === dow(from) ? 'same-day' : true,
    };
  });
}

/**
 * Moves a study block just this week: the same stored shape as the app's moveStudy (the old day skips it, the new day
 * gets an untimed copy that remembers where it came from), from a day of the last week or the next six, to a day from
 * today to six days on.
 */
export function moveStudyWeek(
  cfg: Cfg,
  dayOf: DayOf,
  o: { from: string; id: string; to: string; today: string },
  newId: () => string = uid,
): Done | Refused<StudyRefusal> {
  const b = studyOn(cfg, o.from, o.id);
  if (!b) return refused('not-found', 'That study block is no longer on this day');
  if (o.to === o.from) return refused('same-day', 'Pick another day');
  if (o.to < o.today) return refused('past', 'Pick today or a later day');
  if (o.to > addD(o.today, 6)) return refused('too-far', 'Pick a day in the next 7 days');
  if (dayOf(o.to)?.off) return refused('day-off', `${dayFull(dow(o.to))} is a day off.`);
  const dr = draft(cfg, dayOf),
    f = dr.day(o.from);
  (f.skip ??= {})[o.id] = { to: o.to };
  if (f.t) delete f.t[o.id];
  const t = dr.day(o.to),
    taken = new Set((t.extra ?? []).map((x) => x.id));
  let id = newId();
  while (taken.has(id)) id = newId();
  (t.extra ??= []).push({
    id,
    label: b.label,
    mins: blockMinutes(b),
    kind: 'study',
    s: '',
    e: '',
    from: o.from,
    src: o.id,
  });
  return dr.done({});
}

/** Moves a weekly study block to another weekday from today on (every week): off its weekday, onto the new one with
 *  the same times. Past days keep the plan they had. */
export function moveStudyEvery(
  cfg: Cfg,
  dayOf: DayOf,
  o: { from: string; id: string; to: string; today: string },
): Done | Refused<string> {
  const b = studyOn(cfg, o.from, o.id);
  if (!b) return refused('not-in-template', 'This one is only on this day, so it can move just this week');
  const fromW = dow(o.from),
    toW = dow(o.to);
  if (fromW === toW) return refused('same-day', 'Pick another day');
  const opts = { today: o.today, dayOf };
  const a = setWeekday(
    cfg,
    fromW,
    templateOn(cfg, fromW)
      .filter((x) => x.id !== o.id)
      .map(asInput),
    opts,
  );
  if (!a.ok) return a;
  // Moved by hand: the person's own from now on (set-up never moves it).
  const { by: _by, ...moved } = asInput(b);
  const c = setWeekday(a.cfg, toW, [...templateOn(a.cfg, toW).map(asInput), moved], {
    ...opts,
    dayOf: after(a, dayOf),
  });
  if (!c.ok) return c;
  return combine(a, c);
}
