// Phase I, meals as ideas, on this phone: the ideas chosen for today to six days on (with their shuffles and "Eating
// out") are kept here (storage IDEAS), not in the account: an idea is only a suggestion and nothing is logged until the
// person says what they had. The logic is in mealweek.ts; this reads and keeps its state.
import { addD, today } from '../../shared/model/dates.ts';
import type { DaySlot } from '../../shared/model/types.ts';
import { cfg, readDay } from './docs.ts';
import { emit } from './events.ts';
import {
  type Choices,
  chooseIdeas,
  type IdeaPrefs,
  loadChoices,
  loadIdeaPrefs,
  mealRow,
  resetChoices,
} from './mealweek.ts';
import { IDEAS, lsGet, lsPut } from './storage.ts';

const EMPTY: Choices = { v: 4, days: {} };
/** What is kept, or null when it is a newer version this app can't read (then it is never written over). */
function stored(t: string): { st: Choices; writable: boolean } {
  let raw: unknown = null;
  try {
    raw = JSON.parse(lsGet(IDEAS) ?? 'null');
  } catch {
    raw = null;
  }
  const st = loadChoices(raw, t);
  return st ? { st, writable: true } : { st: EMPTY, writable: raw == null };
}
function keep(st: Choices, writable: boolean): void {
  if (writable) lsPut(IDEAS, JSON.stringify(st));
}

/** The meal preferences (with old planned meals as pins until they are saved). */
export const ideaPrefs = (): IdeaPrefs => loadIdeaPrefs(cfg()).prefs;

/**
 * The ideas for the next seven days, each chosen once and then kept: call it once when drawing meal rows (Today, Eat,
 * the week of ideas) and pass what it returns to mealRow. A meal with no idea yet gets one; one stored never changes,
 * so a shuffle or a log on one day never changes another.
 */
export function mealIdeas(): { prefs: IdeaPrefs; st: Choices } {
  const t = today(),
    prefs = ideaPrefs(),
    { st, writable } = stored(t),
    next = chooseIdeas(cfg(), prefs, readDay, st, t);
  if (JSON.stringify(next) !== JSON.stringify(st)) keep(next, writable);
  return { prefs, st: next };
}
/** A recipe added to a meal before the food rework (22 Dec), as its idea, or null: read from what is kept, choosing
 *  nothing and writing nothing. Only today to six days on (older choices have aged out). */
export function addedRecipe(d: string, slot: DaySlot) {
  const t = today();
  // The morning and evening snacks (eating times, 22 Dec) came after Add to a day went: none was ever added to them.
  if (d < t || d > addD(t, 6) || slot === 'amsnack' || slot === 'evesnack') return null;
  const r = mealRow(cfg(), ideaPrefs(), readDay, d, slot, stored(t).st);
  return r.idea?.rec ? r.idea : null;
}
/** After the meal preferences change: the ideas are chosen again under them, from today (eating out is kept). */
export function freshIdeas(): void {
  const { st, writable } = stored(today());
  keep(resetChoices(st, today()), writable);
  mealIdeas();
  emit();
}
