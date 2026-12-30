// The one sheet. Every edit form, menu and picker opens in it: a grabber, a header row (Cancel · title · Save), and a
// body that scrolls under the header. Two heights: `auto` (up to 60% of the screen) for menus and short forms, `full`
// (up to just under the status bar) for long ones. It can be dragged down by the grabber or the header to close it.
// A picker inside a sheet (a choice, a date) opens as a second step that replaces the body, with a back chevron.
import {
  createContext,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { closeSheet, closeStep, openStep } from '../../lib/ui.ts';
import { ChevronLeft } from '../icons.tsx';
import { FormError } from '../ui.tsx';

/** The step on show in place of the sheet's body: its title, and how to go back from it. */
interface StepReg {
  title: string;
  back: () => void;
}
interface Ctx {
  /** Where an open step draws its body, and its action in the header (Clear, for a date). */
  body: HTMLDivElement | null;
  trail: HTMLSpanElement | null;
  show: (s: StepReg | null) => void;
}
const SheetCtx = createContext<Ctx | null>(null);

/**
 * For a picker field: while `open`, it is the sheet's step. Returns where to draw the step's body and its header
 * action (with createPortal), or nulls outside a sheet, where the field opens its own way.
 */
export function useStep(
  open: boolean,
  title: string,
  back: () => void,
): { inSheet: boolean; body: HTMLDivElement | null; trail: HTMLSpanElement | null } {
  const ctx = useContext(SheetCtx),
    backRef = useRef(back);
  backRef.current = back;
  const show = ctx?.show;
  useEffect(() => {
    if (!open || !show) return undefined;
    const back = (): void => backRef.current();
    show({ title, back });
    // Its own history entry, so the phone's Back closes the step and not the sheet.
    openStep(back);
    return () => {
      show(null);
      closeStep();
    };
  }, [open, show, title]);
  return { inSheet: !!ctx, body: open ? (ctx?.body ?? null) : null, trail: open ? (ctx?.trail ?? null) : null };
}

/**
 * A second step of a sheet, drawn in place of its body while `open`, with a back chevron (and Escape) calling
 * `onBack`. `trail` goes at the end of the header. (SheetPage moves the focus in and back out.)
 */
export function Step(p: {
  open: boolean;
  title: string;
  onBack: () => void;
  trail?: ReactNode;
  children: ReactNode;
}): ReactNode {
  const st = useStep(p.open, p.title, p.onBack);
  return (
    <>
      {st.body ? createPortal(p.children, st.body) : null}
      {st.trail && p.trail ? createPortal(p.trail, st.trail) : null}
    </>
  );
}

/** The header's main action: Save (or Add, Restore…) for a form; Done for a sheet whose changes are already made. */
export interface SheetAction {
  l: string;
  on: () => void;
  off?: boolean;
}

/**
 * What a sheet draws: its header and body. `cancel` puts Cancel at the start (default: when there is a Save);
 * `lead` replaces it (the demo's way back to the exercise). With `done`, Done at the end just closes the sheet; with
 * `close`, Close does, for a sheet of links with nothing to finish (end-to-end review #18, 28 Dec).
 */
export function SheetPage(p: {
  title: string;
  save?: SheetAction;
  done?: boolean;
  close?: boolean;
  cancel?: boolean;
  lead?: ReactNode;
  size?: 'auto' | 'full';
  /** An i button beside the title (habits set-up, 28 Dec: the Steps background), opened only by choice. */
  info?: { label: string; on: () => void } | undefined;
  children: ReactNode;
}): ReactNode {
  const [body, setBody] = useState<HTMLDivElement | null>(null),
    [trail, setTrail] = useState<HTMLSpanElement | null>(null),
    [step, setStep] = useState<StepReg | null>(null);
  // Where the focus was when a step opened (the field or row that opened it), to go back to.
  const from = useRef<HTMLElement | null>(null),
    page = useRef<HTMLDivElement>(null),
    // While a step is open the sheet keeps at least the height it had, so a short step does not make it jump down.
    [minH, setMinH] = useState<number | undefined>(undefined);
  const show = useCallback((s: StepReg | null) => {
    if (s) {
      from.current = document.activeElement as HTMLElement | null;
      setMinH(page.current?.offsetHeight);
    } else setMinH(undefined);
    setStep(s);
  }, []);
  // Once a step is on screen, focus goes to its chosen item ([data-focus], a checked option) or its first control;
  // once the body is back, to what opened the step.
  const on = !!step;
  useEffect(() => {
    if (on && body)
      // In that order of preference (one querySelector would take whichever comes first on screen).
      ['[data-focus]', '[aria-checked="true"]', 'button:not([disabled]), input, textarea']
        .map((q) => body.querySelector<HTMLElement>(q))
        .find(Boolean)
        ?.focus();
    else if (from.current) {
      const el = from.current;
      from.current = null;
      if (el.isConnected) el.focus();
    }
  }, [on, body]);
  const cancel = p.cancel ?? (!!p.save || !(p.done || p.close));
  // Escape on a step goes back to the sheet's body; on the body, the sheet's own handler closes it.
  const onKey = (e: ReactKeyboardEvent): void => {
    if (step && e.key === 'Escape') {
      e.stopPropagation();
      e.preventDefault();
      step.back();
    }
  };
  return (
    <SheetCtx.Provider value={{ body, trail, show }}>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: Escape is handled for the whole sheet here; the controls inside are real buttons */}
      <div
        className={`spage ${p.size ?? 'auto'}`}
        ref={page}
        style={minH ? { minHeight: minH } : undefined}
        onKeyDown={onKey}
      >
        <header className="shead">
          <span className="hl">
            {step ? (
              <button type="button" className="iconbtn" aria-label={`Back to ${p.title}`} onClick={step.back}>
                <ChevronLeft />
              </button>
            ) : (
              (p.lead ??
              (cancel ? (
                <button type="button" className="btn text sm hb" onClick={closeSheet}>
                  Cancel
                </button>
              ) : null))
            )}
          </span>
          <h2 id="sheet-title">
            {step ? step.title : p.title}
            {p.info && !step ? (
              <button type="button" className="iconbtn info" aria-label={p.info.label} onClick={p.info.on}>
                <span aria-hidden="true">i</span>
              </button>
            ) : null}
          </h2>
          <span className="hr">
            <span ref={setTrail} className="steptrail" hidden={!step} />
            {step ? null : p.save ? (
              <button type="button" className="btn text sm hb save" disabled={p.save.off} onClick={p.save.on}>
                {p.save.l}
              </button>
            ) : p.done || p.close ? (
              <button type="button" className="btn text sm hb save" onClick={closeSheet}>
                {p.close ? 'Close' : 'Done'}
              </button>
            ) : null}
          </span>
        </header>
        <FormError />
        <div className="sbody" hidden={!!step}>
          {p.children}
        </div>
        <div className="sbody" ref={setBody} hidden={!step} />
      </div>
    </SheetCtx.Provider>
  );
}

