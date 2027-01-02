// Small building blocks shared by every screen.
import {
  type CSSProperties,
  Fragment,
  isValidElement,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { ChevronRight, Minus, Plus } from './icons.tsx';
import { stepTo } from '../lib/choice.ts';
import { optionTap } from '../lib/optiontap.ts';
import { errAt, errMsg, isOpen, toggleOpen } from '../lib/ui.ts';
import { type SwipeSpec, useSwipe } from './swipe.tsx';

/** A check mark. Its length is 1 (pathLength), so a tick can draw it in with stroke-dashoffset. */
export const Check = (): ReactNode => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7.5" pathLength={1} />
  </svg>
);
/** A 30px icon tile at the start of a row (review V9). */
export const Tile = ({ children }: { children: ReactNode }): ReactNode => <span className="itile">{children}</span>;
export const MoreIcon = (): ReactNode => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
    <circle cx="5" cy="12" r="1.8" />
    <circle cx="12" cy="12" r="1.8" />
    <circle cx="19" cy="12" r="1.8" />
  </svg>
);

/**
 * A hero card's actions (Phase L1): its one main button, and a "···" beside it for the rest, which opens a sheet. The
 * menu button is a square on the fill, as tall as the main button.
 */
export function HeroActions(p: {
  children: ReactNode;
  menuLabel: string;
  onMenu: () => void;
  /** Beside a small main button (btn sm). */
  small?: boolean;
}): ReactNode {
  return (
    <div className="heroact">
      {p.children}
      <button
        type="button"
        className={`btn tonal more${p.small ? ' sm' : ''}`}
        aria-label={p.menuLabel}
        aria-haspopup="dialog"
        onClick={p.onMenu}
      >
        <MoreIcon />
      </button>
    </div>
  );
}

/**
 * One row of a list, as a button: a leading tick, icon tile or time; the title with an optional line under it; and at
 * the end a value, a chevron (it opens something) or a check (the chosen one of a set, inside ChoiceRows). 52px tall,
 * 60 with a second line. `bad` is for a destructive action (in red). `opener` is the key focus comes back to (see
 * noteOpener in ui.ts).
 */
/** The plain text of a row's title or value: a string, a number, or an element (a clipped span) holding one. */
function plain(n: ReactNode): string | null {
  if (typeof n === 'string' || typeof n === 'number') return String(n);
  if (isValidElement<{ children?: ReactNode }>(n)) return plain(n.props.children);
  return null;
}
/** A row's name with a pause before its value, so screen readers say "Habits, 1 habit", not "Habits 1 habit". */
function spoken(title: ReactNode, value: ReactNode): string | undefined {
  const t = plain(title),
    v = value == null ? null : plain(value);
  return t != null && v != null ? `${t}, ${v}` : undefined;
}

export function RowBtn(p: {
  title: ReactNode;
  meta?: ReactNode;
  lead?: ReactNode;
  value?: ReactNode;
  chevron?: boolean;
  /** One of a set of choices (in ChoiceRows): a radio, checked when it is the current one, with a check at the end. */
  checked?: boolean;
  /** Set-up's look for a pick-one choice (set-up audit F6): the Habits circle, ticked when checked, not a check mark. */
  circle?: boolean;
  bad?: boolean;
  onClick: () => void;
  className?: string;
  label?: string;
  opener?: string;
  haspopup?: boolean;
  btnRef?: RefObject<HTMLButtonElement | null>;
  /** Can't be picked now: shown, read out as dimmed, with `meta` saying why. */
  disabled?: boolean;
}): ReactNode {
  return (
    <button
      type="button"
      ref={p.btnRef}
      className={`row rowb${p.bad ? ' bad' : ''}${p.className ? ` ${p.className}` : ''}`}
      onClick={p.onClick}
      disabled={p.disabled}
      aria-label={p.label ?? (p.meta ? undefined : spoken(p.title, p.value))}
      {...(p.checked === undefined ? {} : { role: 'radio', 'aria-checked': p.checked })}
      aria-haspopup={p.haspopup ? 'dialog' : undefined}
      data-opener={p.opener}
    >
      {p.lead ? <span className="lead">{p.lead}</span> : null}
      <span className="lbl">
        <span className="what">{p.title}</span>
        {p.meta ? <small>{p.meta}</small> : null}
      </span>
      {p.value != null ? <span className="val num">{p.value}</span> : null}
      {p.circle && p.checked !== undefined ? (
        <TickBox on={p.checked} />
      ) : p.checked ? (
        <span className="mark">
          <Check />
        </span>
      ) : null}
      {p.chevron ? <ChevronRight /> : null}
    </button>
  );
}

