// Tests written for the old run question ("How long can you run without stopping", and "Running regularly for" for
// 30 minutes or more), in design B's answers (experience.ts): a run/walk answer is a beginner's (New), and 30 minutes
// or more for under 3 months, 3–12 months or a year or more is a new runner's, a regular's or an experienced runner's,
// running now. Made-up answers only.
import type { CardioPlan } from '../src/shared/model/cardio.ts';
import { type Exp, expLevel, withRunExp } from '../src/shared/model/experience.ts';
import type { RunAnswer } from '../src/shared/model/runwalk.ts';

export function runExp(ans: RunAnswer | '10', rf?: 'lt3' | '3to12' | '1y' | null): Exp {
  const today: RunAnswer = ans === '10' ? '5' : ans;
  if (today !== '30') return { hist: 'beginner', now: null, brk: null, today };
  if (rf === '3to12') return { hist: 'regular', now: 'yes', brk: null, today };
  if (rf === '1y') return { hist: 'lots', now: 'yes', brk: null, today };
  if (rf === 'lt3') return { hist: 'new', now: null, brk: null, today };
  return { hist: null, now: null, brk: null, today };
}
/** A ride's, swim's or row's old minutes answer in design B's: under 30 (New), or 30 or more for the follow-up. */
export function actExp(ans: '5' | '10' | '20' | '30', rf?: 'lt3' | '3to12' | '1y' | null): Exp {
  if (ans !== '30') return { hist: 'beginner', now: null, brk: null, today: 'under' };
  if (rf === 'lt3') return { hist: 'new', now: null, brk: null, today: 'over' };
  if (rf) return { hist: 'regular', now: 'yes', brk: null, today: 'over' };
  return { hist: null, now: null, brk: null, today: 'over' };
}
/** The old answers kept on a plan, as design B keeps them (experience.ts withRunExp). */
export const setRunAnswer = (
  p: CardioPlan,
  ans: RunAnswer | '10',
  rf: 'lt3' | '3to12' | '1y' | null | undefined,
  t: string,
): CardioPlan => withRunExp(p, runExp(ans, rf), t);
/** The level the old answers give (null until complete). */
export const runLevelFor = (ans: RunAnswer | '10', rf?: 'lt3' | '3to12' | '1y' | null) =>
  expLevel('run', runExp(ans, rf));
