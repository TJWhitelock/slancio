// A habit's sheet (owner, 28 Dec: the corrected habits set-up, the agreed habits rules), the same from set-up's "Your
// habits" and from Settings › Habits. Adding one picks a ready-made start from the one list, or the person's own.
// The five daily starts ask only their amount, with nothing filled in (Tom's review, 28 Dec): Steps a goal a day left
// empty with its one helper line, Read, Meditate and Stretch a size with none selected, Water nothing (a tick, with the
// recommended amount as a guide; "Count what you drink" optional, 30 Dec). No "How often", "When will you do it?" or
// "Is this new for you?". One of your own asks its name, how you log it and how often, with nothing selected; Yoga
// (Settings) how often.
// Steps has an i button for its background, opened only by choice. Nothing appears because a goal is low.
import { type ReactNode, useState } from 'react';
import { num } from '../../../shared/model/dates.ts';
import type { HabitStart, HabitType, HabitWhen } from '../../../shared/model/types.ts';
import * as A from '../../lib/actions.ts';
import { cfg } from '../../lib/docs.ts';
import {
  COUNT_DRINKS,
  DRINK_FROM,
  EVERY_DAY_LINE,
  formOf,
  START,
  STEPS_INFO,
  startsFor,
  stepsKey,
  WATER_LINE,
  WATER_MORE,
  type WaterAnswers,
  waterGuide,
  waterOf,
  type WhenKind,
} from '../../lib/habitstarts.ts';
import { setupShown } from '../../lib/flow.ts';
import { routineOf } from '../../lib/habits.ts';
import { fail, type HabitFill, openSheet } from '../../lib/ui.ts';
import { DurationField } from '../pickers.tsx';
import { Input, RadioGrid, RowBtn } from '../ui.tsx';
import { PickRows } from '../HabitRows.tsx';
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
    w = h ? h.when : fill?.when,
    [start, setStart] = useState<HabitStart | '' | null>(h ? (h.start ?? '') : fill ? '' : null),
    [label, setLabel] = useState(h?.label ?? fill?.label ?? ''),
    // Nothing assumed (Tom's review, 28 Dec): one of your own opens with no way to log it chosen; a saved one is a tick
    // unless counted or timed.
    [t, setT] = useState<HabitType | null>(h ? (h.t ?? 'tick') : null),
    [goal, setGoal] = useState(h?.goal != null ? String(h.goal) : ''),
    [size, setSize] = useState<number | null>(h?.size ?? null),
    // "Make a habit for this" keeps its every day (or times a week); "+ Your own" starts with none selected.
    [kind, setKind] = useState<WhenKind | null>(kindOf(w, !!h || (!!fill && !fill.own))),
    [days, setDays] = useState<number[]>(w && 'days' in w ? w.days : []),
    [times, setTimes] = useState<number | null>(w && 'times' in w ? w.times : null),
    [info, setInfo] = useState(false),
    // Water's "Count what you drink" (30 Dec): off, nothing chosen, unless saved counted.
    [water, setWater] = useState<WaterAnswers>(waterOf(h));
  if (k && !h) return <Gone />;
  const info0 = start ? START[start] : null,
    own = start === '',
    // A start that has been picked or the person's own: the rest of the sheet shows.
    chosen = start !== null,
    // Done or Add waits for what the sheet asks (the approved mockup): a name, a goal, a size.
    ready =
      chosen &&
      !(own && !label.trim()) &&
      !(info0?.kind === 'goal' && !goal.trim()) &&
      !(info0?.kind === 'size' && !size);
  const flip = (d: number): void => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort());
  const save = (): void => {
    if (start === null) return;
    const f = formOf({ start, label, t, goal, size, kind, days, times, water }, h);
    if (typeof f === 'string') {
      fail(f);
      return;
    }
    // In set-up (its habits pages, or Your habits again from Your first week), no toast: none inside the flow.
    A.saveHabit(k, f, setupShown());
  };
  return (
    <SheetPage
      title={h ? h.label : info0 ? info0.l : 'Add a habit'}
      save={{ l: h ? 'Done' : 'Add', on: save, off: !ready }}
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
            if (v !== '') setLabel('');
          }}
        />
      )}
      {/* Routines and Techniques tick and start things for today: never from set-up (Tom, 30 Dec). */}
      {!h || setupShown() ? null : routineOf(h) === 'meditate' && h.t === undefined ? (
        <div className="list group">
          <RowBtn title="Techniques" chevron onClick={() => openSheet({ k: 'techniques', habit: h.k })} />
        </div>
      ) : h.routine && !h.t ? (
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
            placeholder={info0.l}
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
      ) : info0?.kind === 'water' ? (
        <WaterFields v={water} set={setWater} />
      ) : null}
      {chosen && !info0?.daily ? (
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

/** A new habit's start: the one list (with Yoga, Settings › Habits only adds habits here), or the person's own. */
function StartPick({ value, onPick }: { value: HabitStart | '' | null; onPick: (v: HabitStart | '') => void }) {
  return (
    <div className="hbpick">
      <PickRows
        label="Which habit?"
        rows={startsFor(true).map((s) => ({ k: s, l: START[s].l, note: START[s].note, on: value === s }))}
        onTap={(k) => onPick(k as HabitStart)}
      />
      <div className="list group">
        <button type="button" className="row rowb add" aria-pressed={value === ''} onClick={() => onPick('')}>
          <span className="lbl">
            <span className="what">+ Your own</span>
          </span>
        </button>
      </div>
    </div>
  );
}

/** Water (Tom, 28 Dec): a yes-or-no tick each day, the guide as a guide. "Count what you drink" (owner, 30 Dec; the
 *  approved mockup), off by default, asks what it's drunk from and how many a day, nothing chosen; Done says what's
 *  missing (formOf). The switch stays where it is when flipped. */
function WaterFields({ v, set }: { v: WaterAnswers; set: (v: WaterAnswers) => void }): ReactNode {
  return (
    <>
      <div className="list group">
        <button
          type="button"
          className="row rowb"
          role="switch"
          aria-checked={v.on}
          onClick={() => set({ ...v, on: !v.on })}
        >
          <span className="lbl">
            <span className="what">{COUNT_DRINKS}</span>
          </span>
          <span className={`switch${v.on ? ' on' : ''}`} aria-hidden="true" />
        </button>
      </div>
      {v.on ? (
        <>
          <OneChips<number | 'own'>
            label="Drink from"
            items={[...DRINK_FROM.map((c) => ({ v: c.ml, l: c.l })), { v: 'own' as const, l: 'Your own size' }]}
            value={v.from}
            onPick={(from) => set({ ...v, from })}
          />
          {v.from === 'own' ? (
            <Input
              type="number"
              label="Your own size (ml)"
              value={v.own}
              onChange={(own) => set({ ...v, own })}
              mode="numeric"
            />
          ) : null}
          <Input
            type="number"
            label="How many a day"
            value={v.count}
            onChange={(count) => set({ ...v, count })}
            mode="numeric"
          />
          <small className="hbguide">{waterGuide(typeof v.from === 'number' ? v.from : null)}</small>
        </>
      ) : (
        <div className="list group hbwater">
          <div className="row">
            <span className="lbl">
              <span className="what">A tick each day</span>
              <small>{WATER_LINE}</small>
            </span>
          </div>
        </div>
      )}
      <small>{WATER_MORE}</small>
    </>
  );
}
