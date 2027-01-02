// Date, time and choice fields. Times use our own wheels, hours and minutes in 5-minute steps (owner, 16 Dec), which
// hand back "HH:MM" in 24-hour form. Dates use our UK calendar (it starts on Monday, and can grey out
// days that can't be picked). Inside a sheet, the calendar and a list of choices open as a second step in place of the
// sheet's body, with a back chevron; on a page (set-up, the study timer), they open in a sheet of their own. All hand
// back the same "YYYY-MM-DD", "HH:MM" and option strings the plan stores.
import {
  type ReactNode,
  type TouchEvent,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { addD, pad, pd, today } from '../../shared/model/dates.ts';
import {
  fieldDate,
  timeFrom,
  monthGrid,
  monthName,
  monthTitle,
  rememberTime,
  spokenDate,
  startTime,
  validTime,
} from '../lib/pickers.ts';
import { bornText, bornYears } from '../lib/born.ts';
import { closeSheet, openSheet } from '../lib/ui.ts';
import { RadioGrid } from './ui.tsx';
import { ChevronDown, ChevronLeft, ChevronRight } from './icons.tsx';
import { SheetPage, useStep } from './sheets/frame.tsx';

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
  /** A line under the label (caption size), read as the field's description. */
  sub?: string;
  /** The id of a hint drawn elsewhere (under the field), read as its description too. */
  describedBy?: string;
  onClick: () => void;
}): ReactNode {
  const id = useId(),
    desc = [p.sub ? `${id}s` : '', p.describedBy ?? ''].filter(Boolean).join(' ');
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
    // Named by its label, so the set-up flow's Next can move to it when it is what is missing (20 Dec).
    <div className="f" data-label={p.label}>
      {p.sub ? (
        <span>
          <span id={`${id}l`}>{p.label}</span>
          <small className="fsub" id={`${id}s`}>
            {p.sub}
          </small>
        </span>
      ) : (
        <span id={`${id}l`}>{p.label}</span>
      )}
      <button
        type="button"
        id={`${id}v`}
        className={`pickbtn${(p.unset ?? p.shown === 'Not set') ? ' unset' : ''}`}
        aria-labelledby={`${id}l ${id}v`}
        aria-describedby={desc || undefined}
        aria-haspopup={p.dialog ? 'dialog' : undefined}
        onClick={p.onClick}
      >
        <span className="num">{p.shown}</span>
        <ChevronRight />
      </button>
    </div>
  );
}

/** Rows a wheel shows at once (the chosen one in the middle), and each row's height in px (a 44px target). */
const ROWS = 5,
  ROW = 44;
/** One wheel of the time picker: a spin button over a list that snaps to a row. A tap on a row picks it; the arrow
 *  keys, Page Up and Page Down and Home and End move it. The list is drawn for the eye; the spin button speaks. */
