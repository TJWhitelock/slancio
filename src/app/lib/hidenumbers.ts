// "Hide numbers" (ranked list 10, 17 Dec, the habits research: a visible count can raise output and lower enjoyment,
// and a score can feel like a pass mark). One switch, in Settings → Appearance. What it hides: the weekly score and its
// "Good week" label, the good weeks' total, wins and milestones with a number in them, habit counts and goals, and kg
// totals. Ticks, times and the numbers a person types stay.
import { cfg } from './docs.ts';

/** Whether numbers are hidden now. */
export const numbersHidden = (): boolean => cfg().settings.hideNumbers === true;
/** A habit's name as shown: the steps habit named for its target ("8,000 steps") reads "Daily steps" while numbers are
 *  hidden. Display only: what is stored and frozen in the ledger keeps the name with its target (review). */
export const shownLabel = (label: string): string =>
  numbersHidden() && /^[\d,]+ steps$/i.test(label.trim()) ? 'Daily steps' : label;
/** A line with a number in it (a win such as "First 10,000 kg week"): hidden while numbers are. */
export const hasNumber = (s: string): boolean => /\d/.test(s);
