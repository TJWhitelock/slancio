// Month and year of birth (owner, 17 Dec): asked once, in About you (or by the calculator for an older plan), set
// once. Only the age is worked out from it: to within a month, which the calorie formula and the age rules need.
import { ageFrom, today } from '../../shared/model/dates.ts';
import { cfg } from './docs.ts';
import { monthName } from './pickers.ts';

/** "March 1997" for "1997-03". */
export function bornText(born: string): string {
  const [y, m] = born.split('-').map(Number) as [number, number];
  return `${monthName(m)} ${y}`;
}
export { ageFrom } from '../../shared/model/dates.ts';
/** The age today from the birth date set in About you, or null before it's set. */
export const ageNow = (): number | null => {
  const b = cfg().settings.born;
  return b ? ageFrom(b, today()) : null;
};
/** The years a person can pick, oldest first (a wheel reads top to bottom): 100 years ago to 13 years ago. */
export function bornYears(day: string): number[] {
  const y = Number(day.slice(0, 4));
  return Array.from({ length: 88 }, (_, n) => y - 100 + n);
}
