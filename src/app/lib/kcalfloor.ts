// Calorie floors (safety step 1, owner, 17 Dec: the recommended option, with its import and wording choices). A target
// typed by hand is held to the nutrition reference's agreed floors, the same everywhere a target can be set:
//   - under 1,200 kcal a day (women) or 1,500 (men, and anyone the plan doesn't say): refused;
//   - from there up to 1,400 / 1,900, the lowest the calculator suggests: asked once, "Use 1,300 anyway?";
//   - 0 stays "no calorie target".
// No health reason and no referral line (owner, 16 Dec): the app changes its own behaviour and says so plainly. A plan
// or backup that already holds a target under the floor keeps it as it is, but it is not in use: Today and Nutrition
// show no calorie target until it is changed.
import type { Settings } from '../../shared/model/types.ts';

type Sex = Settings['sex'];
/** What the health answers add to the floors (app/lib/health.ts kcalRule, 20 Dec; passed in, never read here, as the
 *  day judging reads this file): `add` calories a day on both, and `hold` for "no loss target": the lowest suggested
 *  becomes the floor, with no "use anyway". Left out: the plain floors. */
export interface KcalRule {
  add: number;
  hold: boolean;
}
/** The floor (refused under it) and the check (asked under it) for this sex, with the health answers' rule. */
export function kcalFloor(sex: Sex, r?: KcalRule): { stop: number; check: number } {
  const f = sex === 'female' ? { stop: 1200, check: 1400 } : { stop: 1500, check: 1900 },
    add = r?.add ?? 0,
    check = f.check + add;
  return { stop: r?.hold ? check : f.stop + add, check };
}
export type KcalCheck = 'ok' | 'stop' | 'check';
/** Where a typed target stands: 0 (no target) and anything at or above the check are fine. */
export function kcalCheck(n: number, sex: Sex, r?: KcalRule): KcalCheck {
  if (!(n > 0)) return 'ok';
  const f = kcalFloor(sex, r);
  return n < f.stop ? 'stop' : n < f.check ? 'check' : 'ok';
}
const kc = (n: number): string => Math.round(n).toLocaleString('en-GB');
/** Said when a target is refused. */
export const kcalStopText = (sex: Sex, r?: KcalRule): string =>
  `Slancio won’t set a target under ${kc(kcalFloor(sex, r).stop)} kcal a day.`;
/** Asked when a target is under the lowest suggested: the question, then the button's words. */
export const kcalCheckText = (n: number, sex: Sex, r?: KcalRule): string =>
  `That’s under ${kc(kcalFloor(sex, r).check)}, the lowest Slancio suggests. Use ${kc(n)} anyway?`;
export const kcalUseText = (n: number): string => `Use ${kc(n)}`;
/** The target in use: one under the floor (from an older app, a file or a backup) counts as none. */
export const kcalInUse = (n: number, sex: Sex): number => (kcalCheck(n, sex) === 'stop' ? 0 : n);
/** The Calories row's value for a target under the floor. */
export const kcalNotInUseText = (sex: Sex): string => `Under ${kc(kcalFloor(sex).stop)}: change it to use it`;