function Wheel(p: {
  label: string;
  values: readonly number[];
  value: number;
  page: number;
  /** The wheel a sheet's step puts the focus on when it opens. */
  first?: boolean;
  /** How a value is shown and read out (default two digits: "07"). */
  show?: (v: number) => string;
  onChange: (v: number) => void;
}): ReactNode {
  const show = p.show ?? pad;
  const list = useRef<HTMLDivElement>(null),
    i = Math.max(0, p.values.indexOf(p.value)),
    // Where code is moving the list to (a tap, a key, a new value), so its own scroll events on the way don't hand a
    // value back mid-way. It ends when the list gets there or a person takes hold of it: not after a set time, which a
    // slow glide on a busy phone outran, picking the rows it passed (flaky e2e, 22 Dec). Should it never quite get there
    // (a row a pixel out of reach at an odd zoom), it ends when the glide does, or 1.5 s after the list last moved.
    aim = useRef<number | null>(null),
    timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined),
    loose = useRef<ReturnType<typeof setTimeout> | undefined>(undefined),
    // Where a finger came down on the list, while it is down.
    finger = useRef<number | null>(null),
    // The latest go, for the pick a moment after a turn stops: one from an earlier draw would put back the other
    // wheel's value from then.
    pick = useRef<(n: number) => void>(() => undefined);
  /** Code stops moving the list: from here it picks the row the list stops on, as after a person's turn. */
  const letGo = useCallback((): void => {
    aim.current = null;
    clearTimeout(loose.current);
    clearTimeout(timer.current);
    const el = list.current;
    if (el) timer.current = setTimeout(() => pick.current(Math.round(el.scrollTop / ROW)), 90);
  }, []);
  /** Code is moving the list: it lets go 1.5 s from now if the list hasn't got there (put off by each step on the way).
   *  Not while a finger is down (its lifting decides), nor before the list is laid out. */
  const arm = useCallback((): void => {
    clearTimeout(loose.current);
    loose.current = setTimeout(() => {
      if (aim.current !== null && finger.current === null && list.current?.clientHeight) letGo();
    }, 1500);
  }, [letGo]);
  // The glide has ended short of its row (where the browser says so).
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const ended = (): void => {
      if (aim.current !== null && finger.current === null) letGo();
    };
    el.addEventListener('scrollend', ended);
    return () => el.removeEventListener('scrollend', ended);
  }, [letGo]);
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    // Already there (a glide on its way somewhere else stops), or close enough after a turn.
    if (Math.abs(el.scrollTop - i * ROW) < 1) {
      if (aim.current !== null) el.scrollTo({ top: i * ROW });
      aim.current = null;
      clearTimeout(loose.current);
      return;
    }
    if (aim.current === null && Math.round(el.scrollTop / ROW) === i) return;
    clearTimeout(timer.current);
    aim.current = i * ROW;
    arm();
    const smooth = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches && el.dataset.drawn === '1';
    el.scrollTo({ top: i * ROW, behavior: smooth ? 'smooth' : 'auto' });
    el.dataset.drawn = '1';
    // A wheel in a sheet's step can be drawn before the step is laid out, when it can't scroll yet: try again over the
    // next frames until it sits on its value (review, 18 Dec: an hours wheel opened one row off).
    if (smooth) return undefined;
    let tries = 0,
      raf = 0;
    const settle = (): void => {
      if (Math.round(el.scrollTop / ROW) === i || tries++ > 20) return;
      aim.current = i * ROW;
      el.scrollTop = i * ROW;
      raf = requestAnimationFrame(settle);
    };
    raf = requestAnimationFrame(settle);
    return () => cancelAnimationFrame(raf);
  }, [i, arm]);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      clearTimeout(loose.current);
    },
    [],
  );
  /** Picks the nth value; false when that is the one it holds already. */
  const go = (n: number): boolean => {
    const v = p.values[Math.min(p.values.length - 1, Math.max(0, n))];
    if (v === undefined || v === p.value) return false;
    p.onChange(v);
    return true;
  };
  useLayoutEffect(() => {
    pick.current = go;
  });
  /** The last finger off the list after a tap (a drag has let go), which can stop a glide: it goes on to its row (a tap
   *  on another row then aims there instead). */
  const lift = (e: TouchEvent<HTMLDivElement>): void => {
    if (e.touches.length) return;
    finger.current = null;
    const el = e.currentTarget;
    if (aim.current === null || Math.abs(el.scrollTop - aim.current) < 1) return;
    const smooth = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({ top: aim.current, behavior: smooth ? 'smooth' : 'auto' });
    arm();
  };
  return (
    <div
      className="wheel"
      data-focus={p.first ? '' : undefined}
      role="spinbutton"
      tabIndex={0}
      aria-label={p.label}
      aria-valuenow={p.value}
      aria-valuemin={p.values[0]}
      aria-valuemax={p.values.at(-1)}
      // A dash (a time's wheel with nothing chosen yet) is read out in words.
      aria-valuetext={p.value < 0 ? 'Not chosen' : show(p.value)}
      onKeyDown={(e) => {
        const step = { ArrowUp: -1, ArrowDown: 1, PageUp: -p.page, PageDown: p.page }[e.key];
        const n =
          step !== undefined ? i + step : e.key === 'Home' ? 0 : e.key === 'End' ? p.values.length - 1 : undefined;
        if (n === undefined) return;
        e.preventDefault();
        // A key that moves it aims anew; one that can't (at an end) lets go, as a finger does.
        if (!go(n)) letGo();
      }}
    >
      <div
        ref={list}
        className="wlist"
        aria-hidden="true"
        style={{ height: ROWS * ROW, paddingBlock: ((ROWS - 1) / 2) * ROW }}
        // A mouse wheel, or a finger that drags (not one that only taps): the person turns it from here.
        onWheel={letGo}
        onTouchStart={(e) => {
          finger.current = e.touches[0]?.clientY ?? 0;
        }}
        onTouchMove={(e) => {
          const y = e.touches[0]?.clientY;
          if (aim.current !== null && finger.current !== null && y !== undefined && Math.abs(y - finger.current) > 6)
            letGo();
        }}
        onTouchEnd={lift}
        onTouchCancel={lift}
        onScroll={(e) => {
          const el = e.currentTarget;
          if (aim.current !== null) {
            if (Math.abs(el.scrollTop - aim.current) < 1) {
              aim.current = null;
              clearTimeout(loose.current);
            } else arm();
            return;
          }
          clearTimeout(timer.current);
          timer.current = setTimeout(() => pick.current(Math.round(el.scrollTop / ROW)), 90);
        }}
      >
        {p.values.map((v, n) => (
          // biome-ignore lint/a11y/useKeyWithClickEvents: the spin button around it takes the keys
          // biome-ignore lint/a11y/noStaticElementInteractions: a row to tap, hidden from screen readers
          <div key={v} className={n === i ? 'on' : undefined} data-v={show(v)} onClick={() => go(n)}>
            {show(v)}
          </div>
        ))}
      </div>
    </div>
  );
}

