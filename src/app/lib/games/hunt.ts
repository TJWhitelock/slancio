// Hunt: five of the season's main item (eggs at Easter, presents in Advent) are hidden under a 5 × 4 grid of spots;
// other things and empty spots fill the rest. Look under spots until all five are found, or for 60 seconds. If a while
// passes without a find, a hint marks the row of one still hidden (said once). Arrow keys move, Enter looks; a tap
// looks there.
//
// Calm mode (no clock; on by default with reduced motion): no time limit. Reduced motion makes the hint a still outline
// (view.animate is false) rather than a pulse.
import {
  type Input,
  type Options,
  type Skin,
  type ViewBase,
  announce,
  count,
  modes,
  nextSeed,
  plural,
  safeDt,
  shuffle,
  unit,
} from './types.ts';

export const COLS = 5;
export const ROWS = 4;
export const HIDDEN = 5;
/** Other things hidden too, so not every look is empty. */
export const DECOYS = 5;
export const ROUND_MS = 60_000;
/** A hint after this long, or this many looks, without a find. */
export const HINT_MS = 10_000;
export const HINT_LOOKS = 4;

/** What is under a spot: the item being hunted (0), another skin item, or nothing (-1). */
interface Spot {
  item: number;
  looked: boolean;
}
export interface HuntState {
  game: 'hunt';
  seed: number;
  skin: Skin;
  reduced: boolean;
  calm: boolean;
  spots: Spot[];
  cursor: number;
  sinceFind: number;
  missLooks: number;
  /** The hint for the current search has been said, so it is not said again. */
  hinted: boolean;
  leftMs: number | null;
  phase: 'play' | 'done';
  say: string;
  sayId: number;
}
export interface HuntView extends ViewBase {
  cols: number;
  rows: number;
  cursor: number;
  /** What to look for (the skin's first item). */
  target: { label: string; emoji: string };
  /** Unlooked spots show nothing, so nothing gives them away. `name` is for screen readers. */
  spots: { i: number; looked: boolean; label: string | null; emoji: string | null; target: boolean; name: string }[];
  found: number;
  hidden: number;
  /** A row (0 at the top) holding one still to find, once a hint is due; else null. */
  hint: number | null;
}

/** A new round, hidden by the seed. */
export function init(seed: number, skin: Skin, opts: Options = {}): HuntState {
  const m = modes(opts);
  const others = skin.items.map((_, i) => i).slice(1);
  const [decoys, s1] = shuffle(seed, others.length ? others : [0]);
  const layout = [
    ...Array<number>(HIDDEN).fill(0),
    ...Array.from({ length: DECOYS }, (_, i) => decoys[i % decoys.length] ?? -1),
    ...Array<number>(COLS * ROWS - HIDDEN - DECOYS).fill(-1),
  ];
  // With a one-item skin the "decoys" would be targets too; leave those spots empty instead.
  const [spots] = shuffle(
    s1,
    layout.map((x, i) => (i >= HIDDEN && x === 0 ? -1 : x)),
  );
  return {
    game: 'hunt',
    seed,
    skin,
    reduced: m.reduced,
    calm: m.calm,
    spots: spots.map((item) => ({ item, looked: false })),
    cursor: 0,
    sinceFind: 0,
    missLooks: 0,
    hinted: false,
    leftMs: m.calm ? null : ROUND_MS,
    phase: 'play',
    say: '',
    sayId: 0,
  };
}

const target = (s: HuntState): string => s.skin.items[0]?.label ?? '';
const found = (s: HuntState): number => s.spots.filter((x) => x.looked && x.item === 0).length;
function resultOf(s: HuntState): { title: string; line: string } {
  const n = found(s);
  if (n === HIDDEN) return { title: 'All found!', line: `You found all ${HIDDEN} ${plural(target(s))}.` };
  if (n === 0) return { title: 'Round over', line: 'Have another go whenever you like.' };
  return { title: 'Good hunting', line: `You found ${count(n, target(s))}.` };
}
/** The round is over; `before` (the last find, say) is kept in front of the result. */
const finish = (s: HuntState, before = ''): HuntState =>
  announce({ ...s, phase: 'done' }, before ? `${before} ${resultOf(s).line}` : resultOf(s).line);
const article = (w: string): string => (/^[aeiou]/i.test(w) ? `an ${w}` : `a ${w}`);
const hintDue = (s: HuntState): boolean => s.sinceFind >= HINT_MS || s.missLooks >= HINT_LOOKS;
const nextHidden = (s: HuntState): number => s.spots.findIndex((x) => x.item === 0 && !x.looked);

