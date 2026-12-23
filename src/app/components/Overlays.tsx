import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { today } from '../../shared/model/dates.ts';
import { resumeWorkout } from '../lib/actions.ts';
import { clockText, elapsed } from '../lib/clock.ts';
import { cfg } from '../lib/docs.ts';
import { exFor, workoutUnderWay } from '../lib/plan.ts';
import { restNext } from '../lib/train.ts';
import {
  addRest,
  buzz,
  closeToast,
  holdToast,
  rest,
  runUndo,
  stopRest,
  toast,
  toastMsg,
  toastUndo,
  toastAct,
  runToastAct,
  saidMsg,
  saidN,
  sheetKey,
  ui,
} from '../lib/ui.ts';
import { ChevronUp } from './icons.tsx';
import { KEYBOARD_MOVED } from '../lib/keyboard.ts';

/** Seconds of rest left. */
const restLeft = (): number => Math.max(0, Math.ceil((rest.end - Date.now()) / 1000));

/** What comes next in today's workout, from the exercise on screen ("set 2 of 3", the next exercise, "finish"). */
function nextNow(): string {
  const g = workoutUnderWay(today());
  if (!g) return 'finish';
  const exs = exFor(g.choice, today());
  return restNext(exs, g, Math.max(0, Math.min(ui.gymStep, exs.length - 1)));
}

/**
 * The rest timer is about to go (Skip, or its time is up). The button that had the focus goes with it, so the focus
 * moves to what comes next: the set to do now (its tick), or the dock's button. Focus elsewhere is left alone.
 */
function endRest(): void {
  const a = typeof document === 'undefined' ? null : document.activeElement;
  const had = !!a?.closest?.('.wdock .rest');
  stopRest();
  if (!had) return;
  requestAnimationFrame(() =>
    (
      document.querySelector<HTMLElement>('.setr.cur .tick') ?? document.querySelector<HTMLElement>('.wdock .btn')
    )?.focus(),
  );
}

