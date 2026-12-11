// Pairs: a memory game of 12 face-down cards (6 pairs). Turn two; a match stays up, two that differ turn back. The
// round ends when every pair is found, or after 60 seconds with how many were found. Arrow keys move between cards
// and Enter turns one; a tap turns the card under it.
//
// Calm mode (no clock; on by default with reduced motion): no time limit. With calm or reduced motion, two cards that
// differ stay up until the next card is turned (nothing flips back by itself).
import {
  type Input,
  type Options,
  type Skin,
  type ViewBase,
  announce,
  modes,
  nextSeed,
  plural,
  safeDt,
  shuffle,
  unit,
} from './types.ts';

export const COLS = 4;
export const ROWS = 3;
export const PAIRS = (COLS * ROWS) / 2;
export const ROUND_MS = 60_000;
/** How long two cards that differ stay up before turning back. */
export const SHOW_MS = 900;

interface Card {
  item: number;
  up: boolean;
  matched: boolean;
}
export interface PairsState {
  game: 'pairs';
  seed: number;
  skin: Skin;
  reduced: boolean;
  calm: boolean;
  cards: Card[];
  cursor: number;
  /** The first card of a turn, waiting for its partner. */
  first: number | null;
  /** Two cards that differ, still showing. */
  shown: [number, number] | null;
  hideIn: number;
  leftMs: number | null;
  phase: 'play' | 'done';
  say: string;
  sayId: number;
}
export interface PairsView extends ViewBase {
  cols: number;
  rows: number;
  cursor: number;
  /** Face-down cards have no label or emoji, so nothing gives them away. `name` is for screen readers. */
  cards: { i: number; up: boolean; matched: boolean; label: string | null; emoji: string | null; name: string }[];
  found: number;
  pairs: number;
}

/** A new round: 6 of the skin's items, each twice, shuffled by the seed. */
export function init(seed: number, skin: Skin, opts: Options = {}): PairsState {
  if (skin.items.length < PAIRS) throw new RangeError(`Pairs needs ${PAIRS} items in the skin`);
  const m = modes(opts);
  const [picked, s1] = shuffle(
    seed,
    skin.items.map((_, i) => i),
  );
  const [deck] = shuffle(s1, [...picked.slice(0, PAIRS), ...picked.slice(0, PAIRS)]);
  return {
    game: 'pairs',
    seed,
    skin,
    reduced: m.reduced,
    calm: m.calm,
    cards: deck.map((item) => ({ item, up: false, matched: false })),
    cursor: 0,
    first: null,
    shown: null,
    hideIn: 0,
    leftMs: m.calm ? null : ROUND_MS,
    phase: 'play',
    say: '',
    sayId: 0,
  };
}

const found = (s: PairsState): number => s.cards.filter((c) => c.matched).length / 2;
const label = (s: PairsState, i: number): string => s.skin.items[s.cards[i]?.item ?? -1]?.label ?? '';
function resultOf(s: PairsState): { title: string; line: string } {
  const n = found(s);
  if (n === PAIRS) return { title: 'All pairs found!', line: `You found all ${PAIRS} pairs.` };
  if (n === 0) return { title: 'Round over', line: 'Time for another go?' };
  return { title: 'Nice matching', line: `You found ${n} ${n === 1 ? 'pair' : 'pairs'}.` };
}
/** The round is over; `before` (the last pair, say) is kept in front of the result. */
const finish = (s: PairsState, before = ''): PairsState =>
  announce({ ...s, phase: 'done' }, before ? `${before} ${resultOf(s).line}` : resultOf(s).line);

/** Turn the two cards that differ back over. */
function hide(s: PairsState): PairsState {
  if (!s.shown) return s;
  const cards = s.cards.map((c, i) => (s.shown?.includes(i) ? { ...c, up: false } : c));
  return { ...s, cards, shown: null };
}

