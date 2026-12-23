// The health answers went on 22 Dec (owner: choices are the person's to make, not the app's to prompt). What they held
// back lifts from today: the one thing they left stored in a plan that can be lifted is the cardio plan's "nothing
// hard suggested" (easyOnly), taken off through the dated cardio setter on opening, so the days gone by keep their
// easy weeks. A split cleared, a goal removed or tracking switched off are left as they are: the person sets them
// again if they want them. To be removed with the stored answers in a later release.
import { exerciseOf } from '../../shared/model/exerciseplan.ts';
import { saveCardio } from './changes/exercise.ts';
import { cfg } from './docs.ts';

/** Whether the plan still has a cardio plan with nothing hard suggested. */
export function liftDue(): boolean {
  const { plan, readOnly } = exerciseOf(cfg());
  return !readOnly && plan?.cardio?.easyOnly === true;
}
/** Lifts it from day `t` (dated: days gone by keep it). */
export function liftGates(t: string): void {
  if (!liftDue()) return;
  const cur = exerciseOf(cfg()).plan?.cardio;
  if (!cur) return;
  const { easyOnly: _e, ...next } = cur;
  saveCardio(next, t);
}
