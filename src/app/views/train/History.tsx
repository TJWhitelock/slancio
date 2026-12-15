// Phase L4, Exercise → Past workouts (follow-ups, 14 Dec; it was Your plan → History): every workout finished, newest first, with its sets as logged that day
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

/** Workouts finished, a row each: its name, day and sets, opening that day's Exercise page. Also Exercise's Recent. */
export function WorkoutRows({ days }: { days: readonly string[] }): ReactNode {
  return (
    <div className="list group">
      {days.map((d) => {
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
  );
}

const FIRST = 30;
export function HistoryPage(): ReactNode {
  const days = workoutDays(),
    all = isOpen('ex-history-all'),
    shown = all ? days : days.slice(0, FIRST);
  return (
    <>
      <NavBar title="Past workouts" />
      {days.length ? <WorkoutRows days={shown} /> : <p className="m0 hsub">Workouts you finish show here.</p>}
      {days.length > FIRST ? (
        <RowLink expanded={all} onClick={() => toggleOpen('ex-history-all', all)}>
          {all ? 'Show fewer' : `Show all ${days.length}`}
        </RowLink>
      ) : null}
    </>
  );
}
