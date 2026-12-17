// Adding or changing one of your own habits: a ready-made start (new habits only), its name, an optional note, whether
// it is ticked, counted or timed, and when it is due (every day, chosen days or times a week; 15 Dec decisions).
import { type ReactNode, useState } from 'react';
import { num } from '../../../shared/model/dates.ts';
import type { HabitType, HabitWhen } from '../../../shared/model/types.ts';
import * as A from '../../lib/actions.ts';
import { cfg } from '../../lib/docs.ts';
import { Input, RadioGrid } from '../ui.tsx';
import { SheetPage } from './frame.tsx';
import { Gone } from './parts.tsx';

const TYPES: { v: HabitType; l: string }[] = [
  { v: 'tick', l: 'Tick' },
  { v: 'count', l: 'Count' },
  { v: 'mins', l: 'Minutes' },
];
const HELP: Record<HabitType, string> = {
  tick: 'Done or not, like “Take vitamins”.',
  count: 'A number a day with a goal, like 8 glasses of water.',
  mins: 'Minutes a day with a goal, like 20 minutes of reading.',
};

/** Ready-made habits (owner's list). Each fills the form; everything can be changed. Steps gets its own key like any
 *  habit, never the special `steps` one (Fable's review). */
export const HABIT_STARTS: { l: string; t: HabitType; goal?: number }[] = [
  { l: 'Steps', t: 'count', goal: 8000 },
  { l: 'Water', t: 'count', goal: 8 },
  { l: 'Stretch', t: 'mins', goal: 10 },
  { l: 'Read', t: 'mins', goal: 20 },
  { l: 'Meditate', t: 'mins', goal: 10 },
  { l: 'Walk', t: 'mins', goal: 30 },
  { l: 'No phone in bed', t: 'tick' },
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
const whenOf = (k: WhenKind, days: number[], times: number): HabitWhen | undefined =>
  k === 'days' ? { days } : k === 'times' ? { times } : undefined;

/** `k` is the habit to change, or null for a new one. */
export function HabitSheet({ k }: { k: string | null }): ReactNode {
  const h = k ? cfg().habits.find((x) => x.k === k) : undefined;
  const [label, setLabel] = useState(h?.label ?? ''),
    [sub, setSub] = useState(h?.sub ?? ''),
    [t, setT] = useState<HabitType>(h?.t ?? 'tick'),
    [goal, setGoal] = useState(h?.goal != null ? String(h.goal) : ''),
    w = h?.when,
    [kind, setKind] = useState<WhenKind>(!w ? 'day' : 'days' in w ? 'days' : 'times'),
    [days, setDays] = useState<number[]>(w && 'days' in w ? w.days : [1, 3, 5]),
    [times, setTimes] = useState(w && 'times' in w ? w.times : 3),
    [start, setStart] = useState<string | null>(null);
  if (k && !h) return <Gone />;
  const flip = (d: number): void => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort());
  return (
    <SheetPage
      title={h ? 'Change habit' : 'Add a habit'}
      save={{
        l: h ? 'Save' : 'Add',
        on: () => A.saveHabit(k, { label, sub, t, goal: num(goal), when: whenOf(kind, days, times) }),
      }}
      size="full"
    >
      {h ? null : (
        <div className="q">
          <span className="ql" aria-hidden="true">
            Start from
          </span>
          <RadioGrid
            label="Start from"
            wrap
            items={[...HABIT_STARTS.map((x) => ({ v: x.l, l: x.l })), { v: '', l: 'Your own' }]}
            value={start}
            onPick={(v) => {
              setStart(v);
              const x = HABIT_STARTS.find((y) => y.l === v);
              // The name follows the start only while empty or still a start's own name, never over typing (review).
              if (!label.trim() || HABIT_STARTS.some((y) => y.l === label)) setLabel(x?.l ?? '');
              setT(x?.t ?? 'tick');
              setGoal(x?.goal != null ? String(x.goal) : '');
            }}
          />
        </div>
      )}
      <Input label="Name" value={label} onChange={setLabel} max={60} />
      <Input label="Note" value={sub} onChange={setSub} max={160} />
      <div className="q">
        <span className="ql" aria-hidden="true">
          How you log it
        </span>
        <RadioGrid
          items={TYPES}
          value={t}
          onPick={(v) => {
            setT(v);
            // A sensible goal to start from, which can be changed.
            // Also when it still holds the other type's suggestion, so 8 glasses don't become 8 minutes.
            const other = v === 'mins' ? '8' : '20';
            if (v !== 'tick' && (!goal || (goal === other && !h?.goal))) setGoal(v === 'mins' ? '20' : '8');
          }}
          label="How you log it"
        />
        <small>{HELP[t]}</small>
      </div>
      {t !== 'tick' ? (
        <Input
          type="number"
          label={t === 'mins' ? 'Goal a day (minutes)' : 'Goal a day'}
          value={goal}
          onChange={setGoal}
          mode="numeric"
        />
      ) : null}
      <div className="q">
        <span className="ql" aria-hidden="true">
          When
        </span>
        <RadioGrid label="When" items={KINDS} value={kind} onPick={setKind} />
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
      {h ? (
        <button type="button" className="btn text bad" onClick={() => A.removeHabit(h.k)}>
          Remove habit
        </button>
      ) : null}
    </SheetPage>
  );
}
