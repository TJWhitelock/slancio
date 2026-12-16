// Phase L4, the cardio plan's sheets: a session's time and distance (it is ticked off, not timed), a fixed session
// (its day, what it is, how long), the plan's activities, and its sessions a week. Nothing changes until Save; each
// change applies from today with Undo (actions.ts saveCardioPlan).
import { distIn, distWord, fmtDist, inDist, kmFrom, unitsNow } from '../../lib/units.ts';
import { type ReactNode, useState } from 'react';
import {
  type Activity,
  type CardioPlan,
  type ClassKind,
  removeFixed,
  sessionName,
  type SessionType,
  setFixed,
} from '../../../shared/model/cardio.ts';
import { dayFull, DN, fmtD, num, today } from '../../../shared/model/dates.ts';
import * as A from '../../lib/actions.ts';
import { readDay } from '../../lib/docs.ts';
import { cardioPlannedOn, exercisePlan } from '../../lib/exercise.ts';
import { closeSheet, fail } from '../../lib/ui.ts';
import { isFrozen } from '../../lib/dated.ts';
import { placeDay } from '../../lib/planner.ts';
import { ACT_WORDS, perWeekLabel, sessionTitle } from '../../views/train/Cardio.tsx';
import { Input, RadioGrid } from '../ui.tsx';
import { TimeField } from '../pickers.tsx';
import { Gone } from './parts.tsx';
import { SheetPage } from './frame.tsx';

type Sport = Exclude<Activity, 'class'>;
const SPORTS: Sport[] = ['run', 'cycle', 'swim', 'row'];
const WEEK = [1, 2, 3, 4, 5, 6, 0];
const TYPES: { v: SessionType; l: string }[] = [
  { v: 'easy', l: 'Easy' },
  { v: 'long', l: 'Long' },
  { v: 'tempo', l: 'Tempo' },
  { v: 'intervals', l: 'Intervals' },
  { v: 'hills', l: 'Hills' },
  { v: 'recovery', l: 'Recovery' },
];
const CLASSES: { v: ClassKind; l: string }[] = [
  { v: 'spin', l: 'Spin' },
  { v: 'hiit', l: 'HIIT' },
  { v: 'circuits', l: 'Circuits' },
  { v: 'yoga', l: 'Yoga' },
  { v: 'pilates', l: 'Pilates' },
  { v: 'other', l: 'Other' },
];
/** A box's number, or null when left blank. */
const optNum = (v: string): number | null => (v.trim() === '' ? null : num(v));

/**
 * A cardio session on day `d` (Phase L4 with L3): Save ticks it off with its minutes, distance and when you went, each
 * optional (runs can stay in Strava). Once ticked, "Not done after all" unticks it with Undo. The time is what really
 * happened (log = actual): it starts empty unless one was logged, with the planned time (the Planner's) only as a hint,
 * and is saved only when given; until then the row stays at its planned time. A day saved as it was, or a day still to
 * come, is shown read-only. Opened from Today, the Exercise tab and day pages.
 */
