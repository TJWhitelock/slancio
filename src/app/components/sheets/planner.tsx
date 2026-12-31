// Phase L3 sheets: work on one day (other hours, an extra shift, leave or a day off), and something at another time on
// one day only (Plan week). A cardio session's sheet is sheets/cardio.tsx CardioLogSheet.
import { useState, type ReactNode } from 'react';
import { addD, dow, fmtD, today, wkStart } from '../../../shared/model/dates.ts';
import { blankShift, readWork, weekFor, type Shift } from '../../../shared/model/work.ts';
import * as A from '../../lib/actions.ts';
import { cfg, readDay } from '../../lib/docs.ts';
import { planOn } from '../../lib/dated.ts';
import { CLASH_TEXT, endFollows, freeTimeFor, placeDay, workDay } from '../../lib/planner.ts';
import { ChoiceRows, RowBtn } from '../ui.tsx';
import { DateField, TimeField } from '../pickers.tsx';
import { namedShift, shiftText } from '../WorkEditor.tsx';
import { SheetPage } from './frame.tsx';
import { Gone } from './parts.tsx';
import { MoveThisWeek } from './cardio.tsx';

type Pick = 'usual' | 'hours' | 'off' | 'leave';

/**
 * Work on one day. Usually a one-off change for that day only (the usual hours, other hours or an extra shift, a day
 * off, or leave). With hours that change every week, the hours and a day off are that week's (filled in from the week
 * before), and leave is still for the day only.
 */
export function WorkDaySheet({ d }: { d: string }): ReactNode {
  // From Settings › Work, the day is chosen here first.
  const [day, setDay] = useState(d),
    t = today();
  if (!day)
    return (
      <SheetPage title="Change one day" cancel>
        <DateField label="Which day?" value="" min={t} max={addD(t, 365)} onChange={setDay} />
        <small>An extra shift, other hours, leave or a day off, just for that day.</small>
      </SheetPage>
    );
  return <WorkDayForm key={day} d={day} />;
}
function WorkDayForm({ d }: { d: string }): ReactNode {
  const x = workDay(d),
    w = readWork(cfg().settings.work),
    weekly = w?.mode === 'weekly',
    cur: Pick = x.once ? (x.once.k === 'shift' ? 'hours' : x.once.k) : weekly ? (x.shift ? 'hours' : 'off') : 'usual',
    [pick, setPick] = useState<Pick>(cur),
    // An extra shift, or a day of a changing week with none, has no hours until they are given (H6).
    [sh, setSh] = useState<Shift>(x.shift ?? x.usual ?? blankShift()),
    gone = d < today();
  const save = (): void => {
    if (weekly && w && (pick === 'hours' || pick === 'off')) {
      // That week's hours (and any one-off on the day goes, so the week's hours show).
      const ws = wkStart(d),
        week = [...weekFor(w, ws).week];
      week[dow(d)] = pick === 'hours' ? sh : null;
      // The week first, so a refused week leaves the day's one-off as it was.
      if (A.setWorkWeek(ws, week) && x.once) A.setWorkDay(d, null);
      return;
    }
    A.setWorkDay(d, pick === 'usual' ? null : pick === 'hours' ? { k: 'shift', ...sh } : { k: pick });
  };
  const choices: { v: Pick; t: string; meta?: string }[] = weekly
    ? [
        { v: 'hours', t: 'Working', meta: 'This week' },
        { v: 'off', t: 'Not working', meta: 'This week' },
        { v: 'leave', t: 'Leave', meta: 'Just this day' },
      ]
    : [
        { v: 'usual', t: 'Usual hours', meta: namedShift(x.usualName, x.usual) },
        { v: 'hours', t: x.usual ? 'Different hours' : 'Extra shift', meta: 'Just this day' },
        { v: 'off', t: 'Day off', meta: 'Just this day' },
        { v: 'leave', t: 'Leave', meta: 'Just this day' },
      ];
  return (
    <SheetPage title={`Work on ${fmtD(d)}`} save={gone ? undefined : { l: 'Save', on: save }} done={gone}>
      {gone ? (
        <p className="m0">Days gone by keep the hours they had: {shiftText(x.shift)}.</p>
      ) : (
        <>
          <ChoiceRows label={`Work on ${fmtD(d)}`}>
            {choices.map((c) => (
              <RowBtn key={c.v} title={c.t} meta={c.meta} checked={pick === c.v} onClick={() => setPick(c.v)} />
            ))}
          </ChoiceRows>
          {pick === 'hours' ? (
            <div className="grid2">
              <TimeField label="Starts" value={sh.s} onChange={(s) => setSh({ ...sh, s })} />
              <TimeField label="Ends" value={sh.e} onChange={(e) => setSh({ ...sh, e })} />
            </div>
          ) : null}
          <small>Nothing else moves. Plan week shows anything that no longer fits.</small>
        </>
      )}
    </SheetPage>
  );
}

/** Something on day `d` at another time, that day only (Plan week): the free time the Planner found, a time of your
 *  own, or back to its usual time. Any time that day (point 7, 30 Dec): a time added for the day, from a free time
 *  offered or your own; the boxes start empty and nothing is saved until one is picked. */
export function PlanAtSheet({ d, k }: { d: string; k: string }): ReactNode {
  const p = placeDay(d).find((x) => x.key === k),
    [t, setT] = useState({ s: p?.s ?? '', e: p?.e ?? '', own: false }),
    { s, e } = t;
  if (!p?.at) return <Gone />;
  const key = p.at,
    moved = !!readDay(d).at?.[key],
    free = p.s ? null : freeTimeFor(d, p),
    // Its usual week has no time for it: a time for the day goes back to none.
    anyTime =
      p.kind === 'cardio' ? !p.cardio?.at : !(planOn(d).schedule[dow(d)] ?? []).find((b) => `b${b.id}` === p.key)?.s;
  return (
    <SheetPage title={`${p.label} · ${fmtD(d)}`} save={{ l: 'Save', on: () => A.planAt(d, key, { s, e }, !p.s) }}>
      {p.clash ? <p className="m0">{CLASH_TEXT[p.clash]}.</p> : null}
      {p.fix ? (
        <button type="button" className="btn wide" onClick={() => A.planAt(d, key, p.fix)}>
          Move to {p.fix.s}
          <small className="btnsub">That day only</small>
        </button>
      ) : null}
      {free ? (
        <button type="button" className="btn wide" onClick={() => A.planAt(d, key, free, true)}>
          Free at {free.s}
          <small className="btnsub">That day only</small>
        </button>
      ) : null}
      <div className="grid2">
        <TimeField label="Starts" value={s} onChange={(v) => setT(endFollows(t, { s: v }, p.mins))} />
        <TimeField label="Ends" value={e} onChange={(v) => setT(endFollows(t, { e: v }, p.mins))} />
      </div>
      <small>Just this day. Your usual week stays as it is.</small>
      {moved ? (
        <div className="list">
          <RowBtn
            title={anyTime ? 'Back to any time that day' : 'Back to its usual time'}
            onClick={() => A.planAt(d, key, null)}
          />
        </div>
      ) : null}
      {p.kind === 'cardio' && p.cardio && !p.done ? <MoveThisWeek d={d} id={p.cardio.id} /> : null}
    </SheetPage>
  );
}
