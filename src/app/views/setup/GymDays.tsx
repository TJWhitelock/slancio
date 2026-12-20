// Set-up rework C5 (19 Dec, the owner's recommended mockup): the gym days as seven day chips, the right number on, each
// on-chip with its workout in a short word under it (Push, Pull, Legs, Full, Upper, Lower; 20 Dec: the one day
// control, DayChips). The one place gym days are set:
// under Your workouts in Exercise, and the same days in Your week. A chip past the number of workouts is refused.
import { type ReactNode, useId, useState } from 'react';
import { inSessionOrder } from '../../../shared/model/gymdays.ts';
import { DayChips } from '../../components/DayChips.tsx';

/** "Turn a day off first" is said only while the days on and the number of workouts are as they were when a further
 *  day was refused (Fable's review, M7: it never cleared). */
export function saysFull(
  at: { days: readonly number[]; n: number } | null,
  days: readonly number[],
  n: number,
): boolean {
  return !!at && at.n === n && at.days.length === days.length && at.days.every((d, i) => days[i] === d);
}

export function GymDays(p: {
  label: string;
  /** The days on, in session order. */
  days: readonly number[];
  /** How many must be on (the workouts a week). */
  n: number;
  /** The workout on each day, in session order, as a short word (Exercise only). */
  words?: readonly string[];
  /** One line under the chips: where the days come from, or why they were placed so. */
  hint?: string;
  /** The days picked, in session order. */
  onChange: (days: number[]) => void;
}): ReactNode {
  const id = useId(),
    [fullAt, setFullAt] = useState<{ days: readonly number[]; n: number } | null>(null),
    full = saysFull(fullAt, p.days, p.n);
  return (
    <div className="f" data-q="gym-days">
      <span className="flab" id={`${id}l`}>
        {p.label}
      </span>
      <DayChips
        label={p.label}
        labelledBy={`${id}l`}
        value={p.days}
        word={(d) => p.words?.[p.days.indexOf(d)]}
        onTap={(d, on) => {
          if (on) {
            setFullAt(null);
            p.onChange(p.days.filter((x) => x !== d));
          } else if (p.days.length >= p.n) setFullAt({ days: p.days, n: p.n });
          else {
            setFullAt(null);
            p.onChange(inSessionOrder([...p.days, d], p.days));
          }
        }}
      />
      <small className="fhint gymhint" role="status">
        {full ? 'Turn a day off first' : (p.hint ?? '')}
      </small>
    </div>
  );
}
