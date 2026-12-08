// Moving through a row of choices with the arrow keys, passing over the ones that can't be picked.

/**
 * Where an arrow key lands, from option `i` moved by `d` (one step, a row, or past either end for Home and End): the
 * nearest option that can be picked, carrying on in the same direction, else back the other way. -1 when none can be.
 * Passing over options goes one at a time, not a row at a time: fine for the one-column lists that have `off` options.
 */
export function stepTo(off: readonly boolean[], i: number, d: number): number {
  const n = off.length,
    ok = (j: number): boolean => j >= 0 && j < n && !off[j],
    dir = d > 0 ? 1 : -1,
    from = Math.min(n - 1, Math.max(0, i + d));
  for (let j = from; j >= 0 && j < n; j += dir) if (ok(j)) return j;
  for (let j = from; j >= 0 && j < n; j -= dir) if (ok(j)) return j;
  return -1;
}
