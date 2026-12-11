// Phase L4, Exercise → Your plan → History: every workout finished, newest first, with its sets as logged that day
// (never "of" the plan's: workouts follow the plan as it is now, L4–L6 int r1 #3). Each opens that day's Exercise page,
// to see or correct it.
import type { ReactNode } from 'react';
import { fmtD } from '../../../shared/model/dates.ts';
import { allDays, cfg, readDay } from '../../lib/docs.ts';
import { isWorkout, liftDone } from '../../lib/plan.ts';
import { sessionTotals } from '../../lib/train.ts';
import { isOpen, openDay, toggleOpen } from '../../lib/ui.ts';
import { RowBtn, RowLink } from '../../components/ui.tsx';
import { NavBar } from '../../components/NavBar.tsx';

/** The days a workout was finished, newest first. */
export const workoutDays = (): string[] => allDays().filter(liftDone).reverse();
/** "38 workouts". */
export function historyValue(): string {
  const n = workoutDays().length;
  return `${n} ${n === 1 ? 'workout' : 'workouts'}`;
}

const FIRST = 30;
export function HistoryPage(): ReactNode {
  const days = workoutDays(),
    all = isOpen('ex-history-all'),
    shown = all ? days : days.slice(0, FIRST);
  return (
    <>
      <NavBar title="History" />
      {days.length ? (
        <div className="list group">
          {shown.map((d) => {
            const g = readDay(d).gym,
              sets = sessionTotals(g).sets,
              name = g && isWorkout(g.choice) ? (cfg().workouts[g.choice]?.name ?? 'Workout') : 'Workout';
            return (
              <RowBtn
                key={d}
                title={name}
                meta={`${fmtD(d)} · ${sets} ${sets === 1 ? 'set' : 'sets'}`}
                chevron
                opener={`hist-${d}`}
                onClick={() => openDay('gym', d)}
              />
            );
          })}
        </div>
      ) : (
        <p className="m0 hsub">Workouts you finish show here.</p>
      )}
      {days.length > FIRST ? (
        <RowLink expanded={all} onClick={() => toggleOpen('ex-history-all', all)}>
          {all ? 'Show fewer' : `Show all ${days.length}`}
        </RowLink>
      ) : null}
    </>
  );
}