/**
 * One question on a page of the set-up flow (onboarding redesign, 20 Dec): its answers as rows, each a button that is
 * pressed or not, named by the page's question. Not a radio group, so the arrow keys never change the answer (or
 * move the page on): a tap, Enter or Space picks. `onPick` keeps the answer at once, so its tick shows; `onDone`
 * follows about 180 ms later (the page moves on). A second tap while that runs does nothing, and nothing moves on once
 * the list has gone (lib/optiontap.ts).
 */
export function OptionList<T extends string | number>(p: {
  items: readonly { v: T; l: string; meta?: string }[];
  value: T | null;
  onPick: (v: T) => void;
  onDone?: (v: T) => void;
  /** The id of the question's heading. */
  labelledBy?: string;
  /** Short answers (numbers, Yes and No) as round chips in a row, 44px each (mockup 4). */
  chips?: boolean;
}): ReactNode {
  const [t] = useState(optionTap),
    uid = useId();
  useEffect(() => () => t.stop(), [t]);
  const tap = (v: T): void => t.tap(v, p.onPick, p.onDone);
  if (p.chips)
    return (
      <div className="chips optchips" role="group" aria-labelledby={p.labelledBy ?? 'fl-q'}>
        {p.items.map((it) => {
          const on = it.v === p.value;
          return (
            <button
              key={String(it.v)}
              type="button"
              className={`chip${on ? ' on' : ''}`}
              aria-pressed={on}
              onClick={() => tap(it.v)}
            >
              {it.l}
            </button>
          );
        })}
      </div>
    );
  return (
    <div className="list group optlist" role="group" aria-labelledby={p.labelledBy ?? 'fl-q'}>
      {p.items.map((it, i) => {
        const on = it.v === p.value,
          // The answer is the button's name; its line under it is read after it (owner, 23 Dec: a line under each).
          lid = `${uid}-${i}`;
        return (
          <button
            key={String(it.v)}
            type="button"
            className="row rowb"
            aria-pressed={on}
            {...(it.meta ? { 'aria-labelledby': lid, 'aria-describedby': `${lid}d` } : {})}
            onClick={() => tap(it.v)}
          >
            <span className="lbl">
              <span className="what" {...(it.meta ? { id: lid } : {})}>
                {it.l}
              </span>
              {it.meta ? <small id={`${lid}d`}>{it.meta}</small> : null}
            </span>
            {/* One look for a choice in a list (set-up audit F6): a circle, ticked when picked, as Habits has it. */}
            <TickBox on={on} />
          </button>
        );
      })}
    </div>
  );
}

/**
 * A set of choice rows (RowBtn with `checked`) read out as one group of radios, named `label`. Each choice acts at
 * once when picked, so the arrow keys only move the focus between them (picking stays a tap, Enter or Space).
 */
export function ChoiceRows({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  /** More classes for the list (`group` draws it as a grouped list on a page). */
  className?: string;
}): ReactNode {
  const ref = useRef<HTMLDivElement>(null);
  // One tab stop for the group, as for any radio group: the checked choice, or the first when none is.
  useLayoutEffect(() => {
    const all = [...(ref.current?.querySelectorAll<HTMLElement>('[role="radio"]') ?? [])],
      on = all.find((r) => r.getAttribute('aria-checked') === 'true') ?? all[0];
    for (const r of all) r.tabIndex = r === on ? 0 : -1;
  });
  return (
    <div
      ref={ref}
      className={className ? `list ${className}` : 'list'}
      role="radiogroup"
      aria-label={label}
      onKeyDown={(e) => {
        const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
        if (!d) return;
        const all = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')],
          at = all.indexOf(document.activeElement as HTMLElement);
        if (at < 0) return;
        e.preventDefault();
        const to = all[(at + d + all.length) % all.length];
        if (!to) return;
        // The tab stop moves with the focus.
        for (const r of all) r.tabIndex = r === to ? 0 : -1;
        to.focus();
      }}
    >
      {children}
    </div>
  );
}

