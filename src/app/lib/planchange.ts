// Phase I: what a "Plan your week" change hands back. Every change in weekplan.ts and mealweek.ts is pure: it takes
// the plan and a way to read days, works on copies, and never changes what it was given. The caller stores the new
// plan and days, and keeps `undo` for the Undo button. The shapes stored are the app's own (Cfg, Day); nothing new.
import { clone } from '../../shared/model/dates.ts';
import type { Block, Cfg, Day, MealOpt, Slot } from '../../shared/model/types.ts';
import { type DatedCfg, stable, withHistory } from './history.ts';

/** Reads a stored day. The app's readDay fits; a day with no record may come back as undefined or as {}. */
export type DayOf = (d: string) => Day | undefined;

/** The parts of the plan and the days a change touched, as whole values to put back. Null means the part (or the day's
 *  record) was not there before, so putting it back removes it. */
export interface Patch {
  schedule?: Partial<Record<number, Block[] | null>>;
  picks?: Partial<Record<number, Partial<Record<Slot, string>> | null>>;
  meals?: Partial<Record<Slot, MealOpt[] | null>>;
  lifts?: number;
  pilates?: number;
  /** The plan's dated history (history.ts), whole; null when there was none. */
  history?: unknown;
  /** Other settings the change made (meal ideas' preferences, say), whole values by key. */
  settings?: Record<string, unknown>;
  days?: Record<string, Day | null>;
  /** Days the change didn't alter but that an Undo would affect (the days a weekday template change reaches): if any
   *  has changed since, the Undo is refused. Checked by stateKey; nothing is written to them. */
  guard?: string[];
}

/** What a change touched: whether the plan ("cfg") must be saved, and which days. */
export interface Touches {
  cfg: boolean;
  days: string[];
}
/** A change that went through: the new plan (a fresh copy, even when unchanged), the new days (null = remove the
 *  record), what it touched, and the patch that undoes it. */
export interface Done {
  ok: true;
  cfg: Cfg;
  days: Record<string, Day | null>;
  touches: Touches;
  undo: Patch;
}
/** A change that was refused, with a code the UI can branch on and a short sentence it can show. */
export interface Refused<R extends string> {
  ok: false;
  reason: R;
  problem: string;
}
export const refused = <R extends string>(reason: R, problem: string): Refused<R> => ({ ok: false, reason, problem });

const empty = (d: Day | undefined | null): boolean => !d || Object.keys(d).length === 0;

/** Puts a patch on a plan: returns a new plan with those parts replaced (or removed, for null). The plan given is not
 *  changed. */
export function applyPatch(cfg: Cfg, p: Patch): Cfg {
  const next = clone(cfg);
  for (const [w, list] of Object.entries(p.schedule ?? {})) {
    if (list) next.schedule[Number(w)] = clone(list);
    else if (list === null) delete next.schedule[Number(w)];
  }
  for (const [w, row] of Object.entries(p.picks ?? {})) {
    if (row) next.picks[Number(w)] = clone(row);
    else if (row === null) delete next.picks[Number(w)];
  }
  for (const [s, list] of Object.entries(p.meals ?? {})) {
    if (list) next.meals[s as Slot] = clone(list);
    else if (list === null) delete (next.meals as Partial<Record<Slot, MealOpt[]>>)[s as Slot];
  }
  if (p.lifts != null) next.settings.lifts = p.lifts;
  if (p.pilates != null) next.settings.pilates = p.pilates;
  const st = next.settings as unknown as Record<string, unknown>;
  for (const [k, v] of Object.entries(p.settings ?? {})) {
    if (v === null) delete st[k];
    else st[k] = clone(v);
  }
  if (p.history !== undefined) {
    if (p.history === null) delete (next as DatedCfg).history;
    else (next as DatedCfg).history = clone(p.history);
  }
  return next;
}
/** The days a patch puts in place (null = remove the record), as fresh copies. */
export const patchDays = (p: Patch): Record<string, Day | null> =>
  Object.fromEntries(Object.entries(p.days ?? {}).map(([d, v]) => [d, v ? clone(v) : null]));

/**
 * The current state of exactly the parts an Undo would put back, as text. Keep it right after storing a change; when
 * Undo is tapped, put the patch back only if it is still the same. Otherwise a later change (another tap, or a merge
 * from another device) would be undone too, so say "It has changed since" instead, as actions.ts guarded() does. This
 * check is required, not optional.
 */
export function stateKey(cfg: Cfg, dayOf: DayOf, undo: Patch): string {
  const pick = <T>(rec: Partial<Record<string | number, T>>, keys: string[]): unknown[] =>
    keys.sort().map((k) => [k, rec[k] ?? null]);
  return stable([
    pick(cfg.schedule, Object.keys(undo.schedule ?? {})),
    pick(cfg.picks, Object.keys(undo.picks ?? {})),
    pick(cfg.meals, Object.keys(undo.meals ?? {})),
    undo.lifts != null ? cfg.settings.lifts : null,
    undo.pilates != null ? cfg.settings.pilates : null,
    'history' in undo ? ((cfg as DatedCfg).history ?? null) : null,
    Object.keys(undo.settings ?? {})
      .sort()
      .map((k) => [k, (cfg.settings as unknown as Record<string, unknown>)[k] ?? null]),
    [...Object.keys(undo.days ?? {}), ...(undo.guard ?? [])].sort().map((d) => {
      const v = dayOf(d);
      return [d, empty(v) ? null : v];
    }),
  ]);
}

/**
 * Two changes made one after the other (the second worked out on the first's result) as one change with one Undo:
 * for example adding a workout day and then raising the workouts a week. The Undo puts back what was there before the
 * first.
 */
