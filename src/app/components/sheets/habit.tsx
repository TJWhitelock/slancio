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
  cueOf,
  cueText,
  EVERY_DAY_LINE,
  FOURTH_NOTE,
  groupsFor,
  newInMonth,
  START,
  STEPS_INFO,
  upByName,
  WHERE,
} from '../../lib/habitstarts.ts';
import { routineOf } from '../../lib/habits.ts';
import { closeSheet, fail, type HabitFill, openSheet } from '../../lib/ui.ts';
import { DurationField, TimeField } from '../pickers.tsx';
import { Input, RadioGrid, RowBtn } from '../ui.tsx';
import { SheetPage, Step } from './frame.tsx';
import { Gone } from './parts.tsx';

const TYPES: { v: HabitType; l: string }[] = [
  { v: 'tick', l: 'Tick' },
  { v: 'count', l: 'Count' },
  { v: 'mins', l: 'Minutes' },
];
type WhenKind = 'day' | 'days' | 'times';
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
}): ReactNode {
  return (
    <div className="f">
      <span className="flab" aria-hidden="true">
        {p.label}
      </span>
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
    [t, setT] = useState<HabitType>(h?.t ?? 'tick'),
    [goal, setGoal] = useState(h?.goal != null ? String(h.goal) : ''),
    [size, setSize] = useState<number | null>(h?.size ?? null),
    [where, setWhere] = useState<Habit['where'] | null>(h?.where ?? null),
    [at, setAt] = useState(h?.at ?? ''),
    [kind, setKind] = useState<WhenKind | null>(kindOf(w, !!h || !!fill?.when)),
    [days, setDays] = useState<number[]>(w && 'days' in w ? w.days : []),
    [times, setTimes] = useState<number | null>(w && 'times' in w ? w.times : null),
    [cueKind, setCueKind] = useState<CueKind | null>(cue.kind),
    [cueAfter, setCueAfter] = useState(cue.text),
    [cueTime, setCueTime] = useState(cue.time),
    [fresh, setFresh] = useState<'yes' | 'no' | null>(h?.fresh == null ? null : h.fresh ? 'yes' : 'no'),
    [ask, setAsk] = useState(false),
    [info, setInfo] = useState(false);
  if (k && !h) return <Gone />;
  const info0 = start ? START[start] : null,
    own = start === '',
    // A start that has been picked or the person's own: the rest of the sheet shows.
    chosen = start !== null;
  const flip = (d: number): void => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort());
  const save = (sure: boolean): void => {
    // How often: none chosen is kept as not chosen (never every day for them).
    if (kind === 'times' && !times) {
      fail('Choose how many times a week');
      return;
    }
    const when: HabitWhen | undefined =
      kind === null ? { open: true } : kind === 'days' ? { days } : kind === 'times' && times ? { times } : undefined;
    // A fourth new habit in 28 days: one note, before it is added (the agreed rules: no cap).
    if (!h && !sure && fresh !== 'no' && newInMonth() >= 3) {
      setAsk(true);
      return;
    }
    const kindNow = info0?.kind,
      counted = kindNow === 'goal' && goal.trim() !== '',
      tt: HabitType = own ? t : counted ? 'count' : 'tick';
    A.saveHabit(k, {
      label: own ? label : kindNow === 'upby' ? upByName(at) : (info0?.l ?? label),
      sub: cueText(cueKind, cueAfter, cueTime),
      t: tt,
      goal: tt === 'tick' ? null : num(goal),
      when,
      ...(tt === 'tick' && (own || kindNow === 'size') && size ? { size } : {}),
      ...(start ? { start } : {}),
      ...(kindNow === 'phone' && where ? { where } : {}),
      ...(kindNow === 'upby' && at ? { at } : {}),
      ...(fresh ? { fresh: fresh === 'yes' } : {}),
      // A routine habit stays one while it's a tick (a changed one keeps what it was).
      ...(tt === 'tick' && (h?.routine ?? info0?.routine) ? { routine: h?.routine ?? info0?.routine } : {}),
    });
  };
  const cueLabel = kind === 'times' ? 'When does this usually fit? (optional)' : 'When will you do it? (optional)';
  return (
    <SheetPage
      title={h ? h.label : info0 ? info0.l : 'Add a habit'}
      save={{ l: h ? 'Done' : 'Add', on: () => save(false), off: !chosen }}
      info={start === 'steps' ? { label: 'About steps', on: () => setInfo(true) } : undefined}
      size="full"
    >
      {ask ? (
        <div className="callout" role="group" aria-label="Four new ones this month">
          <p className="m0" role="status">
            {FOURTH_NOTE}
          </p>
          <div className="btns eq">
            <button type="button" className="btn tonal sm" onClick={() => save(true)}>
              Add now
            </button>
            <button type="button" className="btn tonal sm" onClick={closeSheet}>
              Save it for later
            </button>
          </div>
        </div>
      ) : null}
      {h || fill ? null : (
        <StartPick
          value={start}
          onPick={(v) => {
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
          ) : (
            <Input type="number" label="Goal a day" value={goal} onChange={setGoal} mode="numeric" />
          )}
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
        <OneChips label="Which way?" items={WHERE} value={where ?? null} onPick={setWhere} />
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
          <OneChips label={cueLabel} items={CUES} value={cueKind} onPick={setCueKind} />
          {cueKind === 'after' ? <Input label="After what?" value={cueAfter} onChange={setCueAfter} max={60} /> : null}
          {cueKind === 'time' ? <TimeField label="Time" value={cueTime} onChange={setCueTime} optional /> : null}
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