export function CardioLogSheet({ d, id }: { d: string; id: string }): ReactNode {
  const planned = cardioPlannedOn(d).find((x) => x.id === id),
    l = readDay(d).cardio?.find((x) => x.id === id),
    placed = placeDay(d).find((x) => x.key === `c${id}`),
    [mins, setMins] = useState(l?.mins != null ? String(l.mins) : ''),
    seedKm = l?.km != null ? String(distIn(l.km)) : '',
    [km, setKm] = useState(seedKm),
    [at, setAt] = useState(l?.at ?? '');
  if (!planned && !l) return <Gone />;
  const s = { id, act: (planned ?? l)?.act ?? 'run', ...((planned ?? l)?.type ? { type: (planned ?? l)?.type } : {}) },
    title = planned ? sessionTitle(planned) : sessionName({ act: s.act, type: s.type ?? 'easy' }),
    later = d > today(),
    locked = later || isFrozen(d),
    got = l ? [l.mins ? `${l.mins} min` : '', l.km ? fmtDist(l.km) : '', l.at ?? ''].filter(Boolean).join(' · ') : '';
  return (
    <SheetPage
      title={title}
      done={locked}
      save={
        locked
          ? undefined
          : {
              l: 'Save',
              on: () => {
                const m = optNum(mins),
                  // Typed in km or miles (Settings → Units, 16 Dec), kept in km.
                  // Unchanged, it keeps the km stored (no drift through miles and back; units review #2).
                  k = km === seedKm && l?.km != null ? l.km : kmFrom(unitsNow().d, optNum(km));
                if ((mins.trim() && m == null) || (km.trim() && k == null)) {
                  fail('Enter numbers, or leave a box blank.');
                  return;
                }
                A.logCardio(d, s, { mins: m, km: s.act === 'class' ? null : k, at: at || null });
              },
            }
      }
    >
      <p className="m0 hsub">{[fmtD(d), planned?.desc ? inDist(planned.desc) : ''].filter(Boolean).join(' · ')}</p>
      {locked ? (
        <small>
          {later
            ? 'You can tick it off on the day.'
            : `${l ? `Done${got ? `: ${got}` : ''}.` : 'Not ticked off.'} This day is saved as it was.`}
        </small>
      ) : (
        <>
          <div className="grid2">
            <Input type="number" label="Minutes (optional)" value={mins} onChange={setMins} mode="numeric" step="1" />
            {s.act === 'class' ? null : (
              <Input
                type="number"
                label={`Distance in ${distWord()} (optional)`}
                value={km}
                onChange={setKm}
                step="0.1"
              />
            )}
          </div>
          <TimeField label="When did you go?" value={at} onChange={setAt} optional />
          {!at && placed?.s ? <small>Planned for {placed.s}. Leave it blank to keep it there.</small> : null}
          <small>Saving ticks it off. Your runs can stay in Strava: this is only for the plan's next steps.</small>
          {l ? (
            <button
              type="button"
              className="btn text bad self-start"
              onClick={() => {
                closeSheet();
                A.untickCardio(d, id);
              }}
            >
              Not done after all
            </button>
          ) : null}
        </>
      )}
    </SheetPage>
  );
}

/** A fixed session: its day, the sport (or a class), what kind, and how long or how far. */
export function CardioFixedSheet({ id }: { id: string | null }): ReactNode {
  const p = exercisePlan().plan?.cardio,
    cur = id ? p?.fixed.find((x) => x.id === id) : undefined,
    taken = new Set((p?.fixed ?? []).filter((x) => x.id !== id).map((x) => x.day)),
    first = WEEK.find((d) => !taken.has(d)) ?? 6,
    [day, setDay] = useState<number>(cur?.day ?? first),
    [act, setAct] = useState<Activity>(cur?.act ?? (p?.acts.find((a) => a !== 'class') as Activity) ?? 'run'),
    [type, setType] = useState<SessionType>(cur?.type ?? 'long'),
    [cls, setCls] = useState<ClassKind>(cur?.cls ?? 'spin'),
    [mins, setMins] = useState(cur?.mins != null ? String(cur.mins) : ''),
    seedKm = cur?.km != null ? String(distIn(cur.km)) : '',
    [km, setKm] = useState(seedKm);
  if (!p) return <SheetPage title="Fixed session">Start a cardio plan first.</SheetPage>;
  const save = (): void => {
    const m = optNum(mins),
      k = act === 'class' ? null : km === seedKm && cur?.km != null ? cur.km : kmFrom(unitsNow().d, optNum(km));
    if ((mins.trim() && (m == null || m < 5 || m > 600)) || (act !== 'class' && km.trim() && (k == null || k <= 0))) {
      fail('Enter minutes from 5 to 600 and a distance above 0, or leave them blank.');
      return;
    }
    const r = setFixed(p, {
      ...(cur ? { id: cur.id } : {}),
      day,
      act,
      type: act === 'class' ? 'easy' : type,
      ...(act === 'class' ? { cls } : {}),
      ...(m != null ? { mins: m } : {}),
      ...(k != null ? { km: k } : {}),
      ...(cur?.at ? { at: cur.at } : {}),
    });
    if (!r.ok) {
      fail(
        r.reason === 'day-taken'
          ? `${dayFull(day)} already has a fixed session.`
          : r.reason === 'too-many'
            ? 'Up to one fixed session a day.'
            : 'Check the session.',
      );
      return;
    }
    A.saveCardioPlan(r.plan, cur ? 'Fixed session saved' : 'Fixed session added');
  };
  return (
    <SheetPage title={cur ? sessionTitle(cur) : 'Add a fixed session'} save={{ l: 'Save', on: save }}>
      <div className="f">
        <span aria-hidden="true">Day</span>
        <RadioGrid
          label="Day"
          items={WEEK.map((d) => ({ v: d, l: DN[d] ?? '', aria: dayFull(d), off: taken.has(d) }))}
          value={day}
          onPick={setDay}
          cols={7}
        />
      </div>
      <div className="f">
        <span aria-hidden="true">Activity</span>
        <RadioGrid
          label="Activity"
          items={[
            ...SPORTS.map((a) => ({ v: a as Activity, l: ACT_WORDS[a].n })),
            { v: 'class' as Activity, l: 'A class' },
          ]}
          value={act}
          onPick={setAct}
          wrap
        />
      </div>
      {act === 'class' ? (
        <div className="f">
          <span aria-hidden="true">Class</span>
          <RadioGrid label="Class" items={CLASSES} value={cls} onPick={setCls} wrap />
        </div>
      ) : (
        <div className="f">
          <span aria-hidden="true">Kind of session</span>
          <RadioGrid
            label="Kind of session"
            items={TYPES.map((x) => ({ ...x, off: x.v === 'hills' && act !== 'run' }))}
            value={type}
            onPick={setType}
            wrap
          />
        </div>
      )}
      <div className="grid2">
        <Input type="number" label="Minutes (optional)" value={mins} onChange={setMins} mode="numeric" step="1" />
        {act === 'class' ? null : (
          <Input type="number" label={`Distance in ${distWord()} (optional)`} value={km} onChange={setKm} step="0.1" />
        )}
      </div>
      {cur ? (
        <button
          type="button"
          className="btn text bad self-start"
          onClick={() => {
            const next = removeFixed(p, cur.id);
            if (next) A.saveCardioPlan(next, 'Fixed session removed');
            else closeSheet();
          }}
        >
          Remove this session
        </button>
      ) : null}
    </SheetPage>
  );
}

