// "No loss target" (20 Dec; kept on 22 Dec when the health answers went): worked out only from what the person has
// already entered, never asked. Under 18 (from Born), or BMI under 18.5 (the calculator's kept height with the latest
// weigh-in, else the weight it kept; or a height and weight being typed): Lose isn't offered, and a typed calorie
// target is held at the lowest suggested (1,400 women / 1,900) with no "use anyway". The plain floors (kcalfloor.ts)
// apply to everyone. Nothing that judges a day imports this file.
import { ageFrom, today as todayNow } from '../../shared/model/dates.ts';
import { cleanAnswers } from '../../shared/model/trainer.ts';
import type { CalcAnswers, Settings } from '../../shared/model/types.ts';
import { liftsNow } from './areas.ts';
import { dated } from './changes/dated.ts';
import { cfg, save } from './docs.ts';
import { weightNow } from './eat.ts';
import { moderateOn } from './foodprefs.ts';
import { kcalCheck, kcalFloor, type KcalRule } from './kcalfloor.ts';

/** BMI for a height in cm and a weight in kg, or null. */
export const bmiFor = (height: number | null | undefined, weight: number | null | undefined): number | null =>
  height && weight && height > 0 && weight > 0 ? weight / (height / 100) ** 2 : null;
/** BMI from the calculator's kept height, with the latest weigh-in when there is one, else the weight it kept. */
const bmiOf = (c: CalcAnswers | undefined, kg?: number | null): number | null =>
  c ? bmiFor(c.height, kg && kg > 0 ? kg : c.weight) : null;

/** No loss target for this person on day `t`: under 18, or BMI under 18.5. `kg`: the latest weigh-in. */
export function noLossOf(p: Pick<Settings, 'born' | 'calc'>, t: string, kg?: number | null): boolean {
  const age = p.born ? ageFrom(p.born, t) : null,
    bmi = bmiOf(p.calc, kg);
  return (age != null && age < 18) || (bmi != null && bmi < 18.5);
}
/** No loss target for the plan now. */
export const noLossNow = (t = todayNow()): boolean => noLossOf(cfg().settings, t, weightNow(t));
/** The floors on a typed target now: held at the lowest suggested under "no loss target". */
export const kcalRuleNow = (t = todayNow()): KcalRule => ({ hold: noLossNow(t) });
/** A calorie target under the held floor while there is no loss target (Born says under 18, or the calculator BMI
 *  under 18.5): it goes up to the floor from today, on opening or after a sync. No target (0) stays none. */
export function floorDue(t = todayNow()): boolean {
  const s = cfg().settings;
  return s.kcal > 0 && noLossNow(t) && kcalCheck(s.kcal, s.sex, { hold: true }) === 'stop';
}
/** Raises it, through the dated setter: the days gone by keep the target they had. Nothing when not due. */
export function raiseFloor(t = todayNow()): void {
  if (!floorDue(t)) return;
  const floor = kcalFloor(cfg().settings.sex, { hold: true }).stop;
  dated(() => {
    cfg().settings.kcal = floor;
  });
  save('cfg');
}
/** No loss target now, or from a height and weight being typed (BMI under 18.5, before anything is kept). */
export const noLossFor = (noLoss: boolean, body?: { height?: number | null; weight?: number | null }): boolean => {
  const b = bmiFor(body?.height, body?.weight);
  return noLoss || (b != null && b < 18.5);
};
type Body = { height?: number | null; weight?: number | null };
/** Whether "Lose fat, build muscle" can be offered (batch O3): while lifting, and not with Moderate protein on, whose
 *  0.8 g per kg (never above 1.3) can't give the 1.6–2.2 g per kg it needs (nutrition research 1.4.4). */
export const recompFor = (lifts: boolean, moderate: boolean): boolean => lifts && !moderate;
/** The same, for the plan now. */
export const recompNow = (): boolean => recompFor(liftsNow(), moderateOn());
/** Your weight's line when its "Lose fat, build muscle" is offered (`recomp`: recompNow) and the training aim is the same
 *  (Tom, 31 Dec); null otherwise. It only says so: nothing is picked for the person. */
export function aimMatchLine(recomp: boolean): string | null {
  const t = cfg().trainer;
  return recomp && cleanAnswers(t ?? {}).aim === 'recomp' && t
    ? 'Lose fat, build muscle matches your training aim.'
    : null;
}
/** The aims offered: no "Lose" under "no loss target"; "Lose fat, build muscle" only when `recomp` (recompFor), and not
 *  under "no loss target" either. */
export const aimsFor = (noLoss: boolean, body?: Body, recomp = false): CalcAnswers['aim'][] =>
  noLossFor(noLoss, body) ? ['keep', 'gain'] : recomp ? ['lose', 'keep', 'gain', 'recomp'] : ['lose', 'keep', 'gain'];
/** Whether an aim is one of those offered now: one that isn't (a kept Lose under "no loss target", or Lose fat, build
 *  muscle once weight training has gone or Moderate protein is on) shows as unchosen and is asked again. */
export const aimOffered = (
  aim: CalcAnswers['aim'] | null | undefined,
  noLoss: boolean,
  body?: Body,
  recomp = false,
): boolean => !!aim && aimsFor(noLoss, body, recomp).includes(aim);
/** The lowest calorie target under "no loss target". */
export const holdFloor = (sex: Settings['sex']): number => kcalFloor(sex, { hold: true }).check;
const kc = (n: number): string => Math.round(n).toLocaleString('en-GB');
/** Lose not offered (with Lose fat, build muscle when it would be otherwise: recompFor), with the lowest target. */
export const noLossText = (floor: number, recomp = false): string =>
  `${recomp ? 'Neither Lose nor Lose fat, build muscle is' : 'Lose isn’t'} offered, and calorie targets stay at ${kc(floor)} kcal or more.`;
