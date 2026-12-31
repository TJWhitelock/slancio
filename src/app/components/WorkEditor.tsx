// Phase L3: the work hours' editor, on Settings › Planner › Work and in the Planner's set-up. Work is not fixed (the
// owner's decision, 9 Dec): the same each week with each day's own hours, a repeating rota (a cycle of 2 to 4 weeks, or
// days on and days off, from a start date), or hours that change every week (set in Plan week, filled in from the week
// before). The editor works on a copy; the page or card saves it, from today.
import { useState, type ReactNode } from 'react';
import { addD, dayFull, fmtD, today, wkStart } from '../../shared/model/dates.ts';
import {
  blankShift,
  MAX_CYCLE,
  MAX_NAME,
  MAX_RUN,
  MAX_TYPES,
  MIN_CYCLE,
  newRota,
  type OnOff,
  type Rota,
  type Shift,
  type ShiftType,
  setDay,
  withOn,
  withoutType,
  withType,
  type WorkHours,
  type WorkMode,
  type WorkWeek,
  workOn,
  workProblem,
} from '../../shared/model/work.ts';
import { Input, RadioGrid } from './ui.tsx';
import { ChoiceField, DateField, TimeField } from './pickers.tsx';
import { Stepper } from './Stepper.tsx';
import { ChevronDown, ChevronRight, Plus } from './icons.tsx';

/** Monday first, as the week is shown. */
const WEEK = [1, 2, 3, 4, 5, 6, 0] as const;
/** A shift as people read it: "09:00–17:30". */
export const shiftText = (sh: Shift | null | undefined): string => (sh ? `${sh.s}–${sh.e}` : 'Off');
/** A rota shift as people read it (G2): "Night 19:00–07:00", or the hours alone with no name. */
export const namedShift = (name: string | null | undefined, sh: Shift | null | undefined): string =>
  sh && name ? `${name} ${shiftText(sh)}` : shiftText(sh);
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
        <span className="val num">{p.sh && !(p.sh.s && p.sh.e) ? 'Not set' : shiftText(p.sh)}</span>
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
            onPick={(v) => p.set(v === 'on' ? (p.sh ?? blankShift()) : null)}
          />
          {p.sh ? (
            <div className="grid2">
              <TimeField label="Starts" value={p.sh.s} onChange={(s) => p.set({ ...(p.sh ?? blankShift()), s })} />
              <TimeField label="Ends" value={p.sh.e} onChange={(e) => p.set({ ...(p.sh ?? blankShift()), e })} />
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

/** Days on or days off: a stepper, 1 to 14, not set until answered (H6). */
function Count(p: { label: string; value: number; onChange: (n: number) => void }): ReactNode {
  return <Stepper label={p.label} value={p.value || null} step={1} min={1} max={MAX_RUN} onChange={p.onChange} />;
}

/** The rota's own answers: a cycle of weeks or days on and off, from a start date. Nothing past "How it repeats" until
 *  it is answered (H6). */
function RotaEditor(p: { w: WorkHours; set: (w: WorkHours) => void; idp: string }): ReactNode {
  const t = today(),
    r = p.w.rota,
    [at, setAt] = useState(0),
    put = (rota: Rota): void => p.set({ ...p.w, rota });
  const how = (
    <RadioGrid
      label="How it repeats"
      className="seg tap"
      items={[
        { v: 'cycle' as const, l: 'Weeks' },
        { v: 'onoff' as const, l: 'Days on and off' },
      ]}
      value={r?.kind ?? null}
      onPick={(k) => put(newRota(k))}
    />
  );
  if (!r) return how;
  return (
    <>
      {how}
      <DateField
        label={r.kind === 'cycle' ? 'Week 1 starts' : 'First day on'}
        value={r.from}
        min={addD(t, -400)}
        max={addD(t, 365)}
        onChange={(from) => put({ ...r, from: r.kind === 'cycle' && from ? wkStart(from) : from })}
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
            value={r.weeks.length || null}
            onPick={(n) => {
              const weeks = Array.from({ length: n }, (_, i) => r.weeks[i] ?? [...(r.weeks.at(-1) ?? p.w.week)]);
              setAt(Math.min(at, n - 1));
              put({ ...r, weeks });
            }}
          />
          {r.weeks.length ? (
            <>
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
          ) : null}
        </>
      ) : (
        <>
          <Count label="Days on" value={r.on} onChange={(on) => put(withOn(r, on))} />
          <Count label="Days off" value={r.off} onChange={(off) => put({ ...r, off })} />
          <ShiftTypes r={r} put={put} idp={p.idp} />
          <EachDayOn r={r} put={put} idp={p.idp} />
          {workProblem(p.w) ? null : <RotaStrip r={r} />}
        </>
      )}
    </>
  );
}