/** One part of a time being picked ("07", or "--" for none yet): its number, or -1. */
const partOf = (s: string | undefined): number => (s && /^\d\d$/.test(s) ? Number(s) : -1);
/** A part as shown and read out: two digits, or a dash for none chosen yet. */
const showPart = (v: number): string => (v < 0 ? '––' : pad(v));
/**
 * The time being picked: hours and minutes, in 5-minute steps (a time set on another minute keeps it). `blank` (Tom,
 * 28 Dec: nothing pre-filled) starts each wheel on a dash, so nothing is chosen until a wheel is turned; the value is
 * then "07:--" or "--:30" until both are, and only "HH:MM" is a time.
 */
function TimeWheels(p: { label: string; value: string; blank?: boolean; onChange: (v: string) => void }): ReactNode {
  const [hs, ms] = (p.value || '--:--').split(':'),
    h = partOf(hs),
    m = partOf(ms),
    mins = Array.from({ length: 12 }, (_, n) => n * 5),
    minutes = m < 0 || mins.includes(m) ? mins : [...mins, m].sort((a, b) => a - b),
    lead = p.blank ? [-1] : [],
    put = (hh: number, mm: number): void => p.onChange(`${hh < 0 ? '--' : pad(hh)}:${mm < 0 ? '--' : pad(mm)}`);
  return (
    <div className="wheels" role="group" aria-label={`${p.label}: choose a time`}>
      <Wheel
        label="Hours"
        first
        values={[...lead, ...HOURS]}
        value={h}
        page={3}
        show={showPart}
        onChange={(v) => put(v, m)}
      />
      <span className="wsep" aria-hidden="true">
        :
      </span>
      <Wheel
        label="Minutes"
        values={[...lead, ...minutes]}
        value={m}
        page={3}
        show={showPart}
        onChange={(v) => put(h, v)}
      />
    </div>
  );
}
const HOURS = Array.from({ length: 24 }, (_, n) => n);
/** Time wheels that start with nothing chosen (Tom, 28 Dec): see TimeWheels' `blank`. Focus starts on the hours. */
export function BlankTimeWheels(p: { label: string; value: string; onChange: (v: string) => void }): ReactNode {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const t = requestAnimationFrame(() => {
      if (!box.current?.contains(document.activeElement)) box.current?.querySelector<HTMLElement>('.wheel')?.focus();
    });
    return () => cancelAnimationFrame(t);
  }, []);
  return (
    <div ref={box} className="pick timepick">
      <TimeWheels label={p.label} value={p.value} blank onChange={p.onChange} />
    </div>
  );
}
/** The wheels on their own, for a step that is itself the time's picker ("When did you go?"): a step can't open a
 *  step of its own. */
