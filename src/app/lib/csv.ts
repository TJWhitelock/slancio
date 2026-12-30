// Spreadsheet (CSV) files of what has been logged: lifts, weigh-ins, measurements, study, food, habits and cardio.
// Pure reads of the store.
// Dates are written YYYY-MM-DD so spreadsheets sort them; text that a spreadsheet could run as a formula is defused.
import { ALL_SLOTS, CLASS_ID } from '../../shared/model/defaults.ts';
import { allDays, body, cfg, readDay } from './docs.ts';
import { MEAS_KEYS } from '../../shared/model/types.ts';
import { knownExercises } from './exercises.ts';
import { classNoun } from './plan.ts';
import { habitLabel, isFrozen, planOn, plannedTimes, trackingOn } from './dated.ts';
import { slotNameOn } from './eats.ts';
import { dow, wkStart } from '../../shared/model/dates.ts';
import { habitDone } from './habits.ts';
import { cardioWeekOf } from './exercise.ts';
import { actName } from './cardiowords.ts';
import { distIn, unitsNow } from './units.ts';

type Cell = string | number | null | undefined;

/** One cell. Text starting with = + - @ or a tab or return gets a leading apostrophe, so a spreadsheet shows it as
 *  text instead of running it; quotes, commas and new lines are quoted. Numbers are written as they are. */
export function cell(v: Cell): string {
  if (v == null) return '';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
  let t = v;
  if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
  return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}