/**
 * A full-width row that opens something (with ›) or shows and hides something (with a chevron that turns), in place
 * of a small coloured text link: easier to see and to hit.
 */
export function RowLink(p: {
  children: ReactNode;
  onClick: () => void;
  expanded?: boolean;
  btnRef?: RefObject<HTMLButtonElement | null>;
}): ReactNode {
  return (
    <button type="button" ref={p.btnRef} className="row rowb rowlink" onClick={p.onClick} aria-expanded={p.expanded}>
      <span className="lbl">
        <span className="what">{p.children}</span>
      </span>
      <svg className="chev" viewBox="0 0 24 24" aria-hidden="true">
        <path d={p.expanded === undefined ? 'M9 6l6 6-6 6' : 'M6 9l6 6 6-6'} />
      </svg>
    </button>
  );
}

/** The radio group (by its label) whose new choice should take focus once drawn: a choice can redraw the screen. */
let focusChoice: string | null = null;

/** How many of a grid's options sit on its first row as drawn (1 when that is all of them: a single row steps one at a
 *  time), or `fallback` when nothing is laid out (no layout to read). */
function onScreenRow(grid: HTMLElement | null, fallback: number): number {
  const rs = [...(grid?.querySelectorAll('[role="radio"]') ?? [])].map((b) => b.getBoundingClientRect());
  const top = rs[0]?.top;
  if (top === undefined || !rs.some((r) => r.height)) return fallback;
  const n = rs.filter((r) => Math.abs(r.top - top) < 1).length;
  return n < rs.length ? n : 1;
}

/**
 * One choice from a set, as radio buttons: screen readers hear "3 months, radio, 2 of 3, checked". Arrow keys move
 * the choice (left, right, and up and down by a row), Home and End go to the ends, and only the chosen one is in the
 * tab order. `cols` lays the options out in rows; without it they sit in one row.
 */