export function TimeWheelsField(p: { label: string; value: string; onChange: (v: string) => void }): ReactNode {
  return (
    <div className="pick timepick">
      <TimeWheels label={p.label} value={validTime(p.value) ? p.value : startTime()} onChange={p.onChange} />
    </div>
  );
}

/** The wheels and what they hold, for a field's picker (in a sheet's step, or a page field's own sheet). */
function TimePick(p: {
  label: string;
  start: string;
  pick: { current: string };
  clear?: (() => void) | undefined;
}): ReactNode {
  const [v, setV] = useState(p.start),
    box = useRef<HTMLDivElement>(null);
  p.pick.current = v;
  // The hours wheel takes the focus once open, so the keys and a screen reader start there.
  useEffect(() => {
    const t = requestAnimationFrame(() => {
      if (!box.current?.contains(document.activeElement)) box.current?.querySelector<HTMLElement>('.wheel')?.focus();
    });
    return () => cancelAnimationFrame(t);
  }, []);
  return (
    <div ref={box} className="pick timepick">
      <TimeWheels label={p.label} value={v} onChange={setV} />
      {p.clear ? (
        <button type="button" className="btn text" onClick={p.clear}>
          Clear
        </button>
      ) : null}
    </div>
  );
}

/**
 * A 24-hour time (owner, 16 Dec: a scroll wheel in a sheet, in place of the phone's own time box). The field shows the
 * time, or "Not set"; a tap opens two wheels, hours and minutes in 5-minute steps, with Set. In a sheet they are a
 * second step; on a page they open in a sheet of their own. Nothing is handed back until Set, so `lazy` (a time saved
 * as it changes) needs nothing more. An optional time that is set can be cleared.
 */
