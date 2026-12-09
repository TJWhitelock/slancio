// Swiping a row of Today's schedule (design review I9): right ticks it, left slides it open on its main actions (Skip
// today, Move…, Delete; a workout's own options for a workout). Every action is also in the row's menu, so nothing here
// is the only way to do anything. Touch and pen only: a mouse or keyboard has the menu. The browser keeps vertical
// scrolling (touch-action: pan-y), so a swipe only starts once the finger has gone further sideways than down.
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from 'react';
import { swipeEnd, TICK_AT } from '../lib/motion.ts';
import { Check } from './ui.tsx';

/** One action behind a row: its short label, what a screen reader hears when that differs, its colour, and the deed. */
export interface SwipeAct {
  l: string;
  label?: string;
  tone: 'plain' | 'mid' | 'bad';
  on: () => void;
}
/** What a row does when swiped: `tick` on a swipe right (with whether it is ticked now), `acts` on a swipe left. */
export interface SwipeSpec {
  tick?: { on: boolean; act: () => void };
  acts: SwipeAct[];
}

/** The open row's closer: opening another row closes it, so only one is ever open. */
let shutOpen: (() => void) | null = null;
const reduced = (): boolean => {
  try {
    return matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
};
/** How far past its end a row can be pulled, as a share of the extra distance (a rubber band). */
const PULL = 0.3;

interface Drag {
  id: number;
  x0: number;
  y0: number;
  /** Where the row was when the finger went down (0, or open at minus the actions' width). */
  base: number;
  x: number;
  t: number;
  v: number;
  lock: '' | 'x';
}

/**
 * Swipe for a row. Spread `li` on the row's <li>, add `cls` to its classes and put `trays` last inside it. `focus` is
 * the row's main control, which gets the focus back when Escape closes an open row. With no `spec`, nothing happens.
 */
export function useSwipe(
  spec: SwipeSpec | undefined,
  focus = '.rowbtn',
): {
  li: {
    ref: RefObject<HTMLLIElement | null>;
    onPointerDown?: (e: ReactPointerEvent) => void;
    onPointerMove?: (e: ReactPointerEvent) => void;
    onPointerUp?: (e: ReactPointerEvent) => void;
    onPointerCancel?: (e: ReactPointerEvent) => void;
    onClickCapture?: (e: ReactMouseEvent) => void;
    onKeyDown?: (e: ReactKeyboardEvent) => void;
  };
  cls: string;
  trays: ReactNode;
} {
  const ref = useRef<HTMLLIElement>(null),
    drag = useRef<Drag | null>(null),
    /** When the last swipe ended (an event time): a click straight after it is not a tap. */
    swipedAt = useRef(-1e9),
    at = useRef(0),
    frame = useRef(0),
    later = useRef<ReturnType<typeof setTimeout> | undefined>(undefined),
    [phase, setPhase] = useState<'' | 'live' | 'open'>(''),
    // This row's closer as one lasting function, so the open row can be told apart and closed from anywhere.
    closer = useRef<() => void>(() => {}),
    shut = useRef(() => closer.current()).current;
  const move = (x: number, follow: boolean): void => {
    const el = ref.current;
    at.current = x;
    if (!el) return;
    // While following the finger nothing eases; let go, the row slides to where it ends up.
    el.toggleAttribute('data-drag', follow);
    el.toggleAttribute('data-arm', x >= TICK_AT && !!spec?.tick);
    el.style.setProperty('--sx', `${x}px`);
  };
  /** How far the row opens: the actions' block, which CSS keeps to the row's width less 48px (--swmax). */
  const width = (): number => ref.current?.querySelector<HTMLElement>('.swa.end .swb')?.offsetWidth ?? 0;
  const cap = (): void => {
    const el = ref.current;
    if (el) el.style.setProperty('--swmax', `${Math.max(44, el.clientWidth - 48)}px`);
  };
  const close = (): void => {
    if (shutOpen === shut) shutOpen = null;
    clearTimeout(later.current);
    move(0, false);
    // The actions stay drawn until the row has slid back over them.
    if (reduced()) setPhase('');
    else later.current = setTimeout(() => setPhase(''), 220);
  };
  closer.current = close;
  const open = (): void => {
    clearTimeout(later.current);
    if (shutOpen && shutOpen !== shut) shutOpen();
    shutOpen = shut;
    cap();
    move(-width(), false);
    setPhase('open');
  };
  // An open row closes when anything else on the page is touched.
  useEffect(() => {
    if (phase !== 'open') return undefined;
    const away = (e: PointerEvent): void => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    document.addEventListener('pointerdown', away, true);
    return () => document.removeEventListener('pointerdown', away, true);
  });
  useEffect(
    () => () => {
      clearTimeout(later.current);
      cancelAnimationFrame(frame.current);
      if (shutOpen === shut) shutOpen = null;
    },
    [shut],
  );
  if (!spec || (!spec.tick && !spec.acts.length)) return { li: { ref }, cls: '', trays: null };
  const sp = spec;
  const end = (d: Drag, cancelled: boolean): void => {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    if (d.lock !== 'x') return;
    const to = cancelled
      ? d.base < 0
        ? 'open'
        : 'close'
      : swipeEnd({ x: at.current, v: d.v, w: width(), open: d.base < 0, tick: !!sp.tick });
    if (to === 'open') open();
    else close();
    if (to === 'tick') sp.tick?.act();
  };
  const li = {
    ref,
    onPointerDown: (e: ReactPointerEvent): void => {
      // A new press: a click after it is its own, not the end of the last swipe.
      swipedAt.current = -1e9;
      // A mouse has the menu; a second finger is a pinch; the actions themselves take a plain tap.
      if (e.pointerType === 'mouse' || !e.isPrimary || (e.target as Element).closest('.swa')) return;
      drag.current = {
        id: e.pointerId,
        x0: e.clientX,
        y0: e.clientY,
        base: at.current,
        x: at.current,
        t: e.timeStamp,
        v: 0,
        lock: '',
      };
    },
    onPointerMove: (e: ReactPointerEvent): void => {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      const dx = e.clientX - d.x0,
        dy = e.clientY - d.y0;
      if (!d.lock) {
        // Down first: a scroll, which the browser has (and it cancels this pointer). Sideways first: a swipe.
        if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) {
          drag.current = null;
          return;
        }
        if (Math.abs(dx) <= 10 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
        d.lock = 'x';
        (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
        if (shutOpen && shutOpen !== shut) shutOpen();
        cap();
        // A row still sliding shut from a moment ago must not lose its actions mid-swipe.
        clearTimeout(later.current);
        if (d.base === 0) setPhase('live');
      }
      const w = width();
      let x = d.base + dx;
      // Right: only a closed row that can be ticked moves that way. Left: up to the actions' width, then a little more.
      const right = sp.tick && d.base === 0 ? TICK_AT * 1.6 : 0;
      if (x > right) x = right + (x - right) * (right ? PULL : 0);
      const left = -(w || (sp.acts.length ? 9999 : 0));
      if (x < left) x = left + (x - left) * PULL;
      const dt = e.timeStamp - d.t;
      if (dt > 0) d.v = ((x - d.x) / dt) * 1000;
      d.x = x;
      d.t = e.timeStamp;
      if (!frame.current)
        frame.current = requestAnimationFrame(() => {
          frame.current = 0;
          if (drag.current === d) move(d.x, true);
        });
    },
    onPointerUp: (e: ReactPointerEvent): void => {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      drag.current = null;
      if (d.lock) {
        at.current = d.x;
        swipedAt.current = e.timeStamp;
      }
      end(d, false);
    },
    onPointerCancel: (e: ReactPointerEvent): void => {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      drag.current = null;
      if (d.lock) swipedAt.current = e.timeStamp;
      end(d, true);
    },
    onClickCapture: (e: ReactMouseEvent): void => {
      const onAct = !!(e.target as Element).closest('.swa');
      // The click at the end of a swipe is not a tap; a tap on an open row (not on its actions) only closes it.
      if (onAct) return;
      const justSwiped = e.timeStamp - swipedAt.current < 600;
      if (justSwiped) {
        // The click that ends the swipe itself (a pen sends one): swallowed, and a row it just opened stays open
        // (H r1 #3).
        swipedAt.current = -1e9;
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (phase === 'open') {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    },
    onKeyDown: (e: ReactKeyboardEvent): void => {
      if (e.key !== 'Escape' || phase !== 'open') return;
      e.preventDefault();
      e.stopPropagation();
      close();
      ref.current?.querySelector<HTMLElement>(focus)?.focus();
    },
  };
  const trays = phase ? (
    <>
      {sp.tick ? (
        <span className="swa start" aria-hidden="true">
          <span className="swi">
            <Check />
            {sp.tick.on ? 'Untick' : 'Tick'}
          </span>
        </span>
      ) : null}
      {sp.acts.length ? (
        // Out of reach (and unheard) until the row is open: the same actions are in the row's menu.
        <span className="swa end" inert={phase !== 'open'}>
          <span className="swb">
            {sp.acts.map((a) => (
              <button
                key={a.l}
                type="button"
                className={a.tone}
                aria-label={a.label}
                onClick={() => {
                  // The row's own control takes the focus first, so a sheet the action opens gives it back there
                  // (these buttons are gone by then).
                  ref.current?.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
                  close();
                  a.on();
                }}
              >
                {a.l}
              </button>
            ))}
          </span>
        </span>
      ) : null}
    </>
  ) : null;
  return { li, cls: ` sw${phase ? ' swl' : ''}`, trays };
}
