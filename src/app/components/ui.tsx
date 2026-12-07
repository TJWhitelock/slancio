// Small building blocks shared by every screen.
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { errAt, errMsg, isOpen, toggleOpen } from '../lib/ui.ts';

export const Check = (): ReactNode => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);
export const MoreIcon = (): ReactNode => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
    <circle cx="5" cy="12" r="1.8" />
    <circle cx="12" cy="12" r="1.8" />
    <circle cx="19" cy="12" r="1.8" />
  </svg>
);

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
    <button type="button" ref={p.btnRef} className="rowlink" onClick={p.onClick} aria-expanded={p.expanded}>
      <span>{p.children}</span>
      <svg className="chev" viewBox="0 0 24 24" aria-hidden="true">
        <path d={p.expanded === undefined ? 'M9 6l6 6-6 6' : 'M6 9l6 6 6-6'} />
      </svg>
    </button>
  );
}

/** Adds a little bounce the moment something is ticked. */
export function usePop(on: boolean): string {
  const prev = useRef(on);
  const [pop, setPop] = useState(false);
  useEffect(() => {
    if (on && !prev.current) {
      setPop(true);
      const t = setTimeout(() => setPop(false), 320);
      prev.current = on;
      return () => clearTimeout(t);
    }
    prev.current = on;
    return undefined;
  }, [on]);
  return pop ? ' pop' : '';
}

export function TickBox({ on, variant }: { on: boolean; variant?: 'dashed' | 'dotted' }): ReactNode {
  const pop = usePop(on);
  return (
    <span className={`tick${on ? ' on' : ''}${variant ? ` ${variant}` : ''}${pop}`} aria-hidden="true">
      <Check />
    </span>
  );
}

/**
 * A schedule row. The tick and the words are one real button (so screen readers hear "Wake up, toggle button, pressed"),
 * and the menu is a separate button beside it rather than nested inside.
 */
export function TickRow(p: {
  on: boolean;
  onTap: () => void;
  time?: string;
  label: string;
  sub?: string;
  onMenu?: () => void;
  menuLabel?: string;
}): ReactNode {
  return (
    <li className={`row${p.on ? ' done' : ''}`}>
      <button type="button" className="rowbtn" onClick={p.onTap} aria-pressed={p.on}>
        <TickBox on={p.on} />
        <span className="lbl">
          {p.time ? <span className="time">{p.time}</span> : null}
          <span className="what">{p.label}</span>
          {p.sub ? <small>{p.sub}</small> : null}
        </span>
      </button>
      {p.onMenu ? (
        <button type="button" className="dots" onClick={p.onMenu} aria-label={p.menuLabel ?? `Options for ${p.label}`}>
          <MoreIcon />
        </button>
      ) : null}
    </li>
  );
}

/** A row that is shown but never ticked: a reminder or a spare slot. */
export function InfoRow(p: {
  time?: string;
  label: string;
  sub?: string;
  onMenu?: () => void;
  menuLabel?: string;
  kind: 'note' | 'free';
}): ReactNode {
  return (
    <li className={`row info k-${p.kind}`}>
      <span className="dot" aria-hidden="true" />
      <span className="lbl">
        {p.time ? <span className="time">{p.time}</span> : null}
        <span className="what">{p.label}</span>
        {p.sub ? <small>{p.sub}</small> : null}
      </span>
      {p.onMenu ? (
        <button type="button" className="dots" onClick={p.onMenu} aria-label={p.menuLabel ?? `Options for ${p.label}`}>
          <MoreIcon />
        </button>
      ) : null}
    </li>
  );
}

/** A row that opens an editor. */
export function EditRow(p: { onTap: () => void; children: ReactNode; className?: string; label?: string }): ReactNode {
  return (
    <li className={`row ${p.className ?? ''}`}>
      <button type="button" className="rowbtn" onClick={p.onTap} aria-label={p.label}>
        <span className="lbl">{p.children}</span>
        <span className="dots" aria-hidden="true">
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

export function Chips<T extends string | number>(p: {
  items: readonly { v: T; l: string }[];
  value: T;
  onPick: (v: T) => void;
  label?: string;
  scroll?: boolean;
}): ReactNode {
  return (
    <div className={`chips${p.scroll ? ' scroll' : ''}`} role="group" aria-label={p.label}>
      {p.items.map((it) => (
        <button
          type="button"
          key={String(it.v)}
          className={`chip${it.v === p.value ? ' on' : ''}`}
          aria-pressed={it.v === p.value}
          onClick={() => p.onPick(it.v)}
        >
          {it.l}
        </button>
      ))}
    </div>
  );
}

/**
 * A box that saves itself when you finish typing (on leaving it or pressing Enter), so half-typed values such as
 * "72." are never saved or reformatted mid-word. A date saves as soon as it is picked.
 * With hideLabel the label is only read out (aria-label), for boxes inside a row that already says what they are.
 */
export function SaveOnLeave(p: {
  label: string;
  value: string | number | null | undefined;
  onCommit: (v: string) => void;
  type?: 'text' | 'date' | 'number';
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
  const isNum = p.type === 'number',
    isDate = p.type === 'date';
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
        editing.current = !isDate;
        setTxt(e.target.value);
        if (isDate && e.target.value !== shown) p.onCommit(e.target.value);
      }}
      onBlur={() => {
        editing.current = false;
        if (!isDate && txt !== shown) p.onCommit(txt);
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
  type?: 'text' | 'time' | 'date' | 'number';
  step?: string;
  mode?: 'decimal' | 'numeric';
  placeholder?: string;
  /** Longest text allowed (not used for numbers). */
  max?: number;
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

/** A file chooser with our own button and wording, instead of the browser's "No file chosen". */
export function FilePick({
  inputRef,
  label,
  accept,
}: {
  inputRef: RefObject<HTMLInputElement | null>;
  label: string;
  accept: string;
}): ReactNode {
  const [name, setName] = useState('');
  return (
    <label className="filepick">
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        aria-label={label}
        onChange={(e) => setName(e.target.files?.[0]?.name ?? '')}
      />
      <span className="btn ghost" aria-hidden="true">
        Choose file
      </span>
      <span className="fname" aria-hidden="true">
        {name || 'Nothing chosen yet'}
      </span>
    </label>
  );
}
