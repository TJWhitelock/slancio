// Phase L3: the work hours' editor, on Settings › Planner › Work and in the Planner's set-up. Work is not fixed (the
// owner's decision, 9 Dec): the same each week with each day's own hours, a repeating rota (a cycle of 2 to 4 weeks, or
// days on and days off, from a start date), or hours that change every week (set in Plan week, filled in from the week
// before). The editor works on a copy; the page or card saves it, from today.
import { useState, type ReactNode } from 'react';
import { addD, dayFull, fmtD, today, wkStart } from '../../shared/model/dates.ts';
import {
  MAX_CYCLE,
  MAX_RUN,
  MIN_CYCLE,
  type Rota,
  type Shift,
  type WorkHours,
  type WorkMode,
  type WorkWeek,
  workOn,
} from '../../shared/model/work.ts';
import { RadioGrid } from './ui.tsx';
import { ChoiceField, DateField, TimeField } from './pickers.tsx';

/** Monday first, as the week is shown. */
const WEEK = [1, 2, 3, 4, 5, 6, 0] as const;
/** A shift as people read it: "09:00–17:30". */
export const shiftText = (sh: Shift | null | undefined): string => (sh ? `${sh.s}–${sh.e}` : 'Off');
/** The hours a new working day starts with. */
const DAY: Shift = { s: '09:00', e: '17:30' };
const MODES: { v: WorkMode; t: string; d: string }[] = [
  { v: 'same', t: 'Same every week', d: 'Your own hours each day' },
  { v: 'rota', t: 'Repeating rota', d: 'A cycle of 2 to 4 weeks, or days on and off' },
  { v: 'weekly', t: 'Changes every week', d: 'Set in Plan week, filled in from the week before' },
];

