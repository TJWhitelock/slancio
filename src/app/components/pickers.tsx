// Date, time and choice fields. Times use the phone's own time box (a wheel on an iPhone), which hands back "HH:MM";
// the app prints every time in 24-hour form itself. Dates use our UK calendar (it starts on Monday, and can grey out
// days that can't be picked). Inside a sheet, the calendar and a list of choices open as a second step in place of the
// sheet's body, with a back chevron; on a page (set-up, the study timer), they open in a sheet of their own. All hand
// back the same "YYYY-MM-DD", "HH:MM" and option strings the plan stores.
import { type ReactNode, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { addD, pad, pd, today } from '../../shared/model/dates.ts';
import { fieldDate, monthGrid, monthTitle, spokenDate, validTime } from '../lib/pickers.ts';
import { closeSheet, openSheet } from '../lib/ui.ts';
import { RadioGrid } from './ui.tsx';
import { ChevronDown, ChevronLeft, ChevronRight } from './icons.tsx';
import { SheetPage, useStep } from './sheets/frame.tsx';

const X = (): ReactNode => (
  <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M7 7l10 10M17 7L7 17" />
  </svg>
);

/** The button that shows a field's value and opens its picker. The label and value are read out together. */
function FieldButton(p: {
  label: string;
  shown: string;
  /** Shown greyed, as an empty field. Defaults to when `shown` is "Not set". */
  unset?: boolean;
  /** It opens a sheet of its own (on a page). */
  dialog?: boolean;
  /** Drawn as a chip ("Subject A ⌄"), with no label above it: the study timer's subject (Phase L1). */
  chip?: boolean;
  onClick: () => void;
}): ReactNode {
  const id = useId();
  if (p.chip)
    return (
      <button
        type="button"
        className="chip pickchip"
        aria-label={`${p.label}: ${p.shown}`}
        aria-haspopup={p.dialog ? 'dialog' : undefined}
        onClick={p.onClick}
      >
        <span className="clip">{p.shown}</span>
        <ChevronDown />
      </button>
    );
  return (
    <div className="f">
      <span id={`${id}l`}>{p.label}</span>
      <button
        type="button"
        id={`${id}v`}
        className={`pickbtn${(p.unset ?? p.shown === 'Not set') ? ' unset' : ''}`}
        aria-labelledby={`${id}l ${id}v`}
        aria-haspopup={p.dialog ? 'dialog' : undefined}
        onClick={p.onClick}
      >
        <span className="num">{p.shown}</span>
        <ChevronRight />
      </button>
    </div>
  );
}

/**
 * A 24-hour time in the phone's own time box. Empty is "not set"; an optional time has a clear button. With `lazy`,
 * the new time is handed back when the box is left, Enter is pressed or the field goes off screen (Back straight
 * after turning the wheel), rather than at every turn of the wheel (for a time that is saved to the server as it
 * changes). A required time left empty shows the saved time again.
 */
export function TimeField(p: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  optional?: boolean;
  lazy?: boolean;
}): ReactNode {
  const id = useId(),
    shown = validTime(p.value) ? p.value : '',
    [v, setV] = useState(shown),
    input = useRef<HTMLInputElement>(null);
  useEffect(() => setV(shown), [shown]);
  // What is typed and not yet handed back (lazy only), and the latest of everything commit() reads, so it still
  // works from the cleanup when the field goes away.
  const pending = useRef<string | null>(null),
    now = useRef({ shown, onChange: p.onChange, optional: !!p.optional });
  now.current = { shown, onChange: p.onChange, optional: !!p.optional };
  const commit = useCallback((): void => {
    const x = pending.current,
      c = now.current;
    pending.current = null;
    if (x === null) return;
    if (x !== c.shown && (x || c.optional)) c.onChange(x);
    else setV(c.shown);
  }, []);
  useEffect(() => commit, [commit]);
  // A time box can hold seconds on some phones; the plan keeps hours and minutes.
  const hhmm = (x: string): string => x.slice(0, 5);
  return (
    <div className="f">
      <label htmlFor={id}>{p.label}</label>
      <span className={`timein${p.optional && shown ? ' clr' : ''}`}>
        <input
          id={id}
          ref={input}
          type="time"
          value={p.lazy ? v : shown}
          onChange={(e) => {
            const x = hhmm(e.target.value);
            if (p.lazy) {
              pending.current = x;
              setV(x);
            } else if (x || p.optional || !shown) p.onChange(x);
          }}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit();
          }}
        />
        {p.optional && shown ? (
          <button
            type="button"
            className="iconbtn"
            aria-label={`Clear ${p.label}`}
            onClick={() => {
              pending.current = null;
              setV('');
              p.onChange('');
              // The button goes with the time: the focus stays in the field.
              input.current?.focus();
            }}
          >
            <X />
          </button>
        ) : null}
      </span>
    </div>
  );
}

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

