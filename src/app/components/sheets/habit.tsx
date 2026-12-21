// Adding or changing one of your own habits: a ready-made start (new habits only), its name, an optional note, whether
// it is ticked, counted or timed, and when it is due (every day, chosen days or times a week; 15 Dec decisions).
import { type ReactNode, useState } from 'react';
import { num } from '../../../shared/model/dates.ts';
import type { Habit, HabitType, HabitWhen } from '../../../shared/model/types.ts';
import * as A from '../../lib/actions.ts';
import { cfg } from '../../lib/docs.ts';
import { Input, RadioGrid, RowBtn } from '../ui.tsx';
import { type HabitFill, openSheet } from '../../lib/ui.ts';
import { DurationField } from '../pickers.tsx';
import { durOf, durWords } from '../../lib/durwords.ts';
import { routineOf } from '../../lib/habits.ts';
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
 *  habit, never the special `steps` one (Fable's review). Nothing arrives with a number (ranked list 8, 17 Dec, the
 *  habits research): Steps and Water are counted with the goal left blank (Steps with a helper line), the rest are
 *  ticks, with minutes one tap away. */
export const HABIT_STARTS: { l: string; t: HabitType; help?: string; routine?: Habit['routine'] }[] = [
  { l: 'Steps', t: 'count', help: 'Your usual day plus 500 to 1,000 is a good start.' },
  { l: 'Water', t: 'count' },
  // Yoga batch A (19 Dec): these two offer the ready-made routines; a plain tick still counts.
  { l: 'Yoga', t: 'tick', routine: 'yoga' },
  { l: 'Stretch', t: 'tick', routine: 'stretch' },
  { l: 'Read', t: 'tick' },
  // Yoga batch B (20 Dec): Meditate offers its techniques; a plain tick still counts.
  { l: 'Meditate', t: 'tick', routine: 'meditate' },
  { l: 'Walk', t: 'tick' },
  // Said as what to do, not what to stop (ranked list 9, 17 Dec, the habits research).
  { l: 'Phone on charge', t: 'tick' },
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

/** `k` is the habit to change, or null for a new one (`fill`: its name and when, from "Make a habit for this"). */
export function HabitSheet({ k, fill }: { k: string | null; fill?: HabitFill }): ReactNode {
  const h = k ? cfg().habits.find((x) => x.k === k) : undefined;
  const [label, setLabel] = useState(h?.label ?? fill?.label ?? ''),
    [sub, setSub] = useState(h?.sub ?? ''),
    [t, setT] = useState<HabitType>(h?.t ?? 'tick'),
    [goal, setGoal] = useState(h?.goal != null ? String(h.goal) : ''),
    w = h ? h.when : fill?.when,
    [kind, setKind] = useState<WhenKind>(!w ? 'day' : 'days' in w ? 'days' : 'times'),
    [days, setDays] = useState<number[]>(w && 'days' in w ? w.days : [1, 3, 5]),
    [times, setTimes] = useState(w && 'times' in w ? w.times : 3),
    [start, setStart] = useState<string | null>(null),
    // Only while it is still that start's habit (renamed, it's the person's own: review).
    startHelp = label.trim() === start ? HABIT_STARTS.find((x) => x.l === start)?.help : undefined;
  if (k && !h) return <Gone />;
  const flip = (d: number): void => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort());
  return (
    <SheetPage
      title={h ? 'Change habit' : 'Add a habit'}
      save={{
        l: h ? 'Save' : 'Add',
        on: () => {
          // A routine habit stays one while it's a tick (a new one from the Yoga or Stretch start; a changed one keeps
          // what it was).
          const routine = h ? h.routine : HABIT_STARTS.find((x) => x.l === start)?.routine;
          return A.saveHabit(k, {
            label,
            sub,
            t,
            goal: num(goal),
            when: whenOf(kind, days, times),
            ...(routine && t === 'tick' ? { routine } : {}),
          });
        },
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
              setGoal('');
            }}
          />
        </div>
      )}
      {h && routineOf(h) === 'meditate' && t === 'tick' ? (
        <div className="list group">
          <RowBtn title="Techniques" chevron onClick={() => openSheet({ k: 'techniques', habit: h.k })} />
        </div>
      ) : h?.routine && t === 'tick' ? (
        <div className="list group">
          <RowBtn title="Routines" chevron onClick={() => openSheet({ k: 'routines', habit: h.k })} />
        </div>
      ) : null}
      <Input label="Name" value={label} onChange={setLabel} max={60} />
      <div className="q">
        <span className="ql" aria-hidden="true">
          How you log it
        </span>
        <RadioGrid items={TYPES} value={t} onPick={setT} label="How you log it" />
        <small>{HELP[t]}</small>
      </div>
      {/* No time of day (owner, 18 Dec). A tick can say how long, in words under its name ("10 min"), picked on the
          wheels; minutes are a goal on the same wheels. */}
      {t === 'tick' ? (
        <DurationField
          label="How long (optional)"
          mins={durOf(sub)}
          maxH={3}
          start={10}
          optional
          onChange={(m) => setSub(durWords(m))}
        />
      ) : t === 'mins' ? (
        <DurationField
          label="Goal a day"
          mins={num(goal) ?? 0}
          maxH={24}
          start={20}
          onChange={(m) => setGoal(String(m))}
        />
      ) : null}
      {t === 'count' ? <Input type="number" label="Goal a day" value={goal} onChange={setGoal} mode="numeric" /> : null}
      {t === 'count' && startHelp ? <small>{startHelp}</small> : null}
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
      {/* Ranked list 17 (17 Dec, the habits research): two lines of information, on adding a habit only. */}
      {h ? null : (
        <small>
          A daily habit takes about two months to feel automatic, and that varies a lot. A day off makes no measurable
          difference.
        </small>
      )}
      {h ? (
        <button type="button" className="btn text bad" onClick={() => A.removeHabit(h.k)}>
          Remove habit
        </button>
      ) : null}
    </SheetPage>
  );
}