function look(s0: HuntState, i: number): HuntState {
  const s = { ...s0, cursor: i },
    spot = s.spots[i];
  if (!spot) return s;
  if (spot.looked) return announce(s, 'Already looked here.');
  const spots = s.spots.map((x, k) => (k === i ? { ...x, looked: true } : x));
  const n: HuntState = { ...s, spots };
  if (spot.item === 0) {
    const left = HIDDEN - found(n),
      said = `Found ${article(target(n))}!`;
    // A find starts a new search, so a later hint can be said again.
    const m = { ...n, sinceFind: 0, missLooks: 0, hinted: false };
    return left ? announce(m, `${said} ${left} to go.`) : finish(m, said);
  }
  const what = spot.item > 0 ? `Just ${article(s.skin.items[spot.item]?.label ?? '')}.` : 'Nothing here.';
  return announce({ ...n, missLooks: n.missLooks + 1 }, what);
}

function move(s: HuntState, key: 'left' | 'right' | 'up' | 'down'): HuntState {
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
    spot = s.spots[cursor];
  return announce({ ...s, cursor }, `Row ${nr + 1}, spot ${nc + 1}${spot?.looked ? ', looked' : ''}.`);
}

/** Move the round on by an input (or none) and dtMs of time. Returns a new state. */
export function step(s: HuntState, input: Input | null, dtMs: number): HuntState {
  if (input?.k === 'replay') return init(nextSeed(s.seed), s.skin, { reduced: s.reduced, calm: s.calm });
  if (s.phase === 'done') return s;
  // An input clears the last announcement; time passing never does.
  let n: HuntState = input ? { ...s, say: '' } : { ...s };
  if (input?.k === 'key') n = input.key === 'enter' ? look(n, n.cursor) : move(n, input.key);
  else if (input?.k === 'point') {
    const col = Math.min(COLS - 1, Math.floor(unit(input.x) * COLS)),
      row = Math.min(ROWS - 1, Math.floor(unit(input.y) * ROWS));
    n = look(n, row * COLS + col);
  }
  if (n.phase === 'done') return n;
  const dt = safeDt(dtMs);
  // Calm mode has no clock of any kind: a hint comes only after looks without a find, never from time passing.
  if (!n.calm) n = { ...n, sinceFind: n.sinceFind + dt };
  if (n.leftMs !== null) {
    const left = n.leftMs - dt;
    n = { ...n, leftMs: left };
    if (left <= 0) return finish({ ...n, leftMs: 0 });
  }
  // The hint is said once; the outline stays in the view until the next find.
  const next = nextHidden(n);
  if (!n.hinted && hintDue(n) && next >= 0) {
    const hint = `Hint: try row ${Math.floor(next / COLS) + 1}.`;
    // Said with what this input brought, if any; on a frame tick, alone (not repeating an older announcement).
    const fresh = input ? n.say : '';
    n = announce({ ...n, hinted: true }, fresh ? `${fresh} ${hint}` : hint);
  }
  return n;
}

export function view(s: HuntState): HuntView {
  const next = nextHidden(s),
    hint = s.phase === 'play' && hintDue(s) && next >= 0 ? Math.floor(next / COLS) : null;
  const t = s.skin.items[0];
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
    target: { label: t?.label ?? '', emoji: t?.emoji ?? '' },
    spots: s.spots.map((x, i) => {
      const it = x.item >= 0 ? s.skin.items[x.item] : undefined;
      const what = x.looked ? (it ? it.label : 'nothing') : 'not looked yet';
      return {
        i,
        looked: x.looked,
        label: x.looked ? (it?.label ?? '') : null,
        emoji: x.looked ? (it?.emoji ?? '') : null,
        target: x.looked && x.item === 0,
        // The hinted row says so in each spot, so a screen reader user can find it again after the hint was said.
        name: `Row ${Math.floor(i / COLS) + 1}, spot ${(i % COLS) + 1}, ${what}${Math.floor(i / COLS) === hint ? ', hint row' : ''}`,
      };
    }),
    found: found(s),
    hidden: HIDDEN,
    hint,
  };
}

/** "3 of 5 eggs found", for a status line. */
export const progressText = (v: HuntView): string => `${v.found} of ${v.hidden} ${plural(v.target.label)} found`;