/** One weekday: tap to open; working or not, and its start and end. */
function DayRow(p: {
  d: number;
  sh: Shift | null;
  open: boolean;
  toggle: () => void;
  set: (sh: Shift | null) => void;
  idp: string;
}): ReactNode {
  const name = dayFull(p.d);
  return (
    <div className={`workday${p.open ? ' open' : ''}`}>
      <button
        type="button"
        className="row rowb"
        aria-expanded={p.open}
        aria-controls={`${p.idp}-${p.d}`}
        onClick={p.toggle}
      >
        <span className="lbl">
          <span className="what">{name}</span>
        </span>
        <span className="val num">{shiftText(p.sh)}</span>
      </button>
      {p.open ? (
        <div className="workday-edit" id={`${p.idp}-${p.d}`}>
          <RadioGrid
            label={`${name}: working`}
            className="seg tap"
            items={[
              { v: 'on', l: 'Working' },
              { v: 'off', l: 'Day off' },
            ]}
            value={p.sh ? 'on' : 'off'}
            onPick={(v) => p.set(v === 'on' ? (p.sh ?? { ...DAY }) : null)}
          />
          {p.sh ? (
            <div className="grid2">
              <TimeField label="Starts" value={p.sh.s} onChange={(s) => p.set({ ...(p.sh ?? DAY), s })} />
              <TimeField label="Ends" value={p.sh.e} onChange={(e) => p.set({ ...(p.sh ?? DAY), e })} />
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** A week of hours: seven days, Monday first, one open at a time. */
export function WeekEditor(p: {
  week: WorkWeek;
  onChange: (w: WorkWeek) => void;
  label: string;
  idp: string;
}): ReactNode {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <div className="list group workweek" role="group" aria-label={p.label}>
      {WEEK.map((d) => (
        <DayRow
          key={d}
          d={d}
          idp={p.idp}
          sh={p.week[d] ?? null}
          open={open === d}
          toggle={() => setOpen(open === d ? null : d)}
          set={(sh) => {
            const next = [...p.week];
            next[d] = sh;
            p.onChange(next);
          }}
        />
      ))}
    </div>
  );
}

/** A plain number box for days on and days off. */
function Count(p: { label: string; value: number; onChange: (n: number) => void }): ReactNode {
  return (
    <RadioGrid
      label={p.label}
      wrap
      items={Array.from({ length: MAX_RUN }, (_, i) => ({ v: i + 1, l: String(i + 1) }))}
      value={p.value}
      onPick={p.onChange}
    />
  );
}

/** The rota's own answers: a cycle of weeks or days on and off, from a start date. */
function RotaEditor(p: { w: WorkHours; set: (w: WorkHours) => void; idp: string }): ReactNode {
  const t = today(),
    r: Rota = p.w.rota ?? { kind: 'cycle', from: wkStart(t), weeks: [[...p.w.week], [...p.w.week]] },
    [at, setAt] = useState(0),
    put = (rota: Rota): void => p.set({ ...p.w, rota });
  return (
    <>
      <RadioGrid
        label="How it repeats"
        className="seg tap"
        items={[
          { v: 'cycle', l: 'Weeks' },
          { v: 'onoff', l: 'Days on and off' },
        ]}
        value={r.kind}
        onPick={(k) =>
          put(
            k === 'cycle'
              ? { kind: 'cycle', from: wkStart(r.from), weeks: [[...p.w.week], [...p.w.week]] }
              : { kind: 'onoff', from: r.from, on: 4, off: 4, shift: { ...DAY } },
          )
        }
      />
      <DateField
        label={r.kind === 'cycle' ? 'Week 1 starts' : 'First day on'}
        value={r.from}
        min={addD(t, -400)}
        max={addD(t, 365)}
        onChange={(from) => put({ ...r, from: r.kind === 'cycle' ? wkStart(from) : from })}
      />
      {r.kind === 'cycle' ? (
        <>
          <RadioGrid
            label="Weeks in the rota"
            className="seg tap"
            items={Array.from({ length: MAX_CYCLE - MIN_CYCLE + 1 }, (_, i) => ({
              v: i + MIN_CYCLE,
              l: String(i + MIN_CYCLE),
            }))}
            value={r.weeks.length}
            onPick={(n) => {
              const weeks = Array.from({ length: n }, (_, i) => r.weeks[i] ?? [...(r.weeks.at(-1) ?? p.w.week)]);
              setAt(Math.min(at, n - 1));
              put({ ...r, weeks });
            }}
          />
          <RadioGrid
            label="Week of the rota"
            className="seg tap"
            items={r.weeks.map((_, i) => ({ v: i, l: `Week ${i + 1}` }))}
            value={Math.min(at, r.weeks.length - 1)}
            onPick={setAt}
          />
          <WeekEditor
            key={at}
            idp={`${p.idp}-w${at}`}
            label={`Week ${at + 1} of the rota`}
            week={r.weeks[Math.min(at, r.weeks.length - 1)] ?? p.w.week}
            onChange={(wk) => put({ ...r, weeks: r.weeks.map((x, i) => (i === at ? wk : x)) })}
          />
        </>
      ) : (
        <>
          <Count label="Days on" value={r.on} onChange={(on) => put({ ...r, on })} />
          <Count label="Days off" value={r.off} onChange={(off) => put({ ...r, off })} />
          <div className="grid2">
            <TimeField
              label="Shift starts"
              value={r.shift.s}
              onChange={(s) => put({ ...r, shift: { ...r.shift, s } })}
            />
            <TimeField label="Shift ends" value={r.shift.e} onChange={(e) => put({ ...r, shift: { ...r.shift, e } })} />
          </div>
        </>
      )}
    </>
  );
}

/** The next two weeks as the hours make them, to check a rota at a glance. */
function ComingUp({ w }: { w: WorkHours }): ReactNode {
  const t = today(),
    days = Array.from({ length: 14 }, (_, i) => addD(t, i));
  return (
    <section className="sgroup" aria-labelledby="wk-next">
      <h3 className="over" id="wk-next">
        The next two weeks
      </h3>
      {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
      <ul className="worknext" role="list">
        {days.map((d) => {
          const x = workOn(w, d);
          return (
            <li key={d} className={x.shift ? 'on' : ''}>
              <span>{fmtD(d)}</span>
              <span className="num">
                {x.once?.k === 'leave' ? 'Leave' : shiftText(x.shift)}
                {x.once ? <span className="sr"> (just this day)</span> : null}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The hours most working days share (the first such day's when they differ), or the usual 09:00–17:30. */
function commonShift(week: WorkWeek): Shift {
  const on = week.filter((x): x is Shift => !!x),
    n = new Map<string, number>();
  for (const x of on) n.set(shiftText(x), (n.get(shiftText(x)) ?? 0) + 1);
  // The most days; a tie goes to the hours of the earliest day of the week (Monday first), so it never jumps.
  const first = (t: string): number => WEEK.findIndex((d) => week[d] && shiftText(week[d] as Shift) === t);
  const top = [...n.entries()].sort((a, b) => b[1] - a[1] || first(a[0]) - first(b[0]))[0]?.[0];
  return on.find((x) => shiftText(x) === top) ?? { ...DAY };
}
const SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * A week of work as people say it (owner, 18 Dec: the recommended mockup): which days, the hours once, and any day with
 * its own hours behind "Different hours on some days". The hours change every working day that has the usual hours;
 * a day given its own keeps them.
 */
export function DaysHours(p: {
  week: WorkWeek;
  onChange: (w: WorkWeek) => void;
  label: string;
  idp: string;
}): ReactNode {
  const usual = commonShift(p.week),
    differ = p.week.some((x) => x && shiftText(x) !== shiftText(usual)),
    [own, setOwn] = useState(differ),
    put = (sh: Shift): void => p.onChange(p.week.map((x) => (x && shiftText(x) === shiftText(usual) ? { ...sh } : x))),
    flip = (d: number): void => {
      const next = [...p.week];
      next[d] = next[d] ? null : { ...usual };
      p.onChange(next);
    };
  return (
    <div className="daysh" role="group" aria-label={p.label}>
      <div className="f">
        <span className="flab" id={`${p.idp}-days`}>
          Which days?
        </span>
        <div className="chips" role="group" aria-labelledby={`${p.idp}-days`}>
          {WEEK.map((d) => {
            const on = !!p.week[d];
            return (
              <button
                key={d}
                type="button"
                className={`chip${on ? ' on' : ''}`}
                aria-pressed={on}
                onClick={() => flip(d)}
              >
                {SHORT[d]}
              </button>
            );
          })}
        </div>
      </div>
      {p.week.some(Boolean) ? (
        <>
          <TimeField label={differ ? 'Usual start' : 'Starts'} value={usual.s} onChange={(s) => put({ ...usual, s })} />
          <TimeField label={differ ? 'Usual end' : 'Ends'} value={usual.e} onChange={(e) => put({ ...usual, e })} />
          {own ? (
            <WeekEditor idp={p.idp} label="Each day's hours" week={p.week} onChange={p.onChange} />
          ) : (
            <button type="button" className="btn text sm self-start" onClick={() => setOwn(true)}>
              Different hours on some days
            </button>
          )}
        </>
      ) : null}
    </div>
  );
}

/** The whole editor: the days and hours, the pattern, and (in Settings) the next two weeks. Set-up leaves the next two
 *  weeks out (owner, 18 Dec). */
export function WorkEditor(p: {
  w: WorkHours;
  set: (w: WorkHours) => void;
  idp: string;
  /** The next two weeks, to check a rota (Settings); set-up leaves it out. */
  next?: boolean;
}): ReactNode {
  const w = p.w;
  return (
    <div className="workedit">
      {w.mode === 'same' ? (
        <DaysHours idp={p.idp} label="Your hours each week" week={w.week} onChange={(week) => p.set({ ...w, week })} />
      ) : null}
      <ChoiceField
        label="Pattern"
        items={MODES.map((m) => ({ v: m.v, l: m.t }))}
        value={w.mode}
        onChange={(v: WorkMode) =>
          p.set(
            v === 'rota' && !w.rota
              ? {
                  ...w,
                  mode: 'rota',
                  rota: { kind: 'cycle', from: wkStart(today()), weeks: [[...w.week], [...w.week]] },
                }
              : { ...w, mode: v },
          )
        }
      />
      {w.mode === 'rota' ? (
        <RotaEditor w={w} set={p.set} idp={p.idp} />
      ) : w.mode === 'weekly' ? (
        <>
          <small>
            Set each week's hours in Plan week. A week you haven't set yet starts with the week before's. Until then:
          </small>
          <DaysHours
            idp={p.idp}
            label="Hours until you set a week"
            week={w.week}
            onChange={(week) => p.set({ ...w, week })}
          />
        </>
      ) : null}
      {p.next === false ? null : <ComingUp w={w} />}
    </div>
  );
}
