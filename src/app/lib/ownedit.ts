// Phase L4, "Your own" split being edited: a draft kept here (not in the plan) until "Use this split", so a sheet (the
// exercise library, renaming a day) and the page change the same copy, and leaving the page half-way loses nothing
// stored. Drag and drop and the move buttons both go through edit(), which calls the pure changes in ownsplit.ts and
// keeps their refusal as the page's message. What each move did is said for screen readers (`said`).
import { type OwnChange, type OwnSplit, check, cleanOwn, fromSplit } from '../../shared/model/ownsplit.ts';
import type { BuildOpts } from '../../shared/model/splits.ts';
import { SPLITS, type SplitKey, splitForDays } from '../../shared/model/splits.ts';
import { exerciseOf } from '../../shared/model/exerciseplan.ts';
import { inSessionOrder } from '../../shared/model/gymdays.ts';
import { cfg } from './docs.ts';
import { emit } from './events.ts';

export interface OwnDraft {
  own: OwnSplit;
  /** The weekdays the days fall on (0 Sunday to 6 Saturday): as many as there are days (exerciseplan.ts refuses
   *  anything else). */
  weekdays: number[];
  /** The last refusal, in the app's words, or null. */
  problem: string | null;
  /** What the last change did, for screen readers. */
  said: string;
  /** Changed since it was started or last used. */
  dirty: boolean;
}
let draft: OwnDraft | null = null;

/** The usual weekdays for so many days: the prebuilt split's for that many (Monday first), cut to length. */
export function usualDays(n: number): number[] {
  const k = splitForDays(Math.min(6, Math.max(2, n)));
  const w = [...(SPLITS[k]?.weekdays ?? [1, 3, 5])];
  if (n === 1) return [1];
  return w.slice(0, n);
}
/** The split's own days in use, or the usual ones. */
function daysFor(own: OwnSplit): number[] {
  const s = exerciseOf(cfg()).plan?.split;
  if (s?.id === 'own' && s.weekdays.length === own.days.length) return [...s.weekdays];
  return usualDays(own.days.length);
}
/** The draft: "Your own" split as last saved, or one started from the split in use (or the usual one for the workouts
 *  a week). */
export function ownDraft(): OwnDraft {
  if (draft) return draft;
  const p = exerciseOf(cfg()).plan,
    saved = p?.own ? cleanOwn(p.own) : undefined,
    base: SplitKey = p?.split && p.split.id !== 'own' ? p.split.id : splitForDays(cfg().settings.lifts || 3),
    own = saved ?? fromSplit(base, p?.split ?? {});
  draft = { own, weekdays: daysFor(own), problem: null, said: '', dirty: false };
  return draft;
}
/** Starts again from a prebuilt split (the editor's "Start from"). */
export function startOwn(base: SplitKey, o: BuildOpts = {}): void {
  const own = fromSplit(base, o);
  draft = {
    own,
    weekdays: usualDays(own.days.length),
    problem: null,
    said: `Started from ${SPLITS[base].name}`,
    dirty: true,
  };
  emit();
}
/** Applies a change from ownsplit.ts. A refusal is kept as the message and changes nothing. Returns whether it went
 *  through. With a different number of days, the weekdays go back to the usual ones for that many. */
export function editOwn(f: (o: OwnSplit) => OwnChange, said = ''): boolean {
  const d = ownDraft(),
    r = f(d.own);
  if (!r.ok) {
    draft = { ...d, problem: r.problem, said: r.problem };
    emit();
    return false;
  }
  const n = r.own.days.length;
  draft = {
    own: r.own,
    weekdays: n === d.own.days.length ? d.weekdays : usualDays(n),
    problem: null,
    said,
    dirty: true,
  };
  emit();
  return true;
}
/** The weekdays picked, in session order (C5): the cyclic order the days had, so a layout placed round a long run (legs
 *  on Monday, the week starting on Wednesday) isn't undone by picking the same days; else Monday first. */
export function setOwnDays(days: number[]): void {
  const d = ownDraft();
  draft = { ...d, weekdays: inSessionOrder(days, d.weekdays), problem: null, said: '', dirty: true };
  emit();
}
/** What stops the draft being used: an empty day, or the weekdays not matching the days. Null when it can be used. */
export function ownProblem(d: OwnDraft = ownDraft()): string | null {
  const bad = check(d.own);
  if (bad) return bad;
  const n = d.own.days.length;
  return d.weekdays.length === n ? null : `Pick ${n} different ${n === 1 ? 'day' : 'days'}.`;
}
/** Shows a message on the page (a refusal from saving). */
export function ownSay(problem: string): void {
  draft = { ...ownDraft(), problem, said: problem };
  emit();
}
/** Forgets the draft: the next look starts from the plan again. */
export function dropOwn(): void {
  draft = null;
  emit();
}
/** Puts an earlier draft back (Undo after "Start from"). */
export function restoreOwn(prev: OwnDraft): void {
  draft = prev;
  emit();
}