/** Rows to a file, with Windows line endings, and a byte-order mark so Excel reads accents and curly quotes as UTF-8. */
export const BOM = '\uFEFF';
export const toCsv = (rows: Cell[][]): string => `${BOM}${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;

/** Every set logged: date, workout, exercise, set number, weight and reps (or seconds for timed exercises). */
export function liftsCsv(): string {
  const names = knownExercises(),
    W = cfg().workouts,
    rows: Cell[][] = [['date', 'workout', 'exercise', 'set', 'weight_kg', 'reps', 'seconds']];
  for (const d of allDays()) {
    const g = readDay(d).gym;
    if (!g?.choice || g.choice === 'none') continue;
    const workout = g.choice === CLASS_ID ? classNoun() : (W[g.choice]?.name ?? g.choice);
    for (const [id, sets] of Object.entries(g.sets ?? {})) {
      const ex = names.get(id);
      sets.forEach((s, i) => {
        if (s.r == null && s.w == null) return;
        rows.push([
          d,
          workout,
          ex?.n ?? id,
          i + 1,
          s.w ?? null,
          ex?.u === 'sec' ? null : s.r,
          ex?.u === 'sec' ? s.r : null,
        ]);
      });
    }
  }
  return toCsv(rows);
}

/** Every weigh-in. */
export function weighCsv(): string {
  const rows: Cell[][] = [['date', 'weight_kg']];
  for (const d of allDays()) {
    const r = readDay(d);
    if (r.w != null) rows.push([d, r.w]);
  }
  return toCsv(rows);
}

/** Every set of body measurements (batch F), in cm, oldest first: a place not measured that day is left blank. */
export function measuresCsv(): string {
  const rows: Cell[][] = [['date', 'waist_cm', 'hips_cm', 'chest_cm', 'upper_arm_cm', 'thigh_cm']];
  for (const m of body().meas) rows.push([m.d, ...MEAS_KEYS.map((k) => m[k])]);
  return toCsv(rows);
}

/** Every piece of study done: ticked study blocks and extra study marked done, with the times they were planned
 *  for. A ticked block's planned times come from the template the day had (dated), so they're left blank if the
 *  block has been renamed since, and on a day frozen into the ledger, which keeps no template (review, 30 Dec). */
export function studyCsv(): string {
  const rows: Cell[][] = [['date', 'planned_start', 'planned_end', 'what', 'minutes', 'subject']];
  for (const d of allDays()) {
    const r = readDay(d),
      planned = new Map((isFrozen(d) ? [] : (planOn(d).schedule[dow(d)] ?? [])).map((b) => [b.id, b])),
      // Just the days (Plan by, 26 Dec): study had no planned time, so the columns stay blank.
      times = plannedTimes(d);
    for (const [id, t] of Object.entries(r.t ?? {}))
      if (t.k === 'study' && t.m > 0) {
        const b = planned.get(id),
          same = b && b.label === t.l;
        rows.push([d, same && times ? b.s : '', same && times ? b.e : '', t.l, t.m, t.sub ?? '']);
      }
    for (const e of r.extra ?? [])
      if (e.done && e.kind === 'study' && e.mins > 0)
        rows.push([d, times ? e.s : '', times ? e.e : '', e.label, e.mins, e.sub ?? '']);
  }
  return toCsv(rows);
}

/** Every meal ticked or logged, quick adds and the day’s totals. Calories only where they were shown in the app:
 *  each day follows the setting it had then (Phase I), so the column is there when any day (or today) showed them, and
 *  a day that didn't leaves it blank. */
export function foodCsv(): string {
  const out: { d: string; r: Cell[]; k: Cell }[] = [];
  const row = (d: string, meal: string, food: string, p: Cell, c: Cell, f: Cell, fi: Cell, k: Cell): void => {
    out.push({ d, r: [d, meal, food, p, c, f, fi], k });
  };
  for (const d of allDays()) {
    const r = readDay(d);
    // Every meal the day holds (eating times, 22 Dec: up to six), named as that day names it (its eating times, and
    // any snack logged before switching down), not by what else was logged.
    const had = ALL_SLOTS.filter((s) => r.meals?.[s]?.done);
    for (const s of had) {
      const m = r.meals?.[s];
      // Logged without numbers: blank, not zero.
      if (m?.done) row(d, slotNameOn(s, d), m.n, m.nomac ? null : m.p, m.c, m.f, m.fi, m.nomac ? null : m.kcal);
    }
    // Food added with no meal (the + sheet's or the card's Add food).
    for (const x of r.food ?? []) row(d, 'Other', x.n, x.p, null, null, null, x.kcal);
    const t = r.mfp;
    if (t && (t.kcal != null || t.p != null)) row(d, 'Day’s totals', 'Day total', t.p, t.c, t.f, t.fi, t.kcal);
  }
  const on = new Map<string, boolean>();
  const kcalOn = (d: string): boolean => {
    let v = on.get(d);
    if (v === undefined) on.set(d, (v = trackingOn(d).kcal));
    return v;
  };
  const kcal = cfg().settings.track.kcal || out.some((x) => kcalOn(x.d));
  const head: Cell[] = ['date', 'meal', 'food', 'protein_g', 'carbs_g', 'fat_g', 'fibre_g'];
  return toCsv([kcal ? [...head, 'kcal'] : head, ...out.map((x) => (kcal ? [...x.r, kcalOn(x.d) ? x.k : null] : x.r))]);
}

/** Every habit logged (final review S5): date, habit, done (yes or no) and the amount for a counted or timed one. Each
 *  habit by the name it had that day (dated.ts habitLabel), so a renamed habit keeps its name on the days before. A
 *  frozen day's plan is no longer kept, so a counted habit there has no goal to judge done by: left blank. */
export function habitsCsv(): string {
  const rows: Cell[][] = [['date', 'habit', 'done', 'amount']];
  for (const d of allDays()) {
    const r = readDay(d),
      plan = isFrozen(d) ? [] : planOn(d).habits,
      // In the order the day lists its habits (a frozen day: as the plan lists them now).
      order = (plan.length ? plan : cfg().habits).map((h) => h.k),
      at = (k: string): number => (order.includes(k) ? order.indexOf(k) : order.length),
      keys = [...new Set([...Object.keys(r.hab ?? {}), ...Object.keys(r.habn ?? {})])].sort((a, b) => at(a) - at(b));
    for (const k of keys) {
      const n = r.habn?.[k],
        ticked = r.hab?.[k];
      if (!ticked && !(n != null && n > 0)) continue;
      const name = habitLabel(d, k);
      if (name == null) continue;
      const h = plan.find((x) => x.k === k),
        done = h ? habitDone(h, r) : n == null ? !!ticked : null;
      rows.push([d, name, done == null ? '' : done ? 'yes' : 'no', n ?? null]);
    }
  }
  return toCsv(rows);
}

/** Every cardio session logged (final review S5): date, activity, minutes, and the distance in the person's units
 *  (metres for a swim or row), with what a session logged as a swap ("Do it as…") was planned as. */
export function cardioCsv(): string {
  const mi = unitsNow().d === 'mi',
    rows: Cell[][] = [['date', 'activity', 'minutes', 'distance', 'unit', 'instead_of']],
    weeks = new Map<string, ReturnType<typeof cardioWeekOf>>();
  const plannedOn = (d: string) => {
    const mon = wkStart(d);
    if (!weeks.has(mon)) weeks.set(mon, cardioWeekOf(mon));
    return (weeks.get(mon)?.sessions ?? []).filter((s) => s.date === d);
  };
  for (const d of allDays()) {
    const logs = readDay(d).cardio ?? [];
    if (!logs.length) continue;
    const planned = plannedOn(d);
    for (const l of logs) {
      const metres = l.act === 'swim' || l.act === 'row',
        p = planned.find((s) => s.id === l.id),
        // Its planned session, when it was logged as the same activity (as History reads it).
        same = p && p.act === l.act ? p : undefined,
        dist = l.km == null ? null : metres ? Math.round(l.km * 1000) : distIn(l.km);
      rows.push([
        d,
        // F4, L4: something else logged by the name it was given. G1: a run/walk session logged is Run/walk, and its
        // walking stage Brisk walk, as History says them.
        l.name ?? (same?.walkStage ? 'Brisk walk' : same?.rw && l.act === 'run' ? 'Run/walk' : actName(l.act)),
        l.mins ?? null,
        dist,
        dist == null ? '' : metres ? 'm' : mi ? 'mi' : 'km',
        p && p.act !== l.act ? actName(p.act) : '',
      ]);
    }
  }
  return toCsv(rows);
}
