// "Hide numbers" (ranked list 10, 17 Dec, the habits research: a visible count can raise output and lower enjoyment,
// and a score can feel like a pass mark). One switch, in Settings → Appearance. What it hides: the weekly score and its
// "Good week" label, wins with a number in them, habit counts and goals, and kg totals. Ticks, times and the numbers a
// person types stay.
import { cfg } from './docs.ts';

/** Whether numbers are hidden now. */
export const numbersHidden = (): boolean => cfg().settings.hideNumbers === true;
