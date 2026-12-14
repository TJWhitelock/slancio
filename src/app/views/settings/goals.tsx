// How long each area runs (Phase K's Goals; since 14 Dec on its area's own page, not a page of its own): training on
// Programme ("How long it runs"), study on Plans and exams. Each carries on with no end date (ongoing, the default) or
// runs to a date: training for a block of weeks from this week, study to the exam. A date brings the week count ("Week
// 3 of 12") and phases; days gone by keep what they had. Switching loses nothing: a dated goal put away can be brought
// back, and every change has Undo.
import type { ReactNode } from 'react';
import { fmtD, today } from '../../../shared/model/dates.ts';
import * as A from '../../lib/actions.ts';
import { goalsState } from '../../lib/coaching.ts';
import { READ_ONLY } from '../../lib/changes/goals.ts';
import { cfg } from '../../lib/docs.ts';
import { headerLabel, todayLabel, weeksOf, type Goals } from '../../lib/goals.ts';
import { openSheet } from '../../lib/ui.ts';
import { PlanLength } from '../../components/PlanLength.tsx';
import { ChoiceRows, RowBtn } from '../../components/ui.tsx';

/** How long it runs, in a few words: today's week or countdown, or "Ongoing". */
export const goalsValue = (): string => todayLabel(goalsState().goals, today()) ?? 'Ongoing';

/** A dated training goal put away (switched to ongoing) that hasn't finished: it can be brought back. (Study comes
 *  back with "Until the exam": the exam date stays in Targets and dates.) */
function putAway(g: Goals, t: string): string | null {
  const cur = g.training;
  if (cur.kind !== 'ongoing' || !cur.was) return null;
  const { stopped, end } = cur.was;
  return (stopped && stopped > end) || end < t ? null : end;
}

/** Programme → How long it runs: ongoing, or a block of weeks from this week (with a way back to an end date put
 *  away). */
export function TrainingLength(): ReactNode {
  const t = today(),
    st = goalsState(t),
    g = st.goals,
    s = cfg().settings,
    tr = g.training,
    trWeeks = tr.kind === 'dated' && tr.end >= t ? weeksOf(tr) : 0,
    trBack = putAway(g, t),
    label = tr.kind === 'dated' ? headerLabel(tr, t) : null;
  return (
    <section className="sgroup" aria-labelledby="gl-train">
      <h2 className="over" id="gl-train">
        How long it runs
      </h2>
      {st.readOnly ? <p className="callout">{READ_ONLY}</p> : null}
      <PlanLength
        label="How long it runs"
        bare
        ongoing
        weeks={trWeeks}
        start={tr.kind === 'dated' ? tr.start : t}
        exam={s.track.study ? s.exam : ''}
        onPick={(w) => {
          if (w !== trWeeks) A.setTrainingWeeks(w);
        }}
      />
      {trBack ? (
        <div className="list group">
          <RowBtn
            title="Back to your end date"
            meta={`Ends ${fmtD(trBack)}`}
            onClick={() => A.restoreGoal('training')}
          />
        </div>
      ) : null}
      {label ? <small className="num">Today: {label}.</small> : null}
    </section>
  );
}

/** Plans and exams → How long study runs: ongoing, or until the exam (a countdown and a run-up at the end). */
export function StudyLength(): ReactNode {
  const t = today(),
    st = goalsState(t),
    s = cfg().settings,
    sd = st.goals.study,
    sdDated = sd.kind === 'dated' && sd.end >= t,
    examAhead = !!s.exam && s.exam >= t,
    label = sd.kind === 'dated' ? headerLabel(sd, t, 'study') : null;
  return (
    <section className="sgroup" aria-labelledby="gl-study">
      <h2 className="over" id="gl-study">
        How long study runs
      </h2>
      {st.readOnly ? <p className="callout">{READ_ONLY}</p> : null}
      <ChoiceRows label="How long study runs" className="group">
        <RowBtn
          title="Ongoing"
          checked={!sdDated}
          onClick={() => {
            if (sdDated) A.setGoalOngoing('study');
          }}
        />
        <RowBtn
          title="Until the exam"
          meta={
            sdDated
              ? `${s.examName || 'Exam'} on ${fmtD(sd.end)}`
              : examAhead
                ? `${s.examName || 'Exam'} on ${fmtD(s.exam)}`
                : 'Set the exam date first'
          }
          checked={sdDated}
          onClick={() => {
            if (sdDated) return;
            if (examAhead) A.setStudyExam(s.exam);
            else openSheet({ k: 'exam' });
          }}
        />
      </ChoiceRows>
      {label ? <small className="num">Today: {label}.</small> : null}
    </section>
  );
}
