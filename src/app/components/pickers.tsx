// Date and time fields that look and work the same on every phone: UK dates ("7 Dec 2026") from a calendar
// that starts on Monday, and 24-hour times in 5-minute steps. Each opens a panel just below it (not a second sheet),
// works by tap and by keyboard, and hands back the same "YYYY-MM-DD" and "HH:MM" strings the plan stores.
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { addD, pad, pd, today } from '../../shared/model/dates.ts';
import {
  fieldDate,
  minuteChoices,
  monthGrid,
  monthTitle,
  setHour,
  setMinute,
  spokenDate,
  validTime,
} from '../lib/pickers.ts';
import { RadioGrid } from './ui.tsx';
import { ChevronLeft, ChevronRight } from './icons.tsx';

/** The button that shows a field's value and opens its panel. The label and value are read out together. */
function FieldButton(p: {
  label: string;
  shown: string;
  /** Shown greyed, as an empty field. Defaults to when `shown` is "Not set". */
  unset?: boolean;
  open: boolean;
  panel: string;
  btnRef: React.RefObject<HTMLButtonElement | null>;
  onClick: () => void;
  onClose: () => void;
}): ReactNode {
  const id = useId();
  return (
    <div className="f">
      <span id={`${id}l`}>{p.label}</span>
      <button
        type="button"
        id={`${id}v`}
        ref={p.btnRef}
        className={`pickbtn${(p.unset ?? p.shown === 'Not set') ? ' unset' : ''}`}
        aria-labelledby={`${id}l ${id}v`}
        aria-expanded={p.open}
        aria-controls={p.open ? p.panel : undefined}
        onClick={p.onClick}
        onKeyDown={(e) => {
          // Escape here closes this field's panel, not the sheet around it.
          if (p.open && e.key === 'Escape') {
            e.stopPropagation();
            p.onClose();
          }
        }}
      >
        <span className="num">{p.shown}</span>
        <svg className="chev" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
    </div>
  );
}

/** Opening a panel closes any other, so two never stack up in a sheet. */
const OPEN = 'slancio-picker-open';

/**
 * Opens and closes a field's panel. Opening scrolls the panel into view (it may start below the fold in a sheet);
 * closing (Done, Escape or a pick) puts focus back on the field.
 */
function usePanel(onOpen?: () => void): {
  open: boolean;
  toggle: () => void;
  close: () => void;
  btnRef: React.RefObject<HTMLButtonElement | null>;
  panelRef: React.RefObject<HTMLDivElement | null>;
  panel: string;
} {
  const [open, setOpen] = useState(false),
    btnRef = useRef<HTMLButtonElement>(null),
    panelRef = useRef<HTMLDivElement>(null),
    panel = useId();
  useEffect(() => {
    if (!open) return undefined;
    panelRef.current?.scrollIntoView?.({ block: 'nearest' });
    const other = (e: Event): void => {
      if ((e as CustomEvent<string>).detail !== panel) setOpen(false);
    };
    window.addEventListener(OPEN, other);
    return () => window.removeEventListener(OPEN, other);
  }, [open, panel]);
  return {
    open,
    toggle: () => {
      if (!open) {
        onOpen?.();
        window.dispatchEvent(new CustomEvent(OPEN, { detail: panel }));
      }
      setOpen(!open);
    },
    close: () => {
      setOpen(false);
      btnRef.current?.focus();
    },
    btnRef,
    panelRef,
    panel,
  };
}

const HOURS = Array.from({ length: 24 }, (_, h) => ({ v: h, l: pad(h) }));

