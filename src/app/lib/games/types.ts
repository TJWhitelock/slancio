// What the three seasonal games share: a skin (the season's look), the input they accept and a seeded random number
// generator, so the same seed always deals the same round and tests can check it.
//
// The games are plain state machines: init(seed, skin, opts) gives a round, step(state, input, dtMs) moves it on,
// view(state) says what to draw and announce. No React, DOM, timers or randomness of their own. There are no lives,
// no fail screen, no currency and nothing to buy: a round ends after a fixed time or when complete, with a friendly
// result, and Replay starts the next round straight away.

/** One thing to catch, pair or find: its label (read by screen readers) and an emoji to draw. Labels are singular and
 *  lower case unless a name ("robin", "Christmas tree"), so they fit into sentences; the screen capitalises them. */
export interface SkinItem {
  label: string;
  emoji: string;
}
/** A season's look for a game. Swap the skin to re-dress a game for another season. */
export interface Skin {
  id: string;
  name: string;
  emoji: string;
  items: readonly SkinItem[];
}

/** Keys the games understand: arrows to move, Enter (or Space) to act. */
export type GameKey = 'left' | 'right' | 'up' | 'down' | 'enter';
/**
 * One input. Keys and pointers do the same things, so every game can be finished with a keyboard alone.
 * - key: an arrow, or Enter/Space ("enter").
 * - point: a tap, click or drag, as a position on the board from 0 to 1 across and down.
 * - replay: start the next round straight away.
 */
export type Input = { k: 'key'; key: GameKey } | { k: 'point'; x: number; y: number } | { k: 'replay' };

/** Map a KeyboardEvent.key to a game key (or null), for the screen that hosts a game. */
export function gameKey(key: string): GameKey | null {
  switch (key) {
    case 'ArrowLeft':
      return 'left';
    case 'ArrowRight':
      return 'right';
    case 'ArrowUp':
      return 'up';
    case 'ArrowDown':
      return 'down';
    case 'Enter':
    case ' ':
      return 'enter';
    default:
      return null;
  }
}

export interface Options {
  /** prefers-reduced-motion: the screen does not animate (view.animate is false). */
  reduced?: boolean;
  /**
   * Play without a clock: turn-based, nothing happens until the player acts, and no time limit (WCAG 2.2.1). The host
   * shows a visible "Play without a clock" switch; it starts on when reduced motion is on. Calm Catch announces each
   * falling thing and its lane, so it can be played by ear.
   */
  calm?: boolean;
}
/** The two modes, with calm defaulting to reduced motion. */
export function modes(opts: Options = {}): { reduced: boolean; calm: boolean } {
  const reduced = !!opts.reduced;
  return { reduced, calm: opts.calm ?? reduced };
}
/** Every game's view ends with these. */
export interface ViewBase {
  phase: 'play' | 'done';
  /** Whole seconds left, or null when the round has no clock (calm mode). */
  secondsLeft: number | null;
  /** Whether the screen may animate. False with reduced motion. */
  animate: boolean;
  /** Turn-based with no clock. */
  calm: boolean;
  /** The latest thing worth saying to a screen reader (for an aria-live region), or ''. It stays until the next input
   *  or announcement, so a frame tick never wipes it. */
  say: string;
  /** Goes up by one with each announcement, so the host can re-announce the same words said twice. */
  sayId: number;
  /** When done: a friendly result. There is no way to lose. */
  result: { title: string; line: string } | null;
}
/** Set a new announcement. */
export function announce<T extends { say: string; sayId: number }>(s: T, text: string): T {
  return { ...s, say: text, sayId: s.sayId + 1 };
}
/** A time step the games can trust: never negative, NaN or infinite. */
export const safeDt = (dtMs: number): number => (Number.isFinite(dtMs) ? Math.max(0, dtMs) : 0);

/* ---------- a seeded random number generator ---------- */

/** mulberry32: small, fast and good enough for dealing cards. The state is one 32-bit number, kept in game state. */
export function rand(seed: number): [value: number, next: number] {
  const next = (seed + 0x6d2b79f5) | 0;
  let t = next;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, next];
}
/** A whole number from 0 to n - 1. */
export function randInt(seed: number, n: number): [value: number, next: number] {
  const [v, next] = rand(seed);
  return [Math.floor(v * n), next];
}
/** A shuffled copy (Fisher–Yates). */
export function shuffle<T>(seed: number, list: readonly T[]): [T[], number] {
  const out = list.slice();
  let s = seed;
  for (let i = out.length - 1; i > 0; i--) {
    const [j, next] = randInt(s, i + 1);
    s = next;
    const a = out[i] as T;
    out[i] = out[j] as T;
    out[j] = a;
  }
  return [out, s];
}
/** The seed for the round after this one, so Replay deals something new but still predictable. */
export const nextSeed = (seed: number): number => (Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) >>> 0) + 1;
/** Clamp to 0..1; anything not a finite number (a NaN from a bad pointer event) is 0. */
export const unit = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);
/** "1 robin", "3 robins": plain plurals for item labels (labels are singular nouns). */
export const count = (n: number, label: string): string => `${n} ${n === 1 ? label : plural(label)}`;
export function plural(l: string): string {
  if (/man$/.test(l)) return `${l.slice(0, -3)}men`;
  if (/(s|x|ch|sh)$/.test(l)) return `${l}es`;
  if (/[^aeiou]y$/.test(l)) return `${l.slice(0, -1)}ies`;
  return `${l}s`;
}
