// A habit's sheet (owner, 28 Dec: the corrected habits set-up, the agreed habits rules), the same from set-up's "Your
// habits" and from Settings › Habits. Adding one picks a ready-made start from the four groups, or the person's own.
// A start asks only its own question, with nothing filled in: Steps and Water a goal a day left empty (with the one
// helper line each), Read, Meditate and Stretch a size with none selected, Phone on charge its three equal choices,
// Up by… a blank time. Then how often (none selected), when it fits (optional, kept in the Note) and whether it is new.
// Steps has an i button for its background, opened only by choice. Nothing appears because a goal is low.
import { type ReactNode, useState } from 'react';
import { num } from '../../../shared/model/dates.ts';
import type { Habit, HabitStart, HabitType, HabitWhen } from '../../../shared/model/types.ts';
import * as A from '../../lib/actions.ts';
import { cfg } from '../../lib/docs.ts';
import {
  CUES,
  type CueKind,
  cueKindOf,
  cueOf,
  EVERY_DAY_LINE,
  formOf,
  groupsFor,
  START,
  STEPS_INFO,
  stepsKey,
  WHERE,
  type WhenKind,
} from '../../lib/habitstarts.ts';
import { routineOf } from '../../lib/habits.ts';
import { fail, type HabitFill, openSheet } from '../../lib/ui.ts';
import { DurationField, TimeField } from '../pickers.tsx';
import { Input, RadioGrid, RowBtn } from '../ui.tsx';
import { SheetPage, Step } from './frame.tsx';
import { Gone } from './parts.tsx';

const TYPES: { v: HabitType; l: string }[] = [
  { v: 'tick', l: 'Tick' },
  { v: 'count', l: 'Count' },
  { v: 'mins', l: 'Minutes' },
];
const KINDS: { v: WhenKind; l: string }[] = [
  { v: 'day', l: 'Every day' },
  { v: 'days', l: 'Chosen days' },
  { v: 'times', l: 'Times a week' },
];
// Monday first, as the app's weeks run; stored as 0 Sunday to 6 Saturday.
const DAYS = [1, 2, 3, 4, 5, 6, 0].map((v) => ({
  v,
  l: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][v] as string,
  aria: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][v] as string,
}));
const TIMES = [1, 2, 3, 4, 5, 6].map((v) => ({ v, l: String(v) }));
const FRESH: { v: 'yes' | 'no'; l: string }[] = [
  { v: 'yes', l: 'Yes' },
  { v: 'no', l: 'Most days already' },
];
/** How often as the sheet shows it: none selected for a habit whose how often was never chosen. */
const kindOf = (w: HabitWhen | undefined, set: boolean): WhenKind | null =>
  !set ? null : !w ? 'day' : 'open' in w ? null : 'days' in w ? 'days' : 'times';

