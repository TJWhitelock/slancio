// Numbers in running sentences are words up to nine ("three workouts"), figures from 10 (the copy rules). Labels,
// figures in tiles and measurements keep figures.
const W = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

/** "three" for 3, "12" for 12; anything that isn't a whole number from 0 to 9 stays as figures. */
export const words = (n: number): string => (Number.isInteger(n) && n >= 0 && n < 10 ? (W[n] ?? String(n)) : String(n));

/** Minutes as a figure for a narrow tile, as in "0 / 1 h 15": "40", "1 h", "1 h 05", "1 h 15". */
export const shortHm = (m: number): string => {
  const t = Math.round(m),
    h = Math.floor(t / 60),
    r = t % 60;
  return h ? (r ? `${h} h ${String(r).padStart(2, '0')}` : `${h} h`) : String(r);
};
/** A figure in minutes under an hour ("55 min"), else in hours ("1 h 05"), so it never reads as hours. The one way a
 *  length of time is written on Study, You and History (readiness P3). */
export const fig = (m: number): string => (Math.round(m) < 60 ? `${Math.max(0, Math.round(m))} min` : shortHm(m));
