// Adding or changing one of your own habits: its name, an optional note, and whether it is ticked, counted or timed.
import { type ReactNode, useState } from 'react';
import { num } from '../../../shared/model/dates.ts';
import type { HabitType } from '../../../shared/model/types.ts';
import * as A from '../../lib/actions.ts';
import { cfg } from '../../lib/docs.ts';
import { Input, RadioGrid } from '../ui.tsx';
import { Cancel } from './parts.tsx';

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

/** `k` is the habit to change, or null for a new one. */
export function HabitSheet({ k }: { k: string | null }): ReactNode {
  const h = k ? cfg().habits.find((x) => x.k === k) : undefined;
  const [label, setLabel] = useState(h?.label ?? ''),
    [sub, setSub] = useState(h?.sub ?? ''),
    [t, setT] = useState<HabitType>(h?.t ?? 'tick'),
    [goal, setGoal] = useState(h?.goal != null ? String(h.goal) : '');
  if (k && !h) return <Cancel l="Close" />;
  return (
    <>
      <h2>{h ? 'Change habit' : 'Add a habit'}</h2>
      <Input label="Name" value={label} onChange={setLabel} max={60} />
      <Input label="Note (optional)" value={sub} onChange={setSub} max={160} />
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
      {h ? <small>Changing how it's logged or the goal also changes how past days count.</small> : null}
      <button type="button" className="btn" onClick={() => A.saveHabit(k, { label, sub, t, goal: num(goal) })}>
        {h ? 'Save' : 'Add habit'}
      </button>
      {h ? (
        <button type="button" className="btn danger ghost" onClick={() => A.removeHabit(h.k)}>
          Remove habit
        </button>
      ) : null}
      <Cancel />
    </>
  );
}