export function RadioGrid<T extends string | number>(p: {
  /** `off` options are shown but can't be picked, and the arrow keys pass over them. `aria`, when given, is read out
   *  instead of `l` (Schedule's "Wed" is read as "Wednesday"). `sub` follows `l` in lighter type (the Dish row's
   *  counts). `head` starts a run of chips with a small heading on its own line (set-up's Add a session: "Your cardio",
   *  then "Others"); the group stays one radio group, in that order. */
  items: readonly { v: T; l: string; off?: boolean; aria?: string; dot?: string; sub?: string; head?: string }[];
  value: T | null;
  onPick: (v: T) => void;
  label: string;
  cols?: number;
  className?: string;
  /** Lay the options out as chips that wrap onto more lines (for many or long options), not a grid. */
  wrap?: boolean;
  /** An error or hint read with the group. */
  describedBy?: string;
}): ReactNode {
  const ref = useRef<HTMLDivElement>(null),
    n = p.items.length,
    cols = p.cols ?? n,
    at = p.items.findIndex((x) => x.v === p.value),
    first = p.items.findIndex((x) => !x.off),
    row = cols < n ? cols : 1;
  // After an arrow key picks, focus follows the choice, even when the pick redrew the whole screen. Before the browser
  // draws (a layout effect): an effect left over from an earlier draw would otherwise take the flag and focus the
  // choice before it.
  useLayoutEffect(() => {
    if (focusChoice !== p.label) return;
    focusChoice = null;
    ref.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
  });
  const move = (i: number, d: number): void => {
    const to = stepTo(
        p.items.map((x) => !!x.off),
        i,
        d,
      ),
      it = p.items[to];
    if (!it) return;
    if (it.v !== p.value) {
      focusChoice = p.label;
      p.onPick(it.v);
    } else ref.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[to]?.focus();
  };
  const cls = p.className ?? (p.wrap ? 'chips' : 'seg'),
    // A segmented control in one row (`onerow`: its 44px tap area, chosen or not, final review S9) has a thumb that
    // slides to the choice (see .seg in styles.css).
    onerow = cls.split(' ').includes('seg') && cols >= n,
    thumb = onerow && at >= 0;
  return (
    <div
      ref={ref}
      className={`${cls}${onerow ? ' onerow' : ''}${thumb ? ' thumb' : ''}`}
      role="radiogroup"
      aria-label={p.label}
      aria-describedby={p.describedBy}
      style={
        p.wrap
          ? undefined
          : ({
              gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
              '--n': n,
              '--at': Math.max(0, at),
            } as CSSProperties)
      }
    >
      {p.items.map((it, i) => {
        const on = i === at;
        return (
          <Fragment key={String(it.v)}>
            {it.head ? (
              <span className="rghead" aria-hidden="true">
                {it.head}
              </span>
            ) : null}
            <button
              type="button"
              role="radio"
              aria-checked={on}
              aria-disabled={it.off && !on ? true : undefined}
              className={`${p.wrap ? 'chip' : ''}${on ? ' on' : ''}`.trim()}
              tabIndex={on || (at < 0 && i === first) ? 0 : -1}
              onClick={() => {
                if (!it.off || on) p.onPick(it.v);
              }}
              onKeyDown={(e) => {
                // Up and Down move a row in a grid, and one step in a single row (as in any radio group). The row is the
                // one on screen: at large text CSS can lay a grid out in fewer columns, or one per row.
                const r = p.wrap ? row : onScreenRow(ref.current, row);
                const step: Record<string, number> = {
                  ArrowRight: 1,
                  ArrowLeft: -1,
                  ArrowDown: r,
                  ArrowUp: -r,
                  Home: -n,
                  End: n,
                };
                const d = step[e.key];
                if (d === undefined || e.altKey || e.metaKey || e.ctrlKey) return;
                e.preventDefault();
                move(i, d);
              }}
              aria-label={it.aria}
            >
              {it.dot ? <span className="swatch" style={{ background: it.dot }} aria-hidden="true" /> : null}
              {it.l}
              {it.sub !== undefined ? (
                <>
                  {' '}
                  <small>{it.sub}</small>
                </>
              ) : null}
            </button>
          </Fragment>
        );
      })}
    </div>
  );
}

/**
 * The tick: a 24px ring that fills green with a check that draws itself (styles.css, .tick). `sq` is the 44px square
 * kind for set rows. Dashed is a workout not started yet; dotted, something skipped or moved.
 */
export function TickBox({ on, variant, sq }: { on: boolean; variant?: 'dashed' | 'dotted'; sq?: boolean }): ReactNode {
  return (
    <span className={`tick${sq ? ' sq' : ''}${on ? ' on' : ''}${variant ? ` ${variant}` : ''}`} aria-hidden="true">
      <Check />
    </span>
  );
}

/** Today's time column: the start time in a schedule row (blank for something with no time). */
export const At = ({ at }: { at?: string }): ReactNode => (at == null ? null : <span className="at num">{at}</span>);
/** The line under a row's title, with an 8px dot in the area's colour when it belongs to one. */
export const Meta = ({ sub, area }: { sub?: ReactNode; area?: string }): ReactNode =>
  sub ? (
    <small className="num">
      {area ? <i className={`tag s-${area}`} aria-hidden="true" /> : null}
      {sub}
    </small>
  ) : null;

/**
 * A schedule row. The tick and the words are one real button (so screen readers hear "Wake up, toggle button, pressed"),
 * and the menu is a separate button beside it rather than nested inside. In Today's schedule, `at` puts the start time
 * in a column of its own before the tick, and `area` adds the area's dot to the line under the title.
 */