/** Something you can drag: the grabber and the header. Buttons in the header still take a plain tap. */
const DRAG = '.grab, .shead';

/**
 * Drags the sheet down with the finger, from the grabber or the header. Let go past 30% of its height, or flicked
 * faster than 500 px a second, it closes (and its copy slides on down: see Sheet in index.tsx); otherwise it springs
 * back. One finger at a time: other pointers are ignored. The height is read once per drag and the sheet is moved
 * once a frame, and the scrim fades by opacity, so following the finger stays smooth.
 */
export function useDragToClose(box: RefObject<HTMLDivElement | null>, scrim: RefObject<HTMLDivElement | null>) {
  const d = useRef<{ id: number; y0: number; y: number; t: number; v: number; on: boolean; h: number } | null>(null),
    moved = useRef(false),
    frame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  const set = (y: number, h: number, animate: boolean): void => {
    const el = box.current;
    if (!el) return;
    el.style.transition = animate ? 'transform var(--d2) var(--ease-out)' : 'none';
    el.style.transform = y ? `translateY(${y}px)` : '';
    const s = scrim.current?.style;
    if (s) {
      s.setProperty('--scrim-t', animate ? 'var(--d2)' : '0s');
      if (y) s.setProperty('--scrim', String(Math.max(0, 1 - y / h)));
      else s.removeProperty('--scrim');
    }
  };
  const end = (g: NonNullable<typeof d.current>, close: boolean): void => {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    if (close) closeSheet();
    else set(0, g.h, true);
  };
  return {
    onPointerDown: (e: ReactPointerEvent): void => {
      if (d.current || e.button !== 0) return;
      // A new press anywhere in the sheet is a new tap: a drag that closed the last sheet must not swallow it.
      moved.current = false;
      if (!(e.target as Element).closest(DRAG)) return;
      d.current = { id: e.pointerId, y0: e.clientY, y: 0, t: e.timeStamp, v: 0, on: false, h: 1 };
    },
    onPointerMove: (e: ReactPointerEvent): void => {
      const g = d.current;
      if (!g || g.id !== e.pointerId) return;
      const y = Math.max(0, e.clientY - g.y0);
      // A few pixels of wobble is still a tap.
      if (!g.on && Math.abs(e.clientY - g.y0) < 6) return;
      if (!g.on) {
        g.on = true;
        g.h = box.current?.offsetHeight || 1;
        moved.current = true;
        (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
      }
      const dt = e.timeStamp - g.t;
      if (dt > 0) g.v = ((y - g.y) / dt) * 1000;
      g.y = y;
      g.t = e.timeStamp;
      if (!frame.current)
        frame.current = requestAnimationFrame(() => {
          frame.current = 0;
          if (d.current === g) set(g.y, g.h, false);
        });
    },
    onPointerUp: (e: ReactPointerEvent): void => {
      const g = d.current;
      if (!g || g.id !== e.pointerId) return;
      d.current = null;
      if (g.on) end(g, g.y > g.h * 0.3 || g.v > 500);
    },
    onPointerCancel: (e: ReactPointerEvent): void => {
      const g = d.current;
      if (!g || g.id !== e.pointerId) return;
      d.current = null;
      if (g.on) end(g, false);
    },
    /** A drag that ends over a header button is not a tap on it. */
    onClickCapture: (e: ReactMouseEvent): void => {
      if (moved.current) {
        moved.current = false;
        e.stopPropagation();
        e.preventDefault();
      }
    },
  };
}

/** Keeps Tab and Shift+Tab inside the sheet, going round from the last control to the first and back. */
export function trapTab(e: KeyboardEvent, box: HTMLElement | null): void {
  if (e.key !== 'Tab' || !box) return;
  const all = [
    ...box.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])',
    ),
  ].filter((x) => x.getClientRects().length > 0 && !x.closest('[hidden]'));
  // A message's Undo, outside the sheet, is in the round too, so it can be reached while the sheet is open.
  const undo = document.querySelector<HTMLElement>('#toast.on button');
  if (undo) all.push(undo);
  const first = all[0],
    last = all.at(-1);
  if (!first || !last) return;
  const a = document.activeElement;
  const inside = box.contains(a) || a === undo;
  if (e.shiftKey && (a === first || a === box || !inside)) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && (a === last || !inside)) {
    e.preventDefault();
    first.focus();
  }
}