/** Whether the phone asks for reduced motion. */
const reducedMotion = (): boolean => {
  try {
    return matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
};
/** Ends the rest when its time is up, wherever the app is (workout mode, minimised, Settings): a buzz and a message. */
export function RestWatch(): null {
  const on = rest.end > 0;
  useEffect(() => {
    if (!on) return undefined;
    const t = setInterval(() => {
      if (rest.end && Date.now() >= rest.end) {
        const next = nextNow();
        endRest();
        buzz([120, 80, 120]);
        // The dock pulses once (design review 3.5), in workout mode; a skipped rest doesn't, and nor does anything with
        // reduced motion (H r1 #7): the buzz and the message say it.
        if (!reducedMotion())
          document.querySelector('.wdock')?.animate([{ opacity: 1 }, { opacity: 0.6 }, { opacity: 1 }], {
            duration: 400,
            easing: 'ease-in-out',
          });
        toast(next === 'finish' ? 'Rest over' : `Rest over. Next: ${next}`);
      }
    }, 250);
    return () => clearInterval(t);
  }, [on]);
  return null;
}

/**
 * The rest countdown, in workout mode's dock at the bottom of the screen: part of the layout, so it never covers the
 * next set. `next` says what comes after it ("set 2 of 3", the next exercise).
 */
export function RestTimer({ next }: { next: string }): ReactNode {
  const [, tick] = useState(0);
  const on = rest.end > 0;
  useEffect(() => {
    if (!on) return undefined;
    const t = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(t);
  }, [on]);
  if (!on) return null;
  const left = restLeft();
  return (
    <div className="rest" role="timer" aria-live="off" aria-label="Rest timer">
      <b className="t num">{clockText(left)}</b>
      <span className="lbl">
        Rest
        <br />
        then {next}
      </span>
      <span className="ctl">
        <button type="button" onClick={() => addRest(30)} aria-label="Add 30 seconds">
          +30 s
        </button>
        <button type="button" onClick={endRest}>
          Skip
        </button>
      </span>
      <i className="rb" style={{ width: `${Math.min(100, (left / rest.total) * 100)}%` }} />
    </div>
  );
}

/**
 * The slim "Workout in progress" bar over the tabs while today's workout is minimised: its name and clock (or the rest
 * left), and a tap goes back into it.
 */
export function WorkoutBar(): ReactNode {
  const [, tick] = useState(0),
    t = today(),
    g = workoutUnderWay(t);
  useEffect(() => {
    if (!g) return undefined;
    const i = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(i);
  }, [g]);
  if (!g) return null;
  const name = cfg().workouts[g.choice]?.name ?? 'Workout',
    s = elapsed(t);
  return (
    <div id="wip">
      <button type="button" onClick={() => resumeWorkout()} aria-label={`Workout in progress: ${name}. Open it`}>
        <span className="wipt">
          <span className="cap">Workout in progress</span>
          <b>{name}</b>
        </span>
        <span className="wipc num">
          {rest.end > 0 ? `Rest ${clockText(restLeft())}` : s != null ? clockText(s) : ''}
        </span>
        <ChevronUp />
      </button>
    </div>
  );
}

/** Where the toast goes while a sheet is open: just above the sheet's top edge, or under its header when there is no
 *  room above it; never over its buttons. */
function aboveSheet(toast: HTMLElement | null): CSSProperties | undefined {
  const box = document.querySelector<HTMLElement>('#sheet .in');
  if (!box || !toast) return undefined;
  // Where the sheet comes to rest: its slide-in or a drag moves it only for a moment.
  const y = new DOMMatrixReadOnly(getComputedStyle(box).transform).m42,
    top = box.getBoundingClientRect().top - y,
    root = getComputedStyle(document.documentElement),
    // Where the screen starts while the page is scrolled up under the keyboard, and how much of its foot the keyboard
    // covers (keyboard.ts).
    kbt = Number.parseFloat(root.getPropertyValue('--kbt')) || 0,
    kb = Number.parseFloat(root.getPropertyValue('--kb')) || 0,
    room = top - kbt - 8 - toast.offsetHeight;
  // A full-height sheet leaves no room above it: the toast sits just under the sheet's header, at its usual width,
  // over the top of the sheet's content and never over the header's buttons (200% text, 22 Dec: squeezed between
  // them at the top, it had room for a word a line and Undo was cut off).
  // If the header is so tall that the toast would run off the bottom of the screen, or under the keyboard (200% text,
  // the trainer's long action and title; review, 22 Dec: with the keyboard up it went behind it), it goes up over the
  // title, never over the header's buttons.
  const head = box.querySelector<HTMLElement>('.shead');
  if (room < 8 && head) {
    const keys = Math.max(...[...head.querySelectorAll('.hl, .hr')].map((e) => e.getBoundingClientRect().bottom)),
      under = Math.min(head.getBoundingClientRect().bottom + 4, window.innerHeight - kb - 8 - toast.offsetHeight + y);
    return { top: `${Math.max(keys + 4, under) - y}px`, bottom: 'auto' };
  }
  // No header (none today): at the very top, narrow enough to clear the corners.
  if (room < 8)
    return {
      top: 'calc(var(--kbt, 0px) + env(safe-area-inset-top) + 4px)',
      bottom: 'auto',
      maxWidth: 'calc(100% - 208px)',
    };
  return { bottom: `${window.innerHeight - top + 8}px` };
}

/**
 * How far to lift the toast, off a sheet, so it doesn't cover the screen's main button (`data-main`, as Back to Today
 * on Workout done; final walkthrough N1): just above the button while the button is where the toast would sit, else 0.
 * `lift`: the lift now, to work out where the toast sits without it.
 */
function clearMain(toast: HTMLElement | null, lift: number): number {
  const main = document.querySelector<HTMLElement>('#app [data-main]');
  if (!toast || !main) return 0;
  // Layout boxes, not the slide-in's transform.
  const bottom = toast.offsetTop + toast.offsetHeight + lift,
    top = bottom - toast.offsetHeight,
    b = main.getBoundingClientRect();
  return b.top < bottom && b.bottom > top ? Math.ceil(bottom - b.top + 8) : 0;
}

/** Focus from the keyboard (Tab), not the focus a tap leaves behind. Older Safari lacks :focus-visible: count it. */
function keyFocus(el: Element): boolean {
  try {
    return el.matches(':focus-visible');
  } catch {
    return true;
  }
}

export function Toast(): ReactNode {
  const ref = useRef<HTMLDivElement>(null),
    // The last message, kept on screen while it fades out.
    [last, setLast] = useState(''),
    [pos, setPos] = useState<CSSProperties | undefined>(undefined),
    [lift, setLift] = useState(0),
    lifted = useRef(0);
  // Which sheet is open: a sheet that opens from another (Edit exercise's "How to do it") brings a new header.
  const sheet = ui.sheet ? sheetKey(ui.sheet) : '',
    now = toastMsg,
    // The focus is on the message's Undo: when the message goes, it moves on instead of falling to the page.
    focused = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: toastMsg lives in ui.ts and changes; each new value counts
  useEffect(() => {
    if (now || !focused.current) return;
    focused.current = false;
    const box = document.querySelector<HTMLElement>('#sheet .in'),
      head = document.querySelector<HTMLElement>('#app h1');
    if (!box && head && !head.hasAttribute('tabindex')) head.tabIndex = -1;
    (box ?? head)?.focus({ preventScroll: true });
  }, [now]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: toastMsg lives in ui.ts and changes; each new value counts
  useEffect(() => {
    if (now) {
      setLast(now);
      return undefined;
    }
    const t = setTimeout(() => setLast(''), 120);
    return () => clearTimeout(t);
  }, [now]);
  const msg = now || last,
    out = !now && !!last;
  // Placed again for each message, which can change the toast's height, and for each sheet, whose header is a new one
  // to watch (review, 22 Dec: watching only the first sheet's, the toast stayed put as the next one's header grew).
  useLayoutEffect(() => {
    if (!sheet || !msg) {
      setPos(undefined);
      return undefined;
    }
    const place = (): void => setPos(aboveSheet(ref.current));
    place();
    // Again if the sheet changes height (a step, a message in the form).
    const box = document.querySelector('#sheet .in');
    const ob = typeof ResizeObserver === 'undefined' || !box ? null : new ResizeObserver(place);
    if (box) ob?.observe(box);
    // And if the header grows (a full-height sheet's toast sits under it).
    const head = box?.querySelector('.shead');
    if (head) ob?.observe(head);
    // And if the sheet moves for the keyboard without changing height.
    window.addEventListener(KEYBOARD_MOVED, place);
    return () => {
      ob?.disconnect();
      window.removeEventListener(KEYBOARD_MOVED, place);
    };
  }, [sheet, msg]);
  // Off a sheet, clear of the screen's main button, again as the page scrolls or the screen changes size.
  useLayoutEffect(() => {
    const place = (): void => {
      lifted.current = sheet || !msg ? 0 : clearMain(ref.current, lifted.current);
      setLift(lifted.current);
    };
    place();
    if (sheet || !msg) return undefined;
    window.addEventListener('scroll', place, { passive: true });
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place);
      window.removeEventListener('resize', place);
    };
  }, [sheet, msg]);
  // Ctrl+Z (Cmd+Z on a Mac) runs the Undo on show, from anywhere; not inside a box being typed in, where it undoes
  // the typing.
  const can = !!(now && toastUndo);
  useEffect(() => {
    if (!can) return undefined;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key.toLowerCase() !== 'z' || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
      if ((e.target as Element | null)?.closest?.('input, textarea')) return;
      e.preventDefault();
      runUndo();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [can]);
  return (
    <>
      {/* What is read out only (toast plan, 22 Dec): a change that is there on screen shows no message, and a screen
          reader still hears its words. A new node for each, so the same words said again are read out again. */}
      <div id="said" className="sr" role="status">
        {saidMsg ? <span key={saidN}>{saidMsg}</span> : null}
      </div>
      <div
        id="toast"
        ref={ref}
        className={toastMsg ? 'on' : out ? 'out' : ''}
        role="status"
        style={lift ? { ...pos, marginBottom: lift } : pos}
        // Only a mouse holds it: a finger sends no "left", so a tap would hold it for good. Keyboard focus holds it
        // too, but not the focus a tap leaves behind.
        onPointerEnter={(e) => {
          if (e.pointerType === 'mouse') holdToast(true, 'pointer');
        }}
        onPointerLeave={(e) => {
          if (e.pointerType === 'mouse') holdToast(false, 'pointer');
        }}
        onFocus={(e) => {
          focused.current = true;
          if (keyFocus(e.target)) holdToast(true, 'focus');
        }}
        onBlur={() => {
          focused.current = false;
          holdToast(false, 'focus');
        }}
        // A tap or click on the message itself closes it; Undo does its own thing.
        onClick={(e) => {
          if (!(e.target as Element).closest('button')) closeToast();
        }}
        // From the keyboard, Escape closes it (with its Undo focused).
        // Only the message closes: the sheet behind it, if one is open, stays.
        onKeyDown={(e) => {
          if (e.key !== 'Escape') return;
          e.stopPropagation();
          e.preventDefault();
          closeToast();
        }}
      >
        {msg ? <span>{msg}</span> : null}
        {toastMsg && toastUndo ? (
          <button type="button" onClick={runUndo} aria-keyshortcuts="Control+Z Meta+Z">
            Undo
          </button>
        ) : null}
        {toastMsg && toastAct ? (
          <button type="button" onClick={runToastAct}>
            {toastAct.label}
          </button>
        ) : null}
      </div>
    </>
  );
}