export function TimeField(p: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  optional?: boolean;
  lazy?: boolean;
  /** Drawn as a chip on a row ("07:30 ⌄"), with no label above it: Reminders (17 Dec). */
  chip?: boolean;
  /** The id of a hint under the field, read as its description. */
  describedBy?: string;
  /** Opens on the last time set, and remembers this one (set-up audit F10; walkthrough N12): set-up's fields and their
   *  Settings pages pass it; elsewhere a field opens on now. */
  recall?: boolean;
  /** Common times as chips under the field, each one tap (set-up audit F10). */
  chips?: readonly string[];
}): ReactNode {
  // One time control in set-up and its Settings pages (walkthrough N12): those fields remember the time set and open on
  // the last one, never the phone's clock; elsewhere (adding to today) a field opens on now.
  const recall = !!p.recall,
    shown = validTime(p.value) ? p.value : '',
    [open, setOpen] = useState(false),
    id = useId(),
    from = (): string => timeFrom(shown, recall),
    pick = useRef(from()),
    change = (v: string): void => {
      if (recall) rememberTime(v);
      p.onChange(v);
    };
  const st = useStep(open, p.label, () => setOpen(false));
  const done = (): void => {
    if (st.inSheet) setOpen(false);
    else closeSheet();
  };
  const set = (): void => {
    const v = pick.current;
    if (validTime(v) && v !== shown) change(v);
    done();
  };
  const clear =
    p.optional && shown
      ? (): void => {
          p.onChange('');
          done();
        }
      : undefined;
  const body = (key: string): ReactNode => (
    <TimePick key={key} label={p.label} start={from()} pick={pick} clear={clear} />
  );
  usePagePick(id, st.inSheet ? null : { title: p.label, body: body('page'), set });
  return (
    <>
      <FieldButton
        label={p.label}
        shown={shown || 'Not set'}
        dialog={!st.inSheet}
        chip={p.chip}
        {...(p.describedBy ? { describedBy: p.describedBy } : {})}
        onClick={() => {
          pick.current = from();
          if (st.inSheet) setOpen(true);
          else openSheet({ k: 'pick', id });
        }}
      />
      {p.chips?.length ? (
        <div className="chips timechips" role="group" aria-label={`${p.label}: common times`}>
          {p.chips.map((t) => (
            <button
              key={t}
              type="button"
              className={`chip num${shown === t ? ' on' : ''}`}
              aria-pressed={shown === t}
              onClick={() => (shown === t && p.optional ? p.onChange('') : change(t))}
            >
              {t}
            </button>
          ))}
        </div>
      ) : null}
      {st.body ? createPortal(body('step'), st.body) : null}
      {st.trail
        ? createPortal(
            <button type="button" className="btn text sm hb save" onClick={set}>
              Set
            </button>,
            st.trail,
          )
        : null}
    </>
  );
}

