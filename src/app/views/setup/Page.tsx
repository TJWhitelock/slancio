// One page of the set-up flow (onboarding redesign, 20 Dec; Fable's review M4, M5; mockups 2 and 3): the area's name
// with Back, the progress (no "3 of 7" under the title, readiness R3: its label and total changed as you went), the
// page's question as a heading that takes the focus, its answers, and Next in full colour. Tapped with something
// missing, Next says the first thing and moves to it, and "2 left: Experience, Aim" shows above it (readiness R4: not
// before); it never looks switched off.
import { type CSSProperties, type ReactNode, useEffect, useRef } from 'react';
import type { SetupArea } from '../../../shared/model/types.ts';
import { type Gap, leftLine } from '../../lib/pages.ts';
import { NAME } from './parts.tsx';

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';
/** The control a gap is about: by its data-q, else the field row named by its label. */
export function gapControl(root: ParentNode, g: Gap): HTMLElement | null {
  const at =
    (g.q ? root.querySelector<HTMLElement>(`[data-q="${CSS.escape(g.q)}"]`) : null) ??
    (g.label ? root.querySelector<HTMLElement>(`[data-label="${CSS.escape(g.label)}"]`) : null);
  if (!at) return null;
  return at.matches(FOCUSABLE) ? at : at.querySelector<HTMLElement>(FOCUSABLE);
}

export function PageFrame(p: {
  /** The area, or the habits pages (28 Dec), titled "Habits". */
  area: SetupArea | 'habits';
  /** The page's key (data-page, for tests and the e2e walk). */
  page: string;
  /** The page's question; none: the area's title is the heading. */
  q?: string | undefined;
  /** A short note on the heading's line (Your week's "Usual week, from Mon 4 Jan": no height of its own, so the page
   *  still fits one screen). */
  qNote?: string | null | undefined;
  /** A one-question page not answered yet: a tap on an answer moves on, so there is no Next (and nothing "left"). */
  noNext?: boolean;
  back: { label: string; go: () => void } | null;
  /** What this page is still missing. */
  gaps: readonly Gap[];
  /** What Next said, and a count of the taps, so the same words are read again. */
  said: Gap | null;
  tries: number;
  /** Next was tapped on this page with something missing: what is left is said from then on. */
  tried?: boolean;
  next: () => void;
  nextLabel?: string | undefined;
  /** Save, opened from the last look or Settings: saves from a page before the last. */
  saveAndSee?: (() => void) | undefined;
  /** How far through set-up, 0 to 1 (set-up audit F5): a thin bar with no words; null outside a first run. */
  progress?: number | null | undefined;
  /** Under Next: "Don't plan {area}" on an area's first page. */
  foot?: ReactNode;
  children: ReactNode;
}): ReactNode {
  const ref = useRef<HTMLElement>(null),
    left = p.noNext || !p.tried ? null : leftLine(p.gaps);
  // A new page in the same area: back to the top, the focus on its question (or the title), as a new screen does.
  const shown = useRef(p.page);
  useEffect(() => {
    if (shown.current === p.page) return;
    shown.current = p.page;
    window.scrollTo(0, 0);
    (document.querySelector<HTMLElement>('#fl-q') ?? document.querySelector<HTMLElement>('#fl-h'))?.focus({
      preventScroll: true,
    });
  }, [p.page]);
  // Next with something missing: the focus moves to it (the alert says what it is).
  // biome-ignore lint/correctness/useExhaustiveDependencies: on each tap of Next, not on each new answer
  useEffect(() => {
    const root = ref.current,
      g = p.said;
    if (!g || !root) return;
    // Said as the page opens (no tap yet): after the screen's own focus on its heading.
    if (!p.tries) {
      const t = setTimeout(() => gapControl(root, g)?.focus(), 0);
      return () => clearTimeout(t);
    }
    gapControl(root, g)?.focus();
    return undefined;
  }, [p.tries]);
  return (
    <section ref={ref} className="about flowstep" data-page={p.page} aria-labelledby={p.q ? 'fl-q' : 'fl-h'}>
      <div className="flowtop">
        {p.back ? (
          <button type="button" className="iconbtn" aria-label={p.back.label} onClick={p.back.go}>
            <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
        ) : null}
        <h1 id="fl-h" tabIndex={-1}>
          {p.area === 'habits' ? 'Habits' : NAME[p.area]}
        </h1>
      </div>
      {p.progress != null ? (
        <div
          className="flowbar"
          role="progressbar"
          aria-label="Set-up"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(p.progress * 100)}
        >
          <i className="part" style={{ '--p': `${Math.round(p.progress * 100)}%` } as CSSProperties} />
        </div>
      ) : null}
      {p.q && p.qNote ? (
        <div className="qrow">
          <h2 id="fl-q" className="qh" tabIndex={-1}>
            {p.q}
          </h2>
          <span className="muted qnote">{p.qNote}</span>
        </div>
      ) : p.q ? (
        <h2 id="fl-q" className="qh" tabIndex={-1}>
          {p.q}
        </h2>
      ) : null}
      {p.children}
      {p.said ? (
        <p className="err" role="alert" key={p.tries}>
          {p.said.problem}
        </p>
      ) : null}
      {left ? (
        <p id="fl-left" className="left">
          {left}
        </p>
      ) : null}
      {p.noNext ? null : (
        <button type="button" className="btn" {...(left ? { 'aria-describedby': 'fl-left' } : {})} onClick={p.next}>
          {p.nextLabel ?? 'Next'}
        </button>
      )}
      {p.saveAndSee ? (
        <button type="button" className="btn tonal" onClick={p.saveAndSee}>
          Save
        </button>
      ) : null}
      {p.foot}
    </section>
  );
}
