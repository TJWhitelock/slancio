// The three seasonal games on screen (Phase J): Catch, Pairs and Hunt. The rules are in lib/games (pure state
// machines); this is the thin host that draws a round, sends it taps, drags and keys, and moves it on with
// requestAnimationFrame while it has a clock.
//
// Touch first: every target is a real button at least 44px, a drag moves Catch's basket, nothing needs hover. There are
// no lives and no fail screen: a round ends with a kind line, "Play again" deals a new one at once, and the reward
// comes whatever happened. "Play without a clock" (on with reduced motion) makes every game turn-based with no time
// limit; announcements go to a polite live region, so each game can be played with a screen reader.
import {
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type Ref,
  useEffect,
  useReducer,
  useRef,
  useState,
} from 'react';
import * as catchGame from '../lib/games/catch.ts';
import * as hunt from '../lib/games/hunt.ts';
import * as pairs from '../lib/games/pairs.ts';
import { gameKey, type Input, type Options, plural, type Skin, type ViewBase } from '../lib/games/types.ts';
import type { GameKind } from '../lib/seasons.ts';

interface Engine<S, V extends ViewBase> {
  init(seed: number, skin: Skin, opts?: Options): S;
  step(s: S, input: Input | null, dtMs: number): S;
  view(s: S): V;
}