/** G2: the names offered to add a shift by (Tom, 30 Dec), then "Other" with a name of your own. */
const QUICK = ['Day', 'Night', 'Early', 'Late'] as const;
/** "1st", "2nd", "3rd", "4th" … "11th" … "14th". */
const ord = (n: number): string =>
  `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;
/** A shift's hours, "Not set" until both are given, and whether it ends the next day. */
function TypeTimes({ t }: { t: ShiftType }): ReactNode {
  if (!(t.s && t.e)) return <span className="val num">Not set</span>;
  return (
    <span className="val num">
      {shiftText(t)}
      {t.s !== t.e && t.e <= t.s ? <small>ends next day</small> : null}
    </span>
  );
}

/** G2: the rota's shifts, one row each, tapped open to name and time them or take them away; and the names to add one
 *  by (a name already used isn't offered again; four at most). A shift added has no times until they are given. */
function ShiftTypes(p: { r: OnOff; put: (r: Rota) => void; idp: string }): ReactNode {
  const r = p.r,
    [open, setOpen] = useState<number | null>(null),
    used = new Set(r.types.map((t) => t.name.trim().toLowerCase())),
    add = (name: string): void => {
      setOpen(r.types.length);
      p.put(withType(r, { name, s: '', e: '' }));
    },
    edit = (i: number, t: Partial<ShiftType>): void =>
      p.put({ ...r, types: r.types.map((x, j) => (j === i ? { ...x, ...t } : x)) });
  return (
    <>
      {r.types.length ? (
        <>
          <span className="flab" id={`${p.idp}-sh`}>
            Shifts
          </span>
          <div className="list group shtypes" role="group" aria-labelledby={`${p.idp}-sh`}>
            {r.types.map((t, i) => (
              <div key={i} className={`workday${open === i ? ' open' : ''}`}>
                <button
                  type="button"
                  className="row rowb"
                  aria-expanded={open === i}
                  aria-controls={`${p.idp}-sh${i}`}
                  onClick={() => setOpen(open === i ? null : i)}
                >
                  <span className="lbl">
                    <span className="what">{t.name.trim() || 'Name not set'}</span>
                  </span>
                  <TypeTimes t={t} />
                  {open === i ? <ChevronDown /> : <ChevronRight />}
                </button>
                {open === i ? (
                  <div className="workday-edit" id={`${p.idp}-sh${i}`}>
                    <Input label="Name" value={t.name} max={MAX_NAME} onChange={(name) => edit(i, { name })} />
                    <div className="grid2">
                      <TimeField label="Starts" value={t.s} onChange={(s) => edit(i, { s })} />
                      <TimeField label="Ends" value={t.e} onChange={(e) => edit(i, { e })} />
                    </div>
                    <button
                      type="button"
                      className="btn text bad self-start"
                      onClick={() => {
                        setOpen(null);
                        p.put(withoutType(r, i));
                      }}
                    >
                      Remove shift
                    </button>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </>
      ) : null}
      {r.types.length < MAX_TYPES ? (
        <div className="f">
          <span className="flab" id={`${p.idp}-add`}>
            Add a shift
          </span>
          <div className="chips shadd" role="group" aria-labelledby={`${p.idp}-add`}>
            {QUICK.filter((n) => !used.has(n.toLowerCase())).map((n) => (
              <button key={n} type="button" className="chip" onClick={() => add(n)}>
                <Plus />
                {n}
              </button>
            ))}
            <button type="button" className="chip" onClick={() => add('')}>
              <Plus />
              Other
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}

/** G2: each day on's shift, in order, with two shifts or more. With one, every day on is it: no step to answer. */
function EachDayOn(p: { r: OnOff; put: (r: Rota) => void; idp: string }): ReactNode {
  const r = p.r;
  if (!r.on || !r.types.length) return null;
  if (r.types.length === 1) return <p className="m0 eachone">Every day on: {r.types[0]?.name.trim()}</p>;
  return (
    <>
      <span className="flab" id={`${p.idp}-ed`}>
        Each day on, in order
      </span>
      <div className="list group eachday" role="group" aria-labelledby={`${p.idp}-ed`}>
        {r.days.map((x, i) => (
          <div key={i} className="row">
            <span className="what">{ord(i + 1)} day on</span>
            <RadioGrid
              label={`${ord(i + 1)} day on`}
              className="seg tap"
              items={r.types.map((t, j) => ({ v: j, l: t.name.trim() || 'Name not set' }))}
              value={x >= 0 ? x : null}
              onPick={(j) => p.put(setDay(r, i, j))}
            />
          </div>
        ))}
      </div>
    </>
  );
}

/** G2: the whole cycle at a glance (Day Day Night Night Off Off Off Off), once the rota is complete. */
function RotaStrip({ r }: { r: OnOff }): ReactNode {
  const n = r.on + r.off,
    names = r.days.map((i) => r.types[i]?.name.trim() ?? '');
  return (
    <>
      <h3 className="over">Your rota, {n} days</h3>
      <div
        className="rotastrip"
        role="img"
        aria-label={`Your rota: ${names.join(', ')}, then ${r.off} ${r.off === 1 ? 'day' : 'days'} off`}
      >
        {Array.from({ length: n }, (_, i) => (
          <span key={i} className={i < r.on ? `t${r.days[i] ?? 0}` : 'o'}>
            {i < r.on ? names[i] : 'Off'}
            <em>{i + 1}</em>
          </span>
        ))}
      </div>
    </>
  );
}

/** The next two weeks as the hours make them, to check a rota at a glance; nothing until the hours are complete (H6). */
function ComingUp({ w }: { w: WorkHours }): ReactNode {
  if (workProblem(w)) return null;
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
                {x.name && x.shift ? (
                  <>
                    <b>{x.name}</b>{' '}
                  </>
                ) : null}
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

/** The hours most working days share (the first such day's when they differ), or none yet (H6: nothing assumed). */
export function commonShift(week: WorkWeek): Shift {
  const on = week.filter((x): x is Shift => !!x),
    n = new Map<string, number>();
  for (const x of on) n.set(shiftText(x), (n.get(shiftText(x)) ?? 0) + 1);
  // The most days; a tie goes to the hours of the earliest day of the week (Monday first), so it never jumps.
  const first = (t: string): number => WEEK.findIndex((d) => week[d] && shiftText(week[d] as Shift) === t);
  const top = [...n.entries()].sort((a, b) => b[1] - a[1] || first(a[0]) - first(b[0]))[0]?.[0];
  return on.find((x) => shiftText(x) === top) ?? blankShift();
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

/** The whole editor: the pattern first, with nothing under it until it is answered (G2, Tom, 30 Dec), then its days
 *  and hours, and (in Settings) the next two weeks. Set-up leaves the next two weeks out (owner, 18 Dec). */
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
      <ChoiceField
        label="Pattern"
        items={MODES.map((m) => ({ v: m.v, l: m.t }))}
        // Not answered yet: "Choose" (G2).
        value={w.mode ?? ('' as WorkMode)}
        // A rota is left unset until "How it repeats" is answered (H6).
        onChange={(v: WorkMode) => p.set({ ...w, mode: v })}
      />
      {w.mode === 'same' ? (
        <DaysHours idp={p.idp} label="Your hours each week" week={w.week} onChange={(week) => p.set({ ...w, week })} />
      ) : w.mode === 'rota' ? (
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