export function TickRow(p: {
  on: boolean;
  onTap: () => void;
  time?: string;
  at?: string;
  label: string;
  sub?: ReactNode;
  area?: string;
  onMenu?: () => void;
  menuLabel?: string;
  className?: string;
  /** Today's schedule: what a swipe does (swipe.tsx). Each of its actions is also in the menu. */
  swipe?: SwipeSpec;
}): ReactNode {
  const sw = useSwipe(p.swipe);
  return (
    <li className={`row${p.on ? ' done' : ''}${p.className ? ` ${p.className}` : ''}${sw.cls}`} {...sw.li}>
      <button type="button" className="rowbtn" onClick={p.onTap} aria-pressed={p.on}>
        <At at={p.at} />
        <TickBox on={p.on} />
        <span className="lbl">
          {p.time ? <span className="time">{p.time}</span> : null}
          <span className="what">{p.label}</span>
          <Meta sub={p.sub} area={p.area} />
        </span>
      </button>
      {p.onMenu ? (
        <button
          type="button"
          className="iconbtn dots"
          onClick={p.onMenu}
          aria-haspopup="dialog"
          aria-label={p.menuLabel ?? `Options for ${p.label}`}
        >
          <MoreIcon />
        </button>
      ) : null}
      {sw.trays}
    </li>
  );
}

/**
 * A row that is shown but never ticked: a reminder or a spare slot. It has no "···": with `onMenu`, the whole row is a
 * button that opens its menu (design review: notes have no tick or menu of their own).
 */
export function InfoRow(p: {
  time?: string;
  at?: string;
  label: string;
  sub?: string;
  onMenu?: () => void;
  kind: 'note' | 'free';
  className?: string;
  swipe?: SwipeSpec;
}): ReactNode {
  const sw = useSwipe(p.swipe);
  const body = (
    <>
      <At at={p.at} />
      <span className="dot" aria-hidden="true" />
      <span className="lbl">
        {p.time ? <span className="time">{p.time}</span> : null}
        <span className="what">{p.label}</span>
        {p.sub ? <small>{p.sub}</small> : null}
      </span>
    </>
  );
  return (
    <li className={`row info k-${p.kind}${p.className ? ` ${p.className}` : ''}${sw.cls}`} {...sw.li}>
      {p.onMenu ? (
        <button type="button" className="rowbtn" aria-haspopup="dialog" onClick={p.onMenu}>
          {body}
        </button>
      ) : (
        body
      )}
      {sw.trays}
    </li>
  );
}

/** A row that opens an editor. */
export function EditRow(p: { onTap: () => void; children: ReactNode; className?: string; label?: string }): ReactNode {
  return (
    <li className={`row ${p.className ?? ''}`}>
      <button type="button" className="rowbtn" onClick={p.onTap} aria-label={p.label}>
        <span className="lbl">{p.children}</span>
        <span className="iconbtn dots" aria-hidden="true">
          <MoreIcon />
        </span>
      </button>
    </li>
  );
}

/** A card that opens and closes when its title is tapped. */
export function Acc(p: {
  k: string;
  title: ReactNode;
  sum?: ReactNode;
  def?: boolean;
  children: ReactNode;
  h?: 2 | 3;
}): ReactNode {
  const o = isOpen(p.k, !!p.def),
    H = p.h === 3 ? 'h3' : 'h2';
  return (
    <section className={`card acc${o ? ' open' : ''}`} aria-labelledby={`h-${p.k}`}>
      <H className="acch-h">
        <button
          type="button"
          className="acch"
          id={`h-${p.k}`}
          onClick={() => toggleOpen(p.k, o)}
          aria-expanded={o}
          aria-controls={`b-${p.k}`}
        >
          <span className="tt">{p.title}</span>
          {p.sum != null ? <span className="sum num">{p.sum}</span> : null}
          {o ? <Minus /> : <Plus />}
        </button>
      </H>
      {o ? (
        <div className="accb" id={`b-${p.k}`}>
          {p.children}
        </div>
      ) : null}
    </section>
  );
}

export function Bar({ v, t, ok }: { v: number; t: number; ok?: boolean }): ReactNode {
  const pct = t > 0 ? Math.min(100, (v / t) * 100) : 100;
  return (
    <div className={`bar${(ok ?? v >= t) ? ' ok' : ''}`}>
      <b style={{ width: `${pct}%` }} />
    </div>
  );
}

