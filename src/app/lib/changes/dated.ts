// Phase I: every change to the plan applies from today (the owner's rule: the past never changes). The app's own plan
// changes edit the plan in place; dated() wraps them so the plan's history (shared/model/history.ts) records what the
// dated parts were before today. Phase I's own changes are pure and hand back a whole new plan (Done); commit() stores
// one and returns its Undo.
import { clone, earlier, today } from '../../../shared/model/dates.ts';
import { cleanSetup } from '../../../shared/model/validate.ts';
import { ledgerJudge } from '../dated.ts';
import { allDays, cfg, onCompact, putDay, putPlan, readDay } from '../docs.ts';
import { compactHistory, type Judge, MAX_HISTORY_BYTES, overBudget, withHistory } from '../history.ts';
import { exerciseJudge } from '../../../shared/model/exerciseplan.ts';
import { longestFor, ticksOn } from '../exercise.ts';
import { applyPatch, type Done, type Patch, patchDays, stateKey } from '../planchange.ts';

/** The history's budget when a plan is too large to save (sync.ts): a third of the usual, tried once. */
const TIGHT_BYTES = Math.round(MAX_HISTORY_BYTES / 3);
/** Before a plan change: when the history is past its budget, its oldest changes are compacted (and saved) first, with
 *  every past day's and week's results frozen as they are judged now, so nothing anyone sees changes. It must come
 *  before the change, never after: an Undo checks the history. Only the history changes, and the plan stays the same
 *  object, so a change that took the plan before this still edits the plan that is saved (review, 28 Dec). `tight`:
 *  down to a third of the budget, for a plan too large to save. */
export function compactIfDue(t = today(), tight = false): void {
  const c = cfg();
  if (!overBudget(c, tight ? TIGHT_BYTES : undefined)) return;
  const first = allDays()[0] ?? '',
    start = c.settings.start || '',
    from = first && start ? earlier(first, start) : first || start || t,
    next = compactHistory(c, judgeFor(t), { from, today: t, ...(tight ? { target: TIGHT_BYTES * 0.6 } : {}) });
  if (next !== c) putPlan(Object.assign(c, { history: (next as { history?: unknown }).history }));
}
// A plan combined with another device's carries that device's history and today's change: compacted then too, and
// harder once before a plan too large to save is given up.
onCompact((tight) => compactIfDue(today(), tight));
/** How compaction judges past days: the app's date-aware readers, and what each day read from the exercise plan
 *  (Phase L4, r1 #4), so freezing never rewrites past cardio sessions, easier weeks or the split. */
export function judgeFor(t: string): Judge {
  return { ...ledgerJudge(t), exercise: exerciseJudge(cfg(), longestFor, ticksOn) };
}

/** Runs a change that edits the plan in place, then dates it from today in the plan's history. The caller saves. */
export function dated(change: () => void): void {
  // A first run's set-up flow (15 Dec): the plan is being made, not changed, and nothing can be logged until it is done,
  // so its answers apply from the plan's start (a target answered on a Wednesday counts on Monday too).
  // Only while nothing is logged (a second phone could, in theory, have logged a day before the flag reached it).
  if (cleanSetup(cfg().settings.setup).flow && !allDays().length) {
    change();
    return;
  }
  compactIfDue();
  const before = clone(cfg());
  change();
  withHistory(before, cfg(), today());
}

/** Whether a patch puts back anything of the plan (not only days). */
const touchesPlan = (p: Patch): boolean =>
  !!(p.schedule || p.lifts != null || p.pilates != null || p.settings || 'history' in p);

/**
 * Stores a Phase I change: the new plan when it changed, and each day it changed (a day it emptied loses its record).
 * Returns its Undo, which puts things back only if nothing it would put back has changed since (another tap, or a
 * merge from another phone); otherwise it says so and changes nothing.
 */
export function commit(r: Done): () => string | undefined {
  if (r.touches.cfg) putPlan(r.cfg);
  for (const d of r.touches.days) putDay(d, r.days[d] ?? null);
  const key = stateKey(cfg(), readDay, r.undo);
  return () => {
    if (stateKey(cfg(), readDay, r.undo) !== key) return "It has changed since, so it wasn't put back";
    if (touchesPlan(r.undo)) putPlan(applyPatch(cfg(), r.undo));
    for (const [d, v] of Object.entries(patchDays(r.undo))) putDay(d, v);
    return undefined;
  };
}