/** The plan's activities: at least one. A class stays when the plan had one. */
export function CardioActsSheet(): ReactNode {
  const p = exercisePlan().plan?.cardio,
    [acts, setActs] = useState<Activity[]>(p?.acts ?? ['run']);
  if (!p) return <SheetPage title="Activities">Start a cardio plan first.</SheetPage>;
  const sports = acts.filter((a) => a !== 'class');
  return (
    <SheetPage
      title="Activities"
      save={{
        l: 'Save',
        on: () => {
          if (!sports.length) {
            fail('Pick at least one.');
            return;
          }
          A.saveCardioPlan({ ...p, acts } satisfies CardioPlan, 'Activities saved');
        },
      }}
    >
      <div className="list">
        {SPORTS.map((a) => {
          const on = acts.includes(a);
          return (
            <button
              key={a}
              type="button"
              className="row rowb"
              role="switch"
              aria-checked={on}
              onClick={() => setActs(on ? acts.filter((x) => x !== a) : [...acts, a])}
            >
              <span className="lbl">
                <span className="what">{ACT_WORDS[a].n}</span>
              </span>
              <span className={`switch${on ? ' on' : ''}`} aria-hidden="true" />
            </button>
          );
        })}
      </div>
      <small>The first one is used for the suggested sessions. Classes come from your fixed sessions.</small>
    </SheetPage>
  );
}

/** Sessions a week, fixed ones included (so never fewer than those). */
export function CardioCountSheet(): ReactNode {
  const p = exercisePlan().plan?.cardio,
    [n, setN] = useState(p?.perWeek ?? 3);
  if (!p) return <SheetPage title="Sessions a week">Start a cardio plan first.</SheetPage>;
  const label = perWeekLabel(p);
  return (
    <SheetPage title={label} save={{ l: 'Save', on: () => A.saveCardioPlan({ ...p, perWeek: n }, `${label}: ${n}`) }}>
      <RadioGrid
        label={label}
        items={[1, 2, 3, 4, 5, 6, 7].map((v) => ({ v, l: String(v), off: v < p.fixed.length }))}
        value={n}
        onPick={setN}
      />
      <small>
        {p.fixed.length
          ? `Your ${p.fixed.length} fixed ${p.fixed.length === 1 ? 'session counts' : 'sessions count'} towards these.`
          : 'Fixed sessions count towards these.'}{' '}
        With five or more, two can be hard; otherwise one.
      </small>
    </SheetPage>
  );
}