/**
 * A box that saves itself when you finish typing (on leaving it or pressing Enter), so half-typed values such as
 * "72." are never saved or reformatted mid-word. (Dates have their own field: DateField in pickers.tsx.)
 * With hideLabel the label is only read out (aria-label), for boxes inside a row that already says what they are.
 */
export function SaveOnLeave(p: {
  label: string;
  value: string | number | null | undefined;
  onCommit: (v: string) => void;
  type?: 'text' | 'number';
  step?: string;
  mode?: 'decimal' | 'numeric';
  placeholder?: string;
  hideLabel?: boolean;
  id?: string;
  className?: string;
}): ReactNode {
  const shown = p.value == null ? '' : String(p.value);
  const [txt, setTxt] = useState(shown);
  const editing = useRef(false);
  useEffect(() => {
    if (!editing.current) setTxt(shown);
  }, [shown]);
  // The box can go while it is being typed in, with no blur first (Android's back with the keyboard up, a page
  // change): what was typed is saved then too. The latest values are read from a ref, as the cleanup runs once.
  const live = useRef({ txt, shown, onCommit: p.onCommit });
  live.current = { txt, shown, onCommit: p.onCommit };
  useEffect(
    () => () => {
      const l = live.current;
      if (editing.current && l.txt !== l.shown) l.onCommit(l.txt);
    },
    [],
  );
  const isNum = p.type === 'number';
  const input = (
    <input
      id={p.id}
      className={p.className}
      type={p.type ?? 'text'}
      inputMode={isNum ? (p.mode ?? 'decimal') : undefined}
      step={isNum ? (p.step ?? 'any') : p.step}
      placeholder={p.placeholder}
      value={txt}
      aria-label={p.hideLabel ? p.label : undefined}
      onFocus={() => {
        editing.current = true;
      }}
      onChange={(e) => {
        editing.current = true;
        setTxt(e.target.value);
      }}
      onBlur={() => {
        editing.current = false;
        if (txt !== shown) p.onCommit(txt);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
      }}
    />
  );
  if (p.hideLabel) return input;
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the input is inside the label (built just above)
    <label className="f">
      {p.label}
      {input}
    </label>
  );
}

export const Empty = ({ children }: { children: ReactNode }): ReactNode => <div className="empty">{children}</div>;

/** A labelled box for forms that have their own Save button. */
export function Input(p: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: 'text' | 'number';
  step?: string;
  mode?: 'decimal' | 'numeric';
  placeholder?: string;
  /** Longest text allowed (not used for numbers). */
  max?: number;
  /** What the browser may fill in (Phase L2: the name). */
  autoComplete?: string;
  /** The box's id, whether it is refused as it stands, and the words that say why (calorie floors, 17 Dec). */
  id?: string;
  invalid?: boolean;
  describedBy?: string;
}): ReactNode {
  const isNum = p.type === 'number';
  return (
    <label className="f">
      {p.label}
      <input
        type={p.type ?? 'text'}
        inputMode={isNum ? (p.mode ?? 'decimal') : undefined}
        step={isNum ? (p.step ?? 'any') : undefined}
        maxLength={isNum ? undefined : (p.max ?? 120)}
        placeholder={p.placeholder}
        autoComplete={p.autoComplete}
        id={p.id}
        aria-invalid={p.invalid || undefined}
        aria-describedby={p.describedBy}
        value={p.value}
        onChange={(e) => p.onChange(e.target.value)}
      />
    </label>
  );
}

/** Shows the last problem with a form, where the person is looking. role=alert makes screen readers say it at once. */
export function FormError({ at = 'sheet' }: { at?: string }): ReactNode {
  const ref = useRef<HTMLParagraphElement>(null);
  const show = !!errMsg && errAt === at;
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new message (errMsg) should scroll into view again
  useEffect(() => {
    if (show) ref.current?.scrollIntoView?.({ block: 'nearest' });
  }, [show, errMsg]);
  return show ? (
    <p className="err" role="alert" ref={ref}>
      {errMsg}
    </p>
  ) : null;
}