function turnCard(s0: PairsState, i: number): PairsState {
  // Turning a new card first puts back two that differ, so play never waits on the timer.
  const s = hide({ ...s0, cursor: i });
  const c = s.cards[i];
  if (!c) return s;
  if (c.matched || c.up) return announce(s, c.matched ? 'Already matched.' : 'Already turned.');
  const cards = s.cards.map((x, k) => (k === i ? { ...x, up: true } : x));
  if (s.first === null) return announce({ ...s, cards, first: i }, `${cap(label(s, i))}.`);
  const a = s.first;
  if (cards[a]?.item === c.item) {
    const done = cards.map((x, k) => (k === a || k === i ? { ...x, matched: true } : x));
    const said = `A pair of ${plural(label(s, i))}!`,
      n: PairsState = announce({ ...s, cards: done, first: null }, said);
    return found(n) === PAIRS ? finish(n, said) : n;
  }
  return announce(
    { ...s, cards, first: null, shown: [a, i], hideIn: SHOW_MS },
    `${cap(label(s, i))}. Not a pair this time.`,
  );
}
const cap = (x: string): string => x.charAt(0).toUpperCase() + x.slice(1);

function move(s: PairsState, key: 'left' | 'right' | 'up' | 'down'): PairsState {
  const r = Math.floor(s.cursor / COLS),
    c = s.cursor % COLS;
  const [nr, nc] =
    key === 'left'
      ? [r, Math.max(0, c - 1)]
      : key === 'right'
        ? [r, Math.min(COLS - 1, c + 1)]
        : key === 'up'
          ? [Math.max(0, r - 1), c]
          : [Math.min(ROWS - 1, r + 1), c];
  const cursor = nr * COLS + nc,
    card = s.cards[cursor];
  const what = card?.matched || card?.up ? label(s, cursor) : 'face down';
  return announce({ ...s, cursor }, `Card ${cursor + 1}, ${what}.`);
}

/** Move the round on by an input (or none) and dtMs of time. Returns a new state. */
export function step(s: PairsState, input: Input | null, dtMs: number): PairsState {
  if (input?.k === 'replay') return init(nextSeed(s.seed), s.skin, { reduced: s.reduced, calm: s.calm });
  if (s.phase === 'done') return s;
  // An input clears the last announcement; time passing never does.
  let n: PairsState = input ? { ...s, say: '' } : { ...s };
  if (input?.k === 'key') n = input.key === 'enter' ? turnCard(n, n.cursor) : move(n, input.key);
  else if (input?.k === 'point') {
    const col = Math.min(COLS - 1, Math.floor(unit(input.x) * COLS)),
      row = Math.min(ROWS - 1, Math.floor(unit(input.y) * ROWS));
    n = turnCard(n, row * COLS + col);
  }
  if (n.phase === 'done') return n;
  const dt = safeDt(dtMs);
  if (!n.reduced && !n.calm && n.shown) {
    const hideIn = n.hideIn - dt;
    n = hideIn <= 0 ? hide(n) : { ...n, hideIn };
  }
  if (n.leftMs !== null) {
    const left = n.leftMs - dt;
    n = { ...n, leftMs: left };
    if (left <= 0) return finish({ ...hide(n), leftMs: 0 });
  }
  return n;
}

export function view(s: PairsState): PairsView {
  return {
    phase: s.phase,
    secondsLeft: s.leftMs === null ? null : Math.ceil(Math.max(0, s.leftMs) / 1000),
    animate: !s.reduced,
    calm: s.calm,
    say: s.say,
    sayId: s.sayId,
    result: s.phase === 'done' ? resultOf(s) : null,
    cols: COLS,
    rows: ROWS,
    cursor: s.cursor,
    cards: s.cards.map((c, i) => {
      const show = c.up || c.matched,
        it = s.skin.items[c.item];
      return {
        i,
        up: c.up,
        matched: c.matched,
        label: show ? (it?.label ?? '') : null,
        emoji: show ? (it?.emoji ?? '') : null,
        name: `Card ${i + 1}, ${show ? (it?.label ?? '') : 'face down'}${c.matched ? ', matched' : ''}`,
      };
    }),
    found: found(s),
    pairs: PAIRS,
  };
}
