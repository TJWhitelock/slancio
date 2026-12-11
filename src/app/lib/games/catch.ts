// Catch: things fall down the lanes and a basket catches them. Missing one costs nothing; the round just ends after
// 45 seconds with how many were caught. Arrow keys or a drag move the basket.
//
// Calm mode (no clock; on by default with reduced motion): nothing moves on its own. One thing at a time drops a row
// each time the player moves (or presses Enter to wait), and each thing and its lane are announced, so it can be played
// by ear. The round ends after 10 things. The host should send a pointer input per tap here, not per drag movement.
// Reduced motion on its own only stops animation (view.animate is false).
import {
  type Input,
  type Options,
  type Skin,
  type ViewBase,
  announce,
  modes,
  nextSeed,
  randInt,
  safeDt,
  unit,
} from './types.ts';

export const LANES = 5;
export const ROUND_MS = 45_000;
/** A new thing every this many ms, each taking FALL_MS to fall the whole way. */
export const SPAWN_MS = 1100;
export const FALL_MS = 3000;
/** Where the basket is: a thing reaching this height in the basket's lane is caught. */
export const CATCH_Y = 0.9;
/** Calm mode: rows a thing drops through, and things in a round. */
export const ROWS = 5;
export const TURN_ITEMS = 10;

interface Falling {
  id: number;
  lane: number;
  /** 0 at the top to 1 at the bottom (in calm mode, row / (ROWS - 1)). */
  y: number;
  item: number;
}
export interface CatchState {
  game: 'catch';
  seed: number;
  rng: number;
  skin: Skin;
  reduced: boolean;
  calm: boolean;
  basket: number;
  falling: Falling[];
  nextId: number;
  spawnIn: number;
  /** Ms left, or null with no clock (calm mode). */
  leftMs: number | null;
  caught: number;
  /** Things dropped so far (calm mode counts the round by these). */
  dropped: number;
  phase: 'play' | 'done';
  say: string;
  sayId: number;
}
export interface CatchView extends ViewBase {
  lanes: number;
  basket: number;
  items: { id: number; lane: number; y: number; label: string; emoji: string }[];
  caught: number;
  /** Calm mode: things still to come, counting the one falling. Null with the clock. */
  itemsLeft: number | null;
}

const label = (s: CatchState, i: number): string => s.skin.items[i]?.label ?? '';
const article = (w: string): string => (/^[aeiou]/i.test(w) ? `an ${w}` : `a ${w}`);
const cap = (x: string): string => x.charAt(0).toUpperCase() + x.slice(1);
/** Join what was just said to what comes next, so an outcome is never lost. */
const then = (before: string, text: string): string => (before ? `${before} ${text}` : text);

/** Calm mode: drop the next thing at the top of a random lane and say where it is. `before` is said first. */
function dropNext(s: CatchState, before: string): CatchState {
  const [lane, r1] = randInt(s.rng, LANES),
    [item, r2] = randInt(r1, s.skin.items.length);
  const f: Falling = { id: s.nextId, lane, y: 0, item };
  const text = `${cap(article(label(s, item)))} in lane ${lane + 1}, basket in lane ${s.basket + 1}.`;
  return announce({ ...s, rng: r2, nextId: s.nextId + 1, falling: [f] }, then(before, text));
}

/** A new round. The same seed, skin and options always give the same round. */
export function init(seed: number, skin: Skin, opts: Options = {}): CatchState {
  const m = modes(opts);
  const s: CatchState = {
    game: 'catch',
    seed,
    rng: seed,
    skin,
    reduced: m.reduced,
    calm: m.calm,
    basket: Math.floor(LANES / 2),
    falling: [],
    nextId: 1,
    spawnIn: 0,
    leftMs: m.calm ? null : ROUND_MS,
    caught: 0,
    dropped: 0,
    phase: 'play',
    say: '',
    sayId: 0,
  };
  return s.calm ? dropNext(s, '') : s;
}

/** The round is over. `before` (the last catch, say) is kept in front of the result. */
function finish(s: CatchState, before: string): CatchState {
  const done = { ...s, phase: 'done' as const, falling: [], leftMs: s.leftMs === null ? null : 0 };
  return announce(done, then(before, resultOf(s).line));
}
function resultOf(s: CatchState): { title: string; line: string } {
  return s.caught
    ? { title: 'Lovely catching!', line: `You caught ${s.caught}.` }
    : { title: 'Round over', line: 'Have another go whenever you like.' };
}