/** Chips where one or none is on: a tap on the one that is on takes it off again. */
function OneChips<T extends string | number>(p: {
  label: string;
  items: readonly { v: T; l: string }[];
  value: T | null;
  onPick: (v: T | null) => void;
  /** Read out only: the sheet's title already says what the choice is (Phone on charge). */
  quiet?: boolean;
}): ReactNode {
  return (
    <div className="f">
      {p.quiet ? null : (
        <span className="flab" aria-hidden="true">
          {p.label}
        </span>
      )}
      <div className="chips" role="group" aria-label={p.label}>
        {p.items.map((it) => {
          const on = it.v === p.value;
          return (
            <button
              key={String(it.v)}
              type="button"
              className={`chip${on ? ' on' : ''}`}
              aria-pressed={on}
              onClick={() => p.onPick(on ? null : it.v)}
            >
              {it.l}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** `k` is the habit to change, or null for a new one (`fill`: its name and when, from "Make a habit for this"; or
 *  set-up's "+ Your own"). */
export function HabitSheet({ k, fill }: { k: string | null; fill?: HabitFill }): ReactNode {
  const h = k ? cfg().habits.find((x) => x.k === k) : undefined,
    cue = cueOf(h?.sub ?? ''),
    w = h ? h.when : fill?.when,
    [start, setStart] = useState<HabitStart | '' | null>(h ? (h.start ?? '') : fill ? '' : null),
    [label, setLabel] = useState(h?.label ?? fill?.label ?? ''),
    // Nothing assumed (Tom's review, 28 Dec): one of your own opens with no way to log it chosen; a saved one is a tick
    // unless counted or timed.
    [t, setT] = useState<HabitType | null>(h ? (h.t ?? 'tick') : null),
    [goal, setGoal] = useState(h?.goal != null ? String(h.goal) : ''),
    [size, setSize] = useState<number | null>(h?.size ?? null),
    [where, setWhere] = useState<Habit['where'] | null>(h?.where ?? null),
    [at, setAt] = useState(h?.at ?? ''),
    // "Make a habit for this" keeps its every day (or times a week); "+ Your own" starts with none selected.
    [kind, setKind] = useState<WhenKind | null>(kindOf(w, !!h || (!!fill && !fill.own))),
    [days, setDays] = useState<number[]>(w && 'days' in w ? w.days : []),
    [times, setTimes] = useState<number | null>(w && 'times' in w ? w.times : null),
    [cueKind, setCueKind] = useState<CueKind | null>(h ? cueKindOf(h) : null),
    [cueTouched, setCueTouched] = useState(false),
    [cueAfter, setCueAfter] = useState(cue.text),
    [cueTime, setCueTime] = useState(cue.time),
    [fresh, setFresh] = useState<'yes' | 'no' | null>(h?.fresh == null ? null : h.fresh ? 'yes' : 'no'),
    [info, setInfo] = useState(false);
  if (k && !h) return <Gone />;
  const info0 = start ? START[start] : null,
    own = start === '',
    // A start that has been picked or the person's own: the rest of the sheet shows.
    chosen = start !== null;
  const flip = (d: number): void => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort());
  const save = (): void => {
    if (start === null) return;
    const f = formOf(
      {
        start,
        label,
        t,
        goal,
        size,
        where: where ?? null,
        at,
        kind,
        days,
        times,
        cueKind,
        cueTouched,
        cueAfter,
        cueTime,
        fresh,
      },
      h,
    );
    if (typeof f === 'string') {
      fail(f);
      return;
    }
    // In set-up's habits pages, no toast (no toasts inside the flow).
    A.saveHabit(k, f, !!cfg().settings.setup?.habits);
  };
  const cueLabel = kind === 'times' ? 'When does this usually fit? (optional)' : 'When will you do it? (optional)';
  return (
    <SheetPage
      title={h ? h.label : info0 ? info0.l : 'Add a habit'}
      save={{ l: h ? 'Done' : 'Add', on: save, off: !chosen }}
      info={start === 'steps' ? { label: 'About steps', on: () => setInfo(true) } : undefined}
      size="full"
    >
      {h || fill ? null : (
        <StartPick
          value={start}
          onPick={(v) => {
            // One Steps: picking it when the plan has one opens that one.
            const there = v === 'steps' ? stepsKey() : undefined;
            if (there) {
              openSheet({ k: 'habit', id: there });
              return;
            }
            setStart(v);
            setGoal('');
            setSize(null);
            setWhere(null);
            setAt('');
            if (v !== '') setLabel('');
          }}
        />
      )}
      {h && routineOf(h) === 'meditate' && h.t === undefined ? (
        <div className="list group">
          <RowBtn title="Techniques" chevron onClick={() => openSheet({ k: 'techniques', habit: h.k })} />
        </div>
      ) : h?.routine && !h.t ? (
        <div className="list group">
          <RowBtn title="Routines" chevron onClick={() => openSheet({ k: 'routines', habit: h.k })} />
        </div>
      ) : null}
      {own ? (
        <>
          <Input label="Name" value={label} onChange={setLabel} max={60} />
          <div className="q">
            <span className="ql" aria-hidden="true">
              How you log it
            </span>
            <RadioGrid items={TYPES} value={t} onPick={setT} label="How you log it" />
          </div>
          {t === 'tick' ? (
            <DurationField
              label="How long (optional)"
              mins={size ?? 0}
              maxH={3}
              start={0}
              optional
              onChange={(m) => setSize(m || null)}
            />
          ) : t === 'mins' ? (
            <DurationField
              label="Goal a day"
              mins={num(goal) ?? 0}
              maxH={24}
              start={0}
              onChange={(m) => setGoal(String(m))}
            />
          ) : t === 'count' ? (
            <Input type="number" label="Goal a day" value={goal} onChange={setGoal} mode="numeric" />
          ) : null}
        </>
      ) : info0?.kind === 'goal' ? (
        <>
          <Input
            type="number"
            label="Goal a day"
            value={goal}
            onChange={setGoal}
            mode="numeric"
            placeholder={start === 'steps' ? 'Steps' : 'Glasses'}
          />
          {info0.help ? <small>{info0.help}</small> : null}
        </>
      ) : info0?.kind === 'size' ? (
        <OneChips
          label="How long"
          items={(info0.sizes ?? []).map((m) => ({ v: m, l: `${m} min` }))}
          value={size}
          onPick={setSize}
        />
      ) : info0?.kind === 'phone' ? (
        <OneChips label="Which way?" items={WHERE} value={where ?? null} onPick={setWhere} quiet />
      ) : info0?.kind === 'upby' ? (
        <TimeField label="Time" value={at} onChange={setAt} optional />
      ) : null}
      {chosen ? (
        <>
          <div className="q">
            <span className="ql" aria-hidden="true">
              How often
            </span>
            <RadioGrid label="How often" items={KINDS} value={kind} onPick={setKind} wrap />
            {kind === 'day' ? <small>{EVERY_DAY_LINE}</small> : null}
          </div>
          {kind === 'days' ? (
            <div className="f">
              <span className="flab" aria-hidden="true">
                Days
              </span>
              <div className="chips days" role="group" aria-label="Days">
                {DAYS.map((d) => {
                  const on = days.includes(d.v);
                  return (
                    <button
                      key={d.v}
                      type="button"
                      className={`chip${on ? ' on' : ''}`}
                      aria-pressed={on}
                      aria-label={d.aria}
                      onClick={() => flip(d.v)}
                    >
                      {d.l}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
          {kind === 'times' ? (
            <div className="q">
              <span className="ql" aria-hidden="true">
                Times a week
              </span>
              <RadioGrid label="Times a week" items={TIMES} value={times} onPick={setTimes} />
            </div>
          ) : null}
          <OneChips
            label={cueLabel}
            items={CUES}
            value={cueKind}
            onPick={(v) => {
              setCueKind(v);
              setCueTouched(true);
            }}
          />
          {cueKind === 'after' ? (
            <Input
              label="After what?"
              value={cueAfter}
              onChange={(v) => {
                setCueAfter(v);
                setCueTouched(true);
              }}
              max={60}
            />
          ) : null}
          {cueKind === 'time' ? (
            <TimeField
              label="Time"
              value={cueTime}
              onChange={(v) => {
                setCueTime(v);
                setCueTouched(true);
              }}
              optional
            />
          ) : null}
          <div className="q">
            <span className="ql" aria-hidden="true">
              Is this new for you?
            </span>
            <RadioGrid label="Is this new for you?" items={FRESH} value={fresh} onPick={setFresh} wrap />
          </div>
        </>
      ) : null}
      {h ? (
        <button type="button" className="btn text bad" onClick={() => A.removeHabit(h.k)}>
          Remove habit
        </button>
      ) : null}
      {start === 'steps' ? (
        <Step open={info} title="About steps" onBack={() => setInfo(false)}>
          <p className="m0">{STEPS_INFO}</p>
        </Step>
      ) : null}
    </SheetPage>
  );
}

/** A new habit's start: the four groups (with Yoga, Settings › Habits only adds habits here), or the person's own. */
function StartPick({ value, onPick }: { value: HabitStart | '' | null; onPick: (v: HabitStart | '') => void }) {
  return (
    <div className="hbpick">
      {groupsFor(true).map((g) => (
        <div key={g.t} className="fsec">
          <h3 className="over" id={`hs-${g.t}`}>
            {g.t}
          </h3>
          <div className="chips" role="group" aria-labelledby={`hs-${g.t}`}>
            {g.starts.map((s) => {
              const on = value === s;
              return (
                <button
                  key={s}
                  type="button"
                  className={`chip${on ? ' on' : ''}`}
                  aria-pressed={on}
                  onClick={() => onPick(s)}
                >
                  {START[s].l}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      <div className="chips" role="group" aria-label="Your own">
        <button
          type="button"
          className={`chip${value === '' ? ' on' : ''}`}
          aria-pressed={value === ''}
          onClick={() => onPick('')}
        >
          Your own
        </button>
      </div>
    </div>
  );
}