/** A 24-hour time: "18:30", or "Not set" for an optional time with none. */
export function TimeField(p: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  optional?: boolean;
}): ReactNode {
  const pn = usePanel(),
    ok = validTime(p.value);
  return (
    <>
      <FieldButton
        label={p.label}
        shown={ok ? p.value : 'Not set'}
        open={pn.open}
        panel={pn.panel}
        btnRef={pn.btnRef}
        onClick={pn.toggle}
        onClose={pn.close}
      />
      {pn.open ? (
        <div
          ref={pn.panelRef}
          className="pick"
          id={pn.panel}
          role="group"
          aria-label={`${p.label}: choose a time`}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              pn.close();
            }
          }}
        >
          <span className="pickh" aria-hidden="true">
            Hour
          </span>
          <RadioGrid
            items={HOURS}
            value={ok ? Number(p.value.slice(0, 2)) : null}
            onPick={(h) => p.onChange(setHour(p.value, h))}
            label={`${p.label}: hour`}
            cols={6}
            className="pgrid"
          />
          <span className="pickh" aria-hidden="true">
            Minutes
          </span>
          <RadioGrid
            items={minuteChoices(p.value).map((m) => ({ v: m, l: pad(m) }))}
            value={ok ? Number(p.value.slice(3)) : null}
            onPick={(m) => p.onChange(setMinute(p.value, m, new Date().getHours()))}
            label={`${p.label}: minutes`}
            cols={6}
            className="pgrid"
          />
          <div className="btns fill">
            {p.optional ? (
              <button
                type="button"
                className="btn sm ghost"
                onClick={() => {
                  p.onChange('');
                  pn.close();
                }}
              >
                Clear
              </button>
            ) : null}
            <button type="button" className="btn sm" onClick={pn.close}>
              Done
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

/** A date from a month calendar that starts on Monday. Days outside min to max can't be picked. */
export function DateField(p: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  min?: string;
  max?: string;
  optional?: boolean;
}): ReactNode {
  const t = today(),
    base = pd(p.value || t);
  const [shown, setShown] = useState({ y: base.getFullYear(), m: base.getMonth() }),
    [focusDay, setFocusDay] = useState(p.value || t),
    grid = useRef<HTMLDivElement>(null),
    moved = useRef(false);
  // Each time the calendar opens, it shows the chosen month (or this month). Set once on opening, so nothing
  // changing later (a sync, midnight) moves the month someone has gone to.
  const pn = usePanel(() => {
    const b = pd(p.value || today());
    setShown({ y: b.getFullYear(), m: b.getMonth() });
    setFocusDay(p.value || today());
  });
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
    <>
      <FieldButton
        label={p.label}
        shown={p.value ? fieldDate(p.value) : 'Not set'}
        open={pn.open}
        panel={pn.panel}
        btnRef={pn.btnRef}
        onClick={pn.toggle}
        onClose={pn.close}
      />
      {pn.open ? (
        <div
          ref={pn.panelRef}
          className="pick cal"
          id={pn.panel}
          role="group"
          aria-label={`${p.label}: choose a date`}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              pn.close();
            }
          }}
        >
          <div className="calh">
            <button type="button" className="nav" aria-label="Previous month" onClick={() => shift(-1)}>
              <ChevronLeft />
            </button>
            <b>{monthTitle(shown.y, shown.m)}</b>
            <button type="button" className="nav" aria-label="Next month" onClick={() => shift(1)}>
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
                  className={`${d === t ? 'tdy' : ''}${d === p.value ? ' on' : ''}`}
                  aria-label={d === p.value ? `${spokenDate(d)}, chosen` : spokenDate(d)}
                  aria-current={d === t ? 'date' : undefined}
                  aria-disabled={allowed(d) ? undefined : true}
                  tabIndex={d === tabDay ? 0 : -1}
                  onClick={() => {
                    if (!allowed(d)) return;
                    p.onChange(d);
                    pn.close();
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
          <div className="btns fill">
            {p.optional && p.value ? (
              <button
                type="button"
                className="btn sm ghost"
                onClick={() => {
                  p.onChange('');
                  pn.close();
                }}
              >
                Clear
              </button>
            ) : null}
            <button type="button" className="btn sm ghost" onClick={pn.close}>
              Close
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}

/**
 * One choice from a short list, in place of the phone's dropdown: the field shows the choice, and tapping it opens the
 * options just below it, like the date and time fields. Arrow keys move the choice and keep the list open; a tap,
 * Enter or Space picks and closes it; Escape closes it. Options marked `off` show greyed out and can't be picked.
 */
export function ChoiceField<T extends string>(p: {
  label: string;
  value: T;
  items: readonly { v: T; l: string; off?: boolean }[];
  onChange: (v: T) => void;
}): ReactNode {
  const pn = usePanel();
  return (
    <>
      <FieldButton
        label={p.label}
        shown={p.items.find((x) => x.v === p.value)?.l ?? 'Choose'}
        unset={!p.items.some((x) => x.v === p.value)}
        open={pn.open}
        panel={pn.panel}
        btnRef={pn.btnRef}
        onClick={pn.toggle}
        onClose={pn.close}
      />
      {pn.open ? (
        <div
          ref={pn.panelRef}
          className="pick choice"
          id={pn.panel}
          // A plain group with no name of its own: the radio group inside already names the field.
          role="group"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              pn.close();
            }
          }}
          onClick={(e) => {
            // A tap, Enter or Space on an option picks it (and fires a click); arrow keys pick without one.
            if ((e.target as Element).closest('[role="radio"]:not([aria-disabled="true"])')) pn.close();
          }}
        >
          <RadioGrid items={p.items} value={p.value} onPick={p.onChange} label={p.label} cols={1} className="optlist" />
        </div>
      ) : null}
    </>
  );
}