/** Move the basket for a key or pointer; null when the input is not a move. */
function aim(s: CatchState, input: Input | null): number | null {
  if (!input) return null;
  if (input.k === 'point') return Math.min(LANES - 1, Math.floor(unit(input.x) * LANES));
  if (input.k === 'key' && input.key === 'left') return Math.max(0, s.basket - 1);
  if (input.k === 'key' && input.key === 'right') return Math.min(LANES - 1, s.basket + 1);
  return null;
}

/** Calm mode: one turn. The basket moves (or stays), then the thing drops a row. */
function turn(s: CatchState, input: Input | null): CatchState {
  if (!input || input.k === 'replay' || (input.k === 'key' && input.key === 'up')) return s;
  const basket = aim(s, input) ?? s.basket;
  const f = s.falling[0];
  if (!f) return s;
  const row = Math.round(f.y * (ROWS - 1)) + 1;
  if (row < ROWS - 1) {
    const left = ROWS - 1 - row;
    return announce(
      { ...s, basket, falling: [{ ...f, y: row / (ROWS - 1) }] },
      `${cap(label(s, f.item))} in lane ${f.lane + 1}, ${left} ${left === 1 ? 'row' : 'rows'} up. Basket in lane ${basket + 1}.`,
    );
  }
  const got = f.lane === basket,
    outcome = got ? `Caught ${article(label(s, f.item))}!` : `The ${label(s, f.item)} landed in lane ${f.lane + 1}.`,
    next: CatchState = {
      ...s,
      basket,
      falling: [],
      caught: s.caught + (got ? 1 : 0),
      dropped: s.dropped + 1,
    };
  return next.dropped >= TURN_ITEMS ? finish(next, outcome) : dropNext(next, outcome);
}

/** Move the round on by an input (or none) and dtMs of time. Returns a new state; the old one is left as it was. */
export function step(s: CatchState, input: Input | null, dtMs: number): CatchState {
  if (input?.k === 'replay') return init(nextSeed(s.seed), s.skin, { reduced: s.reduced, calm: s.calm });
  if (s.phase === 'done') return s;
  if (s.calm) return turn(s, input);
  // An input clears the last announcement; time passing never does.
  let n: CatchState = input ? { ...s, say: '' } : { ...s };
  const to = aim(n, input);
  if (to !== null) n.basket = to;
  const dt = safeDt(dtMs);
  const left = (n.leftMs ?? 0) - dt;
  // Things already falling move first; new ones appear at the top.
  const falling: Falling[] = [];
  let caughtNow = '';
  for (const f of n.falling) {
    const y = f.y + dt / FALL_MS;
    if (f.y < CATCH_Y && y >= CATCH_Y && f.lane === n.basket) {
      caughtNow = `Caught ${article(label(n, f.item))}!`;
      n = announce({ ...n, caught: n.caught + 1 }, caughtNow);
      continue;
    }
    if (y >= 1) {
      n = { ...n, dropped: n.dropped + 1 };
      continue;
    }
    falling.push({ ...f, y });
  }
  let spawnIn = n.spawnIn - dt,
    rng = n.rng,
    nextId = n.nextId;
  while (spawnIn <= 0 && left > 0) {
    const [lane, r1] = randInt(rng, LANES),
      [item, r2] = randInt(r1, n.skin.items.length);
    rng = r2;
    // A thing that appeared partway through this step has already fallen a little.
    falling.push({ id: nextId++, lane, y: Math.min(CATCH_Y - 0.01, -spawnIn / FALL_MS), item });
    spawnIn += SPAWN_MS;
  }
  n = { ...n, falling, spawnIn, rng, nextId, leftMs: left };
  return left <= 0 ? finish(n, caughtNow) : n;
}

export function view(s: CatchState): CatchView {
  return {
    phase: s.phase,
    secondsLeft: s.leftMs === null ? null : Math.ceil(Math.max(0, s.leftMs) / 1000),
    animate: !s.reduced,
    calm: s.calm,
    say: s.say,
    sayId: s.sayId,
    result: s.phase === 'done' ? resultOf(s) : null,
    lanes: LANES,
    basket: s.basket,
    items: s.falling.map((f) => ({
      id: f.id,
      lane: f.lane,
      y: f.y,
      label: label(s, f.item),
      emoji: s.skin.items[f.item]?.emoji ?? '',
    })),
    caught: s.caught,
    itemsLeft: s.calm ? TURN_ITEMS - s.dropped : null,
  };
}
