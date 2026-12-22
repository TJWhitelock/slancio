// Race plans 6a, C (Q8; review): the race sheet's add, for either editor (the own split's draft or Settings ›
// Workouts): a leg exercise added in the last three weeks to a race, Add after the race or Add now.
import { addExercise, library } from '../../shared/model/ownsplit.ts';
import * as A from './actions.ts';
import { cfg } from './docs.ts';
import { editOwn, ownDraft } from './ownedit.ts';
import { closeSheet, fail, type Sheet } from './ui.ts';

export type RaceAdd = Extract<Sheet, { k: 'raceAdd' }>;
/** What the race sheet adds, for either editor: the exercise's name, and the add itself ("after the race" remembered
 *  on the goal as `<workout>:<exercise>`). Null when it's gone. */
export function raceTarget(
  sh: RaceAdd,
): { name: string; add: (after: boolean) => boolean; problem: () => string } | null {
  if ('workout' in sh) {
    // Settings › Workouts: the exercise is in the workout already; saving puts the edit in.
    const e = cfg().workouts[sh.workout]?.items[sh.i];
    if (!e) return null;
    return {
      name: sh.edit.n.trim() || e.n,
      add: (after) => {
        if (after && !A.addAfterRace(sh.workout, e.id)) return false;
        A.saveExercise(sh.i, sh.edit, sh.workout);
        return true;
      },
      problem: () => 'That can’t be done.',
    };
  }
  const own = ownDraft().own,
    d = own.days.find((x) => x.key === sh.day),
    x = library(own.place).find((e) => e.id === sh.id);
  if (!d || !x) return null;
  return {
    name: x.n,
    add: (after) =>
      editOwn((o) => addExercise(o, sh.day, sh.id, sh.at), `${x.n} added to ${d.name}`) &&
      (!after || A.addAfterRace(sh.day, sh.id)),
    problem: () => ownDraft().problem ?? 'That can’t be done.',
  };
}
/** The race sheet's choice: Add after the race (`after`) or Add now. Closes the sheet, or shows why it can't. */
export function raceAddChoose(sh: RaceAdd, after: boolean): boolean {
  const t = raceTarget(sh);
  if (!t) return false;
  if (t.add(after)) {
    closeSheet();
    return true;
  }
  fail(t.problem());
  return false;
}