/** A month calendar that starts on Monday. Days outside min to max are greyed out and can't be picked. */
function Calendar(p: {
  label: string;
  value: string;
  min?: string;
  max?: string;
  onPick: (d: string) => void;
  /** Take the focus on opening (below a field on a page; as a step, the sheet gives it). */
  focus?: boolean;
}): ReactNode {
  const t = today(),
    base = pd(p.value || t);
  // It opens on the chosen month (or this month), and nothing changing later (a sync, midnight) moves it.
  const [shown, setShown] = useState({ y: base.getFullYear(), m: base.getMonth() }),
    [focusDay, setFocusDay] = useState(p.value || t),
    grid = useRef<HTMLDivElement>(null),
    moved = useRef(false);
  // Below a field, the chosen day (or today) takes the focus once drawn.
  const first = p.focus;
  useEffect(() => {
    if (!first) return undefined;
    const t = requestAnimationFrame(() => grid.current?.querySelector<HTMLElement>('[data-focus]')?.focus());
    return () => cancelAnimationFrame(t);
  }, [first]);
  // After an arrow key moves to another day (maybe in another month), focus follows it.
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    grid.current?.querySelector<HTMLButtonElement>(`[data-d="${focusDay}"]`)?.focus();
  });
  const allowed = (d: string): boolean => (!p.min || d >= p.min) && (!p.max || d <= p.max);
  const goTo = (d: string): void => {
    const b = pd(d);
    setShown({ y: b.getFullYear(), m: b.getMonth() });
    setFocusDay(d);
    moved.current = true;
  };
  const shift = (n: number): void => {
    const m = shown.m + n;
    setShown({ y: shown.y + Math.floor(m / 12), m: ((m % 12) + 12) % 12 });
  };
  const weeks = monthGrid(shown.y, shown.m),
    inMonth = weeks.flat().filter((d): d is string => !!d),
    tabDay = inMonth.includes(focusDay) ? focusDay : (inMonth.find((d) => d === p.value) ?? inMonth[0]);
  return (
    <div className="cal" role="group" aria-label={`${p.label}: choose a date`}>
      <div className="calh">
        <button type="button" className="iconbtn" aria-label="Previous month" onClick={() => shift(-1)}>
          <ChevronLeft />
        </button>
        <b>{monthTitle(shown.y, shown.m)}</b>
        <button type="button" className="iconbtn" aria-label="Next month" onClick={() => shift(1)}>
          <ChevronRight />
        </button>
      </div>
      <div className="calw" aria-hidden="true">
        {WEEKDAYS.map((w) => (
          <span key={w}>{w}</span>
        ))}
      </div>
      <div className="cald" ref={grid}>
        {weeks.flat().map((d, i) =>
          d ? (
            <button
              type="button"
              key={d}
              data-d={d}
              data-focus={d === tabDay ? true : undefined}
              className={`${d === t ? 'tdy' : ''}${d === p.value ? ' on' : ''}`}
              aria-label={d === p.value ? `${spokenDate(d)}, chosen` : spokenDate(d)}
              aria-current={d === t ? 'date' : undefined}
              aria-disabled={allowed(d) ? undefined : true}
              tabIndex={d === tabDay ? 0 : -1}
              onClick={() => {
                if (allowed(d)) p.onPick(d);
              }}
              onKeyDown={(e) => {
                const step: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 7, ArrowUp: -7 };
                const n = step[e.key];
                if (n !== undefined) {
                  e.preventDefault();
                  goTo(addD(d, n));
                } else if (e.key === 'PageDown' || e.key === 'PageUp') {
                  e.preventDefault();
                  const b = pd(d),
                    to = new Date(b.getFullYear(), b.getMonth() + (e.key === 'PageDown' ? 1 : -1), 1, 12),
                    last = new Date(to.getFullYear(), to.getMonth() + 1, 0, 12).getDate();
                  goTo(`${to.getFullYear()}-${pad(to.getMonth() + 1)}-${pad(Math.min(b.getDate(), last))}`);
                }
              }}
            >
              {pd(d).getDate()}
            </button>
          ) : (
            <span key={`b${i}`} />
          ),
        )}
      </div>
    </div>
  );
}

interface DateProps {
  label: string;
  value: string;
  onChange: (v: string) => void;
  min?: string;
  max?: string;
  optional?: boolean;
}

/** What a field on a page shows in its own sheet: the title, the picker, and Clear for an optional value. */
interface PagePick {
  title: string;
  body: ReactNode;
  clear?: () => void;
}
/** The fields on a page, by id, so the sheet one opens can draw its picker. Each field keeps its entry up to date once
 *  drawn (not while drawing) and takes it away when it goes. */
const pagePicks = new Map<string, PagePick>();
function usePagePick(id: string, pick: PagePick | null): void {
  useLayoutEffect(() => {
    if (pick) pagePicks.set(id, pick);
  });
  useEffect(() => () => void pagePicks.delete(id), [id]);
}

/**
 * The sheet of a field on a page (`id` is the field's): Cancel, the field's name, and Clear for an optional value
 * that is set. Picking saves and closes it; the focus goes back to the field. (Review L7: pickers live in sheets.)
 */