/** A length of time as people say it: "45 min", "2 h", "1 h 30 min"; "Not set" for none. */
export const durText = (mins: number): string => {
  if (!(mins > 0)) return 'Not set';
  const h = Math.floor(mins / 60),
    m = mins % 60;
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`;
};
/** Hours and minutes wheels for a length of time (owner, 18 Dec: as the sleep times, hours left and minutes right). */
function DurationPick(p: { label: string; start: number; maxH: number; pick: { current: number } }): ReactNode {
  const [v, setV] = useState(p.start),
    box = useRef<HTMLDivElement>(null);
  p.pick.current = v;
  useEffect(() => {
    const t = requestAnimationFrame(() => {
      if (!box.current?.contains(document.activeElement)) box.current?.querySelector<HTMLElement>('.wheel')?.focus();
    });
    return () => cancelAnimationFrame(t);
  }, []);
  const h = Math.floor(v / 60),
    m = v % 60,
    hours = Array.from({ length: p.maxH + 1 }, (_, n) => n),
    five = Array.from({ length: 12 }, (_, n) => n * 5),
    mins = five.includes(m) ? five : [...five, m].sort((a, b) => a - b),
    put = (hh: number, mm: number): void => setV(Math.min(p.maxH * 60, hh * 60 + mm));
  return (
    <div ref={box} className="pick timepick">
      <div className="wheels dur" role="group" aria-label={`${p.label}: choose hours and minutes`}>
        <Wheel label="Hours" first values={hours} value={h} page={3} show={String} onChange={(x) => put(x, m)} />
        <span className="wsep" aria-hidden="true">
          h
        </span>
        <Wheel label="Minutes" values={mins} value={m} page={3} onChange={(x) => put(h, x)} />
        <span className="wsep" aria-hidden="true">
          min
        </span>
      </div>
    </div>
  );
}
/**
 * A length of time in minutes, picked on hours and minutes wheels (owner, 18 Dec: in place of typed hours and minutes
 * boxes). The field shows "1 h 30 min", or "Not set"; Set hands it back (never more than `maxH` hours; 0 is not set).
 * In a sheet the wheels are a second step; on a page they open in a sheet of their own.
 */
export function DurationField(p: {
  label: string;
  mins: number;
  maxH: number;
  /** Where the wheels start when nothing is set yet. */
  start?: number;
  /** It can be cleared again (handed back as 0). */
  optional?: boolean;
  onChange: (mins: number) => void;
}): ReactNode {
  const [open, setOpen] = useState(false),
    id = useId(),
    first = p.mins > 0 ? p.mins : (p.start ?? 30),
    pick = useRef(first);
  const st = useStep(open, p.label, () => setOpen(false));
  const set = (): void => {
    const v = pick.current;
    if (v > 0 && v !== p.mins) p.onChange(v);
    if (st.inSheet) setOpen(false);
    else closeSheet();
  };
  const clear =
    p.optional && p.mins > 0
      ? (): void => {
          p.onChange(0);
          if (st.inSheet) setOpen(false);
          else closeSheet();
        }
      : undefined;
  const body = (key: string): ReactNode => (
    <>
      <DurationPick key={key} label={p.label} start={first} maxH={p.maxH} pick={pick} />
      {clear ? (
        <button type="button" className="btn text" onClick={clear}>
          Clear
        </button>
      ) : null}
    </>
  );
  usePagePick(id, st.inSheet ? null : { title: p.label, body: body('page'), set });
  return (
    <>
      <FieldButton
        label={p.label}
        shown={durText(p.mins)}
        dialog={!st.inSheet}
        onClick={() => {
          pick.current = first;
          if (st.inSheet) setOpen(true);
          else openSheet({ k: 'pick', id });
        }}
      />
      {st.body ? createPortal(body('step'), st.body) : null}
      {st.trail
        ? createPortal(
            <button type="button" className="btn text sm hb save" onClick={set}>
              Set
            </button>,
            st.trail,
          )
        : null}
    </>
  );
}

const MONTH_NOS = Array.from({ length: 12 }, (_, n) => n + 1);
/** Month and year wheels (17 Dec: born), what they hold kept in `pick` until Set. */
function BornPick(p: { label: string; start: string; pick: { current: string } }): ReactNode {
  const [v, setV] = useState(p.start),
    box = useRef<HTMLDivElement>(null),
    [y, m] = v.split('-').map(Number) as [number, number];
  p.pick.current = v;
  useEffect(() => {
    const t = requestAnimationFrame(() => {
      if (!box.current?.contains(document.activeElement)) box.current?.querySelector<HTMLElement>('.wheel')?.focus();
    });
    return () => cancelAnimationFrame(t);
  }, []);
  const years = bornYears(today());
  return (
    <div ref={box} className="pick timepick bornpick">
      <div className="wheels" role="group" aria-label={`${p.label}: choose a month and year`}>
        <Wheel
          label="Month"
          first
          values={MONTH_NOS}
          value={m}
          page={3}
          show={monthName}
          onChange={(n) => setV(`${y}-${pad(n)}`)}
        />
        <Wheel label="Year" values={years} value={y} page={5} show={String} onChange={(n) => setV(`${n}-${pad(m)}`)} />
      </div>
    </div>
  );
}
/**
 * A month and year of birth (owner, 17 Dec), "YYYY-MM": the field shows "March 1997" or "Not set"; a tap opens a
 * month wheel and a year wheel with Set, a second step in a sheet or a sheet of its own on a page. Nothing is handed
 * back until Set. The wheels start at January, 30 years ago, which is only where they start: nothing is set by it.
 */
export function BornField(p: { label: string; value: string; onChange: (v: string) => void }): ReactNode {
  const [open, setOpen] = useState(false),
    id = useId(),
    start = (): string => p.value || `${Number(today().slice(0, 4)) - 30}-01`,
    pick = useRef(start());
  const st = useStep(open, p.label, () => setOpen(false));
  const set = (): void => {
    if (pick.current !== p.value) p.onChange(pick.current);
    if (st.inSheet) setOpen(false);
    else closeSheet();
  };
  const body = (key: string): ReactNode => <BornPick key={key} label={p.label} start={start()} pick={pick} />;
  usePagePick(id, st.inSheet ? null : { title: p.label, body: body('page'), set });
  return (
    <>
      <FieldButton
        label={p.label}
        shown={p.value ? bornText(p.value) : 'Not set'}
        dialog={!st.inSheet}
        onClick={() => {
          pick.current = start();
          if (st.inSheet) setOpen(true);
          else openSheet({ k: 'pick', id });
        }}
      />
      {st.body ? createPortal(body('step'), st.body) : null}
      {st.trail
        ? createPortal(
            <button type="button" className="btn text sm hb save" onClick={set}>
              Set
            </button>,
            st.trail,
          )
        : null}
    </>
  );
}

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

/** A month calendar that starts on Monday. Days outside min to max are greyed out and can't be picked. */
export function Calendar(p: {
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
  /** In a sheet: open on the calendar step at once. */
  startOpen?: boolean;
}

/** What a field on a page shows in its own sheet: the title, the picker, and Clear for an optional value. */
export interface PagePick {
  title: string;
  body: ReactNode;
  clear?: () => void;
  /** A picker that holds its choice until Set (the time wheels): Set in the header, which saves and closes. */
  set?: () => void;
  /** The header button's word for `set` (Done for a list of ticks); Set by default. */
  setLabel?: string;
  /** `set` greyed out: nothing is chosen yet (a reminder's time, Tom, 28 Dec). */
  setOff?: boolean;
}
/** The fields on a page, by id, so the sheet one opens can draw its picker. Each field keeps its entry up to date once
 *  drawn (not while drawing) and takes it away when it goes. */
const pagePicks = new Map<string, PagePick>();
/** The open sheet of each field, told when its field draws again, so a sheet whose body or Set follows the field's
 *  own state (a reminder's time, picked or not) is redrawn with it. */
const pickWatch = new Map<string, () => void>();
function usePagePick(id: string, pick: PagePick | null): void {
  useLayoutEffect(() => {
    if (!pick) return;
    pagePicks.set(id, pick);
    pickWatch.get(id)?.();
  });
  useEffect(() => () => void pagePicks.delete(id), [id]);
}

/**
 * The sheet of a field on a page (`id` is the field's): Cancel, the field's name, and Clear for an optional value
 * that is set. Picking saves and closes it; the focus goes back to the field. (Review L7: pickers live in sheets.)
 */
export function PickSheet({ id }: { id: string }): ReactNode {
  const [, redraw] = useState(0);
  useLayoutEffect(() => {
    pickWatch.set(id, () => redraw((n) => n + 1));
    return () => void pickWatch.delete(id);
  }, [id]);
  const p = pagePicks.get(id);
  // Its field has gone (the page changed under it): close the sheet rather than leave an empty one open.
  useEffect(() => {
    if (!p) closeSheet();
  }, [p]);
  if (!p) return null;
  const { clear, set } = p;
  return (
    <SheetPage
      title={p.title}
      cancel
      {...(set ? { save: { l: p.setLabel ?? 'Set', on: set, ...(p.setOff ? { off: true } : {}) } } : {})}
      {...(!set && clear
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
  const [open, setOpen] = useState(!!p.startOpen),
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
  note?: string;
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
      {p.note ? <p className="m0 muted">{p.note}</p> : null}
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
  /** One line in the sheet, before the choices (set-up's Where: what Home uses). */
  note?: string;
  /** One line under the field's label on the page. */
  sub?: string;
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
      {p.note ? <p className="m0 muted">{p.note}</p> : null}
      <RadioGrid items={p.items} value={p.value} onPick={p.onChange} label={p.label} cols={1} className="optlist" />
    </div>
  );
  return (
    <>
      <FieldButton
        label={p.label}
        {...(p.sub ? { sub: p.sub } : {})}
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

/** Ticks in a page field's own sheet: held until Done. "None" (when offered) clears the rest, and any tick clears it. */
function TickList<T extends string>(p: {
  label: string;
  items: readonly { v: T; l: string }[];
  none?: string;
  start: T[] | null;
  pick: { current: T[] | null };
}): ReactNode {
  const [v, setV] = useState<T[] | null>(p.start),
    box = useRef<HTMLDivElement>(null);
  p.pick.current = v;
  useEffect(() => {
    const t = requestAnimationFrame(() => box.current?.querySelector<HTMLElement>('[role="checkbox"]')?.focus());
    return () => cancelAnimationFrame(t);
  }, []);
  const row = (key: string, l: string, on: boolean, flip: () => void): ReactNode => (
    <button key={key} type="button" role="checkbox" aria-checked={on} className={on ? 'on' : undefined} onClick={flip}>
      {l}
    </button>
  );
  return (
    <div ref={box} className="pick choice ticklist" role="group" aria-label={p.label}>
      <div className="optlist">
        {p.none ? row('none', p.none, !!v && !v.length, () => setV([])) : null}
        {p.items.map((x) => {
          const on = !!v?.includes(x.v);
          return row(x.v, x.l, on, () => setV(on ? (v ?? []).filter((y) => y !== x.v) : [...(v ?? []), x.v]));
        })}
      </div>
    </div>
  );
}
/**
 * Several from a list (owner, 18 Dec: allergies as one row, picked from a list that scrolls). The field shows what is
 * ticked ("Milk, Peanuts"), the `none` word for an empty choice, or "Choose" before anything is chosen (null). On a
 * page the list opens in a sheet of its own, with Done.
 */
export function TickListField<T extends string>(p: {
  label: string;
  items: readonly { v: T; l: string }[];
  /** An option that means none of them ("None"). */
  none?: string;
  /** "None" as a chip of its own beside "Choose" (onboarding redesign, 20 Dec; Fable's M2): one tap for the commonest
   *  answer. */
  noneChip?: boolean;
  value: T[] | null;
  onChange: (v: T[]) => void;
}): ReactNode {
  const id = useId(),
    pick = useRef<T[] | null>(p.value);
  const set = (): void => {
    const v = pick.current;
    if (v) p.onChange(v);
    closeSheet();
  };
  usePagePick(id, {
    title: p.label,
    body: <TickList key="page" label={p.label} items={p.items} none={p.none} start={p.value} pick={pick} />,
    set,
    setLabel: 'Done',
  });
  const shown =
    p.value == null
      ? 'Choose'
      : p.value.length
        ? p.items
            .filter((x) => p.value?.includes(x.v))
            .map((x) => x.l)
            .join(', ')
        : (p.none ?? 'None');
  const open = (): void => {
    pick.current = p.value;
    openSheet({ k: 'pick', id });
  };
  if (p.noneChip) {
    const none = !!p.value && !p.value.length;
    return (
      <div className="f" data-label={p.label}>
        <span className="flab" id={`${id}l`}>
          {p.label}
        </span>
        <div className="chips tap" role="group" aria-labelledby={`${id}l`}>
          <button
            type="button"
            className={`chip${none ? ' on' : ''}`}
            aria-pressed={none}
            onClick={() => p.onChange([])}
          >
            {none ? <span aria-hidden="true">✓ </span> : null}
            {p.none ?? 'None'}
          </button>
          <button
            type="button"
            className={`chip pickchip${p.value?.length ? ' on' : ''}`}
            aria-haspopup="dialog"
            onClick={open}
          >
            {p.value?.length ? shown : 'Choose'}
            <ChevronRight />
          </button>
        </div>
      </div>
    );
  }
  return <FieldButton label={p.label} shown={shown} unset={p.value == null} dialog onClick={open} />;
}

/** A page's own sheet with any body (owner, 18 Dec: a study subject in set-up), opened with openSheet({ k: 'pick', id }):
 *  Cancel, the title, and `set` (with `setLabel`) in the header. `set` closes it itself when it is done. */
export const usePageSheet = (id: string, pick: PagePick | null): void => usePagePick(id, pick);
