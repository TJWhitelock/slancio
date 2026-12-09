// The sums behind two bits of motion (design review 3.5): where a swiped row ends up when the finger lifts, and the
// Finish summary's figures counting up. Pure, so they can be tested without a screen.

/** How far right (px) a row must be swiped to tick it when let go. */
export const TICK_AT = 80;
/** A flick: faster than this (px a second) counts even when the row has not gone far. */
const FLICK = 500;

/**
 * Where a row goes when the finger lifts: ticked (and back in place), open on its actions, or closed. `x` is how far
 * it has moved (right is positive), `v` its speed in px a second, `w` the width of its actions (0 for none), `open`
 * whether it was open when the swipe began, and `tick` whether it can be ticked.
 */
export function swipeEnd(p: {
  x: number;
  v: number;
  w: number;
  open: boolean;
  tick: boolean;
}): 'tick' | 'open' | 'close' {
  // An open row swiped right only closes: the tick is a swipe from a closed row.
  if (!p.open && p.tick && (p.x >= TICK_AT || (p.v > FLICK && p.x > 30))) return 'tick';
  if (p.w <= 0 || p.v > FLICK) return 'close';
  return p.x < -p.w / 2 || (p.v < -FLICK && p.x < -20) ? 'open' : 'close';
}

/** How long the Finish summary's figures take to count up. */
export const COUNT_MS = 600;
/**
 * The figure shown `t` ms into counting up to `to`: from 0, quick at first and slowing into it (ease-out), in whole
 * numbers, reaching `to` itself (decimals and all) only when the time is up.
 */
export function countAt(to: number, t: number, ms = COUNT_MS): number {
  if (t >= ms || to <= 0) return to;
  const p = Math.max(0, t) / ms,
    eased = 1 - (1 - p) ** 3;
  return Math.min(Math.floor(to * eased), Math.ceil(to) - 1);
}
