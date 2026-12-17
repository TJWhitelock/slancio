// Month and year of birth (owner, 17 Dec): asked once, in About you (or by the calculator for an older plan), set
// once. Only the age is worked out from it: to within a month, which the calorie formula and the age rules need.
import { monthName } from './pickers.ts';

/** "March 1997" for "1997-03". */
export function bornText(born: string): string {
  const [y, m] = born.split('-').map(Number) as [number, number];
  return `${monthName(m)} ${y}`;
}
/** Whole years on a day ("YYYY-MM-DD"): a birthday counts from the first of its month. */
export function ageFrom(born: string, day: string): number {
  const [by, bm] = born.split('-').map(Number) as [number, number],
    [y, m] = day.split('-').map(Number) as [number, number];
  return y - by - (m < bm ? 1 : 0);
}
/** The years a person can pick, oldest first (a wheel reads top to bottom): 100 years ago to 13 years ago. */
export function bornYears(day: string): number[] {
  const y = Number(day.slice(0, 4));
  return Array.from({ length: 88 }, (_, n) => y - 100 + n);
}
