// "Recalculate with today's weight" (backlog batch 2, 23 Dec; nutrition audit 3.1, "proposed, not applied"): when the
// latest weekly weight average is 2 kg or more from the weight the calorie calculator kept, the Nutrition tab offers
// what the calculator gives with it, "Use it" or "Keep mine". Nothing changes without a tap. The sum is the
// calculator's own, from its kept answers (setup.ts), so the floors and the no-loss-target rules stay as they are; it
// needs Born, and is for adults only, as the calculator is. Only with Track macros (where the targets are), and not
// with Hide numbers.
// "Use it" changes only what the offer names: calories (when counted) and protein; carbs, fat and fibre stay.
// "Keep mine" is kept in the coach's store (`recalc`: "<date>:<kg>"), so the offer comes back only once the weight has
// moved another 2 kg from there.
import { ageFrom } from '../../shared/model/dates.ts';
import { storedCoach } from './coaching.ts';
import { cfg } from './docs.ts';
import { weightNow } from './eat.ts';
import { liftsNow } from './flow.ts';
import { answers } from './coaching.ts';
import { moderateOn } from './foodprefs.ts';
import { numbersHidden } from './hidenumbers.ts';
import { noLossNow } from './noloss.ts';

import { bodyOf, keptOf, suggestTargets, type Used } from './setup.ts';
import { showsTargets } from './foodlog.ts';

/** How far the weight moves before the offer comes, in kg. */
export const RECALC_KG = 2;
/** The coach store's key for "Keep mine". */
export const RECALC_KEY = 'recalc';
/** The value "Keep mine" stores: the day, then the weight it was tapped at (the later of two phones' wins). */
export const keptValue = (t: string, kg: number): string => `${t}:${kg}`;
const keptAt = (): number | null => {
  const v = storedCoach().store.dismissed[RECALC_KEY],
    kg = v ? Number(v.split(':')[1]) : Number.NaN;
  return Number.isFinite(kg) ? kg : null;
};

/** What the calculator gives with the weight now on day `t` (today), with the weight, or null when there's no offer. */
export function recalcOffer(t: string): (Used & { kg: number }) | null {
  const s = cfg().settings,
    k = s.calc,
    kg = weightNow(t);
  if (!k || kg == null || !s.born || !s.sex || !showsTargets(s.track) || numbersHidden()) return null;
  // A kept pace the calculator no longer offers ("Faster" once experienced, CalcParts.tsx paceItems): it would ask
  // the pace again, so there is nothing to offer here.
  if (k.pace === 'faster' && answers()?.level === 'experienced') return null;
  if (Math.abs(kg - k.weight) < RECALC_KG) return null;
  const was = keptAt();
  if (was !== null && Math.abs(kg - was) < RECALC_KG) return null;
  const age = ageFrom(s.born, t);
  if (age < 18) return null;
  // No loss target (noloss.ts: under 18, or BMI under 18.5 with this weight): nothing under 1,400 / 1,900, and no
  // Lose, as in the calculator.
  const body = { ...bodyOf(k, s.sex, kg), age, lifts: liftsNow(), hold: noLossNow(t), moderate: moderateOn() },
    r = suggestTargets(body);
  if (!r) return null;
  if ((!s.track.kcal || r.kcal === s.kcal) && r.protein === s.protein) return null;
  return {
    kcal: r.kcal,
    protein: r.protein,
    carbs: r.carbs,
    fat: r.fat,
    fibre: r.fibre,
    kept: keptOf(body, undefined, s.born),
    kg,
  };
}