export function combine(first: Done, second: Done): Done {
  const a = first.undo,
    b = second.undo,
    undo: Patch = {};
  if (a.schedule || b.schedule) undo.schedule = { ...b.schedule, ...a.schedule };
  if (a.picks || b.picks) undo.picks = { ...b.picks, ...a.picks };
  if (a.meals || b.meals) undo.meals = { ...b.meals, ...a.meals };
  const lifts = a.lifts ?? b.lifts,
    pilates = a.pilates ?? b.pilates;
  if (lifts != null) undo.lifts = lifts;
  if (pilates != null) undo.pilates = pilates;
  if ('history' in a || 'history' in b) undo.history = 'history' in a ? a.history : b.history;
  if (a.settings || b.settings) undo.settings = { ...b.settings, ...a.settings };
  if (a.days || b.days) undo.days = { ...b.days, ...a.days };
  if (a.guard || b.guard) undo.guard = [...new Set([...(a.guard ?? []), ...(b.guard ?? [])])].sort();
  const days = { ...first.days, ...second.days };
  return {
    ok: true,
    cfg: second.cfg,
    days,
    touches: { cfg: first.touches.cfg || second.touches.cfg, days: Object.keys(days).sort() },
    undo,
  };
}

/** Drops empty containers a change may leave behind (an empty skip list, no extras), so a day keeps the same shape it
 *  would have had if nothing had been added. */
function tidy(d: Day): Day {
  for (const k of ['skip', 'pick', 'meals', 'hab', 'habn'] as const) {
    const v = d[k];
    if (v && !Object.keys(v).length) delete d[k];
  }
  for (const k of ['extra', 'food'] as const) if (d[k] && !d[k]?.length) delete d[k];
  return d;
}

/** A working copy for one change. Each part is copied, and its old value (or null, if it wasn't there) kept for Undo,
 *  the first time it is asked for. With `today`, a change to the plan is dated: it applies from today, and the plan's
 *  history (history.ts) records what it was before. Used only inside this phase's change functions. */
export function draft(cfg: Cfg, dayOf: DayOf, today?: string) {
  const next = clone(cfg),
    undo: Patch = {},
    days: Record<string, Day> = {};
  let cfgTouched = false;
  return {
    cfg: next,
    /** The weekday's template, to change in place. */
    schedule(w: number): Block[] {
      cfgTouched = true;
      if (!undo.schedule || !(w in undo.schedule)) {
        const was = cfg.schedule[w];
        (undo.schedule ??= {})[w] = was ? clone(was) : null;
      }
      next.schedule[w] ??= [];
      return next.schedule[w];
    },
    /** The weekday's planned meals, to change in place. */
    picks(w: number): Partial<Record<Slot, string>> {
      cfgTouched = true;
      if (!undo.picks || !(w in undo.picks)) {
        const was = cfg.picks[w];
        (undo.picks ??= {})[w] = was ? clone(was) : null;
      }
      next.picks[w] ??= {};
      return next.picks[w];
    },
    /** A slot's meal options, to change in place. */
    meals(s: Slot): MealOpt[] {
      cfgTouched = true;
      if (!undo.meals || !(s in undo.meals)) {
        const was = cfg.meals[s] as MealOpt[] | undefined;
        (undo.meals ??= {})[s] = was ? clone(was) : null;
      }
      next.meals[s] ??= [];
      return next.meals[s];
    },
    target(k: 'lifts' | 'pilates', v: number): void {
      cfgTouched = true;
      if (undo[k] == null) undo[k] = cfg.settings[k];
      next.settings[k] = v;
    },
    /** Any other setting, whole, by key. */
    setting(k: string, v: unknown): void {
      cfgTouched = true;
      const st = next.settings as unknown as Record<string, unknown>;
      if (!undo.settings || !(k in undo.settings))
        (undo.settings ??= {})[k] = clone((cfg.settings as unknown as Record<string, unknown>)[k] ?? null);
      st[k] = v;
    },
    /** Days an Undo would affect without the change writing them (see Patch.guard). */
    guard(ds: string[]): void {
      undo.guard = [...new Set([...(undo.guard ?? []), ...ds])].sort();
    },
    /** The stored day as it was before this change, whatever the draft has done to it since. */
    before(d: string): Day {
      return dayOf(d) ?? {};
    },
    /** A day as the change has left it so far, to read (without marking it changed). */
    peek(d: string): Day {
      return days[d] ?? dayOf(d) ?? {};
    },
    /** A day, to change in place. */
    day(d: string): Day {
      if (!(d in days)) {
        const was = dayOf(d);
        (undo.days ??= {})[d] = empty(was) ? null : clone(was as Day);
        days[d] = empty(was) ? {} : clone(was as Day);
      }
      return days[d] as Day;
    },
    /** Finishes the change. */
    done<T extends object>(extra: T): Done & T {
      const out: Record<string, Day | null> = {};
      for (const [d, v] of Object.entries(days)) out[d] = empty(tidy(v)) ? null : v;
      // A dated change: the plan's history records what the dated parts were before, from today.
      if (cfgTouched && today) {
        const was = (cfg as DatedCfg).history;
        withHistory(cfg, next, today);
        if (stable((next as DatedCfg).history ?? null) !== stable(was ?? null))
          undo.history = was === undefined ? null : clone(was);
      }
      if (undo.guard) undo.guard = undo.guard.filter((d) => !(d in out));
      if (undo.guard && !undo.guard.length) delete undo.guard;
      return {
        ok: true,
        cfg: next,
        days: out,
        touches: { cfg: cfgTouched, days: Object.keys(out).sort() },
        undo,
        ...extra,
      };
    },
  };
}