const reducedMotion = (): boolean => {
  try {
    return matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
};
/** One frame never moves a round on by more than this, so a phone waking up doesn't end a round in one jump. */
const MAX_FRAME_MS = 100;

/** A round of one game: its view, and a way to send it an input. The round runs on a clock unless `calm`. */
function useRound<S, V extends ViewBase>(
  eng: Engine<S, V>,
  seed: number,
  skin: Skin,
  calm: boolean,
): [V, (i: Input) => void] {
  const reduced = reducedMotion();
  const st = useRef<S | null>(null),
    made = useRef('');
  const [, redraw] = useReducer((x: number) => x + 1, 0);
  // A new round when the game or "Play without a clock" changes.
  const key = `${seed}|${calm}`;
  if (!st.current || made.current !== key) {
    st.current = eng.init(seed, skin, { reduced, calm });
    made.current = key;
  }
  const v = eng.view(st.current);
  const playing = v.phase === 'play' && !v.calm;
  useEffect(() => {
    if (!playing) return;
    let last = performance.now(),
      id = requestAnimationFrame(function frame(now) {
        const dt = Math.min(MAX_FRAME_MS, Math.max(0, now - last));
        last = now;
        if (st.current) st.current = eng.step(st.current, null, dt);
        redraw();
        id = requestAnimationFrame(frame);
      });
    return () => cancelAnimationFrame(id);
  }, [eng, playing]);
  const send = (i: Input): void => {
    if (st.current) st.current = eng.step(st.current, i, 0);
    redraw();
  };
  return [v, send];
}

/** What a screen reader hears: the game's latest announcement, written afresh each time it says something new. */
function Say({ v, at }: { v: ViewBase; at?: Ref<HTMLParagraphElement> }): ReactNode {
  return (
    <p className="sr" aria-live="polite" ref={at}>
      <span key={v.sayId}>{v.say}</span>
    </p>
  );
}

/** Arrow keys and Enter on a focused board, without scrolling the page. */
function keys(send: (i: Input) => void) {
  return (e: KeyboardEvent): void => {
    const k = gameKey(e.key);
    if (!k || e.altKey || e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    send({ k: 'key', key: k });
  };
}

/* ---------- Catch ---------- */

interface BoardProps {
  seed: number;
  skin: Skin;
  calm: boolean;
  /** What comes after a round (the door's reward), offered beside Play again. */
  after: ReactNode;
  /** A way past the game while it is being played (the reward never depends on it). */
  skip: ReactNode;
}

function CatchBoard({ seed, skin, calm, after, skip }: BoardProps): ReactNode {
  const [v, send] = useRound(catchGame, seed, skin, calm);
  const board = useRef<HTMLDivElement>(null),
    drag = useRef(false);
  // A tap or drag on the board moves the basket to that lane. Without a clock, a tap is one turn, so only the press
  // counts, not every move of the finger.
  const point = (e: PointerEvent): void => {
    const r = board.current?.getBoundingClientRect();
    if (!r?.width) return;
    send({ k: 'point', x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height });
  };
  return (
    <Round v={v} send={send} after={after}>
      <div
        ref={board}
        className={`gboard catch${v.animate ? ' anim' : ''}`}
        // The board is the basket's lane, as a slider: the arrow keys move it (and, without a clock, Enter waits a
        // turn); a tap or drag moves it too. The buttons under it do the same.
        role="slider"
        tabIndex={0}
        aria-label={`Basket${v.calm ? '. Enter waits a turn' : ''}`}
        aria-orientation="horizontal"
        aria-valuemin={1}
        aria-valuemax={v.lanes}
        aria-valuenow={v.basket + 1}
        aria-valuetext={`Lane ${v.basket + 1} of ${v.lanes}`}
        style={{ '--lanes': v.lanes } as CSSProperties}
        onKeyDown={keys(send)}
        onPointerDown={(e) => {
          drag.current = !v.calm;
          board.current?.setPointerCapture?.(e.pointerId);
          point(e);
        }}
        onPointerMove={(e) => {
          if (drag.current) point(e);
        }}
        onPointerUp={() => {
          drag.current = false;
        }}
        onPointerCancel={() => {
          drag.current = false;
        }}
      >
        {v.items.map((it) => (
          <span
            key={it.id}
            className="fall"
            aria-hidden="true"
            style={{ left: `${(it.lane / v.lanes) * 100}%`, top: `${it.y * 82}%` }}
          >
            {it.emoji}
          </span>
        ))}
        <span className="basket" aria-hidden="true" style={{ left: `${(v.basket / v.lanes) * 100}%` }}>
          🧺
        </span>
      </div>
      <div className="gpad">
        <button type="button" className="btn tonal" onClick={() => send({ k: 'key', key: 'left' })}>
          Left
        </button>
        {v.calm ? (
          <button type="button" className="btn tonal" onClick={() => send({ k: 'key', key: 'enter' })}>
            Wait
          </button>
        ) : null}
        <button type="button" className="btn tonal" onClick={() => send({ k: 'key', key: 'right' })}>
          Right
        </button>
      </div>
      <p className="gstat num">
        {v.calm ? `${v.itemsLeft ?? 0} to go` : `${v.secondsLeft ?? 0} s left`} · {v.caught} caught
      </p>
      {skip}
    </Round>
  );
}

/* ---------- Pairs and Hunt: a grid of real buttons ---------- */

function Grid(p: {
  cols: number;
  rows: number;
  label: string;
  cells: { i: number; name: string; emoji: string | null; cls: string }[];
  send: (i: Input) => void;
}): ReactNode {
  return (
    <div className="ggrid" role="group" aria-label={p.label} style={{ '--cols': p.cols } as CSSProperties}>
      {p.cells.map((c) => (
        <button
          type="button"
          key={c.i}
          className={`gcell ${c.cls}`.trim()}
          aria-label={c.name}
          // A tap turns or looks at this cell: the games take a position on the board, the middle of the cell.
          onClick={() =>
            p.send({ k: 'point', x: ((c.i % p.cols) + 0.5) / p.cols, y: (Math.floor(c.i / p.cols) + 0.5) / p.rows })
          }
        >
          <span aria-hidden="true">{c.emoji ?? ''}</span>
        </button>
      ))}
    </div>
  );
}

function PairsBoard({ seed, skin, calm, after, skip }: BoardProps): ReactNode {
  const [v, send] = useRound(pairs, seed, skin, calm);
  return (
    <Round v={v} send={send} after={after}>
      <Grid
        cols={v.cols}
        rows={v.rows}
        label="Cards"
        send={send}
        cells={v.cards.map((c) => ({
          i: c.i,
          name: c.name,
          emoji: c.emoji,
          cls: c.matched ? 'matched' : c.up ? 'up' : 'down',
        }))}
      />
      <p className="gstat num">
        {v.found} of {v.pairs} pairs{v.secondsLeft === null ? '' : ` · ${v.secondsLeft} s left`}
      </p>
      {skip}
    </Round>
  );
}

function HuntBoard({ seed, skin, calm, after, skip }: BoardProps): ReactNode {
  const [v, send] = useRound(hunt, seed, skin, calm);
  return (
    <Round v={v} send={send} after={after}>
      <Grid
        cols={v.cols}
        rows={v.rows}
        label="Hiding places"
        send={send}
        cells={v.spots.map((s) => ({
          i: s.i,
          name: s.name,
          emoji: s.looked ? s.emoji || '·' : null,
          cls: `${s.target ? 'found' : s.looked ? 'looked' : ''}${v.hint !== null && Math.floor(s.i / v.cols) === v.hint ? ' hint' : ''}`,
        }))}
      />
      <p className="gstat num">
        {hunt.progressText(v)}
        {v.secondsLeft === null ? '' : ` · ${v.secondsLeft} s left`}
        {/* The ringed row, said in words too, so the ring never looks like a selection (J-int r1a #4). */}
        {v.hint === null ? '' : ` · Try row ${v.hint + 1}`}
      </p>
      {skip}
    </Round>
  );
}

/**
 * A round on screen: its board while it is played, then its result. The live region stays the same element throughout,
 * so the result's line is said by the region that spoke during the game, while the focus reads the result's heading
 * once (J-int r2 nit 3). After Play again the focus goes to the start of the new round: the basket, or the first card or
 * hiding place.
 */
function Round(p: { v: ViewBase; send: (i: Input) => void; after: ReactNode; children: ReactNode }): ReactNode {
  const { v, send } = p;
  const say = useRef<HTMLParagraphElement>(null),
    again = useRef(false);
  useEffect(() => {
    if (!again.current || v.phase !== 'play') return;
    again.current = false;
    say.current?.parentElement?.querySelector<HTMLElement>('.gboard, .gcell')?.focus();
  });
  const replay = (): void => {
    again.current = true;
    send({ k: 'replay' });
  };
  return (
    <>
      {v.phase === 'done' ? <Result v={v} again={replay} after={p.after} /> : p.children}
      <Say v={v} at={say} />
    </>
  );
}

/** The end of a round: a kind line and "Play again". There is nothing to lose. */
function Result({ v, again, after }: { v: ViewBase; again: () => void; after: ReactNode }): ReactNode {
  // The cell or button last tapped has gone with the board: the focus goes to the result, not the page (J-int r1a #2).
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    head.current?.focus();
  }, []);
  return (
    <div className="gresult">
      <div>
        <h3 ref={head} tabIndex={-1}>
          {v.result?.title}
        </h3>
        <p className="m0">{v.result?.line}</p>
      </div>
      {after}
      <button type="button" className="btn tonal" onClick={again}>
        Play again
      </button>
    </div>
  );
}