export function PickSheet({ id }: { id: string }): ReactNode {
  const p = pagePicks.get(id);
  // Its field has gone (the page changed under it): close the sheet rather than leave an empty one open.
  useEffect(() => {
    if (!p) closeSheet();
  }, [p]);
  if (!p) return null;
  const { clear } = p;
  return (
    <SheetPage
      title={p.title}
      cancel
      {...(clear
        ? {
            save: {
              l: 'Clear',
              on: () => {
                clear();
                closeSheet();
              },
            },
          }
        : {})}
    >
      {p.body}
    </SheetPage>
  );
}

/**
 * A date from the Monday-first calendar. In a sheet it is a second step, with Clear in the header for an optional date
 * that is set. On a page (set-up) it opens a sheet of its own.
 */
export function DateField(p: DateProps): ReactNode {
  const [open, setOpen] = useState(false),
    id = useId();
  const st = useStep(open, p.label, () => setOpen(false));
  const pick = (d: string): void => {
    p.onChange(d);
    if (st.inSheet) setOpen(false);
    else closeSheet();
  };
  usePagePick(
    id,
    st.inSheet
      ? null
      : {
          title: p.label,
          body: <Calendar {...p} focus onPick={pick} />,
          ...(p.optional && p.value ? { clear: () => p.onChange('') } : {}),
        },
  );
  const clear =
    p.optional && p.value ? (
      <button
        type="button"
        className="btn text sm hb save"
        onClick={() => {
          p.onChange('');
          setOpen(false);
        }}
      >
        Clear
      </button>
    ) : null;
  return (
    <>
      <FieldButton
        label={p.label}
        shown={p.value ? fieldDate(p.value) : 'Not set'}
        dialog={!st.inSheet}
        onClick={() => (st.inSheet ? setOpen(true) : openSheet({ k: 'pick', id }))}
      />
      {st.body ? createPortal(<Calendar {...p} onPick={pick} />, st.body) : null}
      {st.trail && clear ? createPortal(clear, st.trail) : null}
    </>
  );
}

/** A list of choices in a page field's own sheet. It keeps its own choice, so arrow keys show the move at once (the
 *  page under the sheet is redrawn, the sheet is not); a tap, Enter or Space picks and closes. */
function SheetChoices<T extends string>(p: {
  label: string;
  value: T;
  items: readonly { v: T; l: string; off?: boolean }[];
  onChange: (v: T) => void;
}): ReactNode {
  const [v, setV] = useState(p.value),
    box = useRef<HTMLDivElement>(null);
  // The chosen option (or the first) takes the focus once the sheet is open.
  useEffect(() => {
    const t = requestAnimationFrame(() =>
      ['[aria-checked="true"]', '[role="radio"]']
        .map((q) => box.current?.querySelector<HTMLElement>(q))
        .find(Boolean)
        ?.focus(),
    );
    return () => cancelAnimationFrame(t);
  }, []);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: a tap on an option (a real radio) closes the sheet
    // biome-ignore lint/a11y/useKeyWithClickEvents: Enter and Space on an option fire this click too
    <div
      ref={box}
      className="pick choice"
      onClick={(e) => {
        if ((e.target as Element).closest('[role="radio"]:not([aria-disabled="true"])')) closeSheet();
      }}
    >
      <RadioGrid
        items={p.items}
        value={v}
        onPick={(x) => {
          setV(x);
          p.onChange(x);
        }}
        label={p.label}
        cols={1}
        className="optlist"
      />
    </div>
  );
}

/**
 * One choice from a short list, in place of the phone's dropdown: the field shows the choice, and tapping it opens the
 * options (a step in a sheet; a sheet of its own on a page). Arrow keys move the choice; a tap, Enter or Space picks
 * and closes the list. Options marked `off` show greyed out and can't be picked.
 */
export function ChoiceField<T extends string>(p: {
  label: string;
  value: T;
  items: readonly { v: T; l: string; off?: boolean }[];
  onChange: (v: T) => void;
  chip?: boolean;
}): ReactNode {
  const [open, setOpen] = useState(false),
    id = useId();
  const st = useStep(open, p.label, () => setOpen(false));
  usePagePick(id, st.inSheet ? null : { title: p.label, body: <SheetChoices {...p} /> });
  const list = (
    // A plain group with no name of its own: the radio group inside already names the field. (Escape is the step's.)
    // biome-ignore lint/a11y/useKeyWithClickEvents: Enter and Space on an option fire this click too
    <div
      className="pick choice"
      role="group"
      onClick={(e) => {
        // A tap, Enter or Space on an option picks it (and fires a click); arrow keys pick without one.
        if ((e.target as Element).closest('[role="radio"]:not([aria-disabled="true"])')) setOpen(false);
      }}
    >
      <RadioGrid items={p.items} value={p.value} onPick={p.onChange} label={p.label} cols={1} className="optlist" />
    </div>
  );
  return (
    <>
      <FieldButton
        label={p.label}
        shown={p.items.find((x) => x.v === p.value)?.l ?? 'Choose'}
        unset={!p.items.some((x) => x.v === p.value)}
        dialog={!st.inSheet}
        chip={p.chip}
        onClick={() => (st.inSheet ? setOpen(true) : openSheet({ k: 'pick', id }))}
      />
      {st.body ? createPortal(list, st.body) : null}
    </>
  );
}