export const GAME_NAMES: Record<GameKind, string> = { catch: 'Catch', pairs: 'Pairs', hunt: 'Hunt' };
/** One line on how to play, by game. */
export function howTo(kind: GameKind, skin: Skin): string {
  if (kind === 'catch') return 'Catch the falling things in the basket. Drag, or use the buttons.';
  if (kind === 'pairs') return 'Turn two cards at a time to find the pairs.';
  return `Find the ${hunt.HIDDEN} hidden ${plural(skin.items[0]?.label ?? 'thing')}.`;
}

/**
 * A game, with the "Play without a clock" switch above it (on to start with reduced motion). Switching it starts a new
 * round. `seed` deals the round; Play again deals the next one. `after` (the way on to the reward) shows with the
 * result.
 */
export function Game(p: { kind: GameKind; skin: Skin; seed: number; after: ReactNode; skip: ReactNode }): ReactNode {
  const { kind, skin, seed, after, skip } = p;
  const [calm, setCalm] = useState(reducedMotion);
  const Board = kind === 'catch' ? CatchBoard : kind === 'pairs' ? PairsBoard : HuntBoard;
  return (
    <div className="game">
      <ul className="rows group">
        <li className="row">
          <button
            type="button"
            className="rowbtn"
            role="switch"
            aria-checked={calm}
            aria-describedby="g-calm-d"
            onClick={() => setCalm(!calm)}
          >
            <span className="lbl">
              <span className="what">Play without a clock</span>
              <small id="g-calm-d">Switching starts a new round</small>
            </span>
            <span className={`switch${calm ? ' on' : ''}`} aria-hidden="true" />
          </button>
        </li>
      </ul>
      <Board key={kind} seed={seed} skin={skin} calm={calm} after={after} skip={skip} />
    </div>
  );
}
