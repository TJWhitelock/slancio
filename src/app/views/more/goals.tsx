// Settings → Goals (Phase K): each area carries on with no end date (ongoing, the default) or runs to a date. Training
// runs for a block of weeks from this week, study to the exam, and eating is ongoing only for now. A date brings the
// week count ("Week 3 of 12") and phases; days gone by keep what they had. Switching loses nothing: a dated goal put
// away can be brought back, and every change has Undo.
import type { ReactNode } from 'react';
import { fmtD, today } from '../../../shared/model/dates.ts';
import * as A from '../../lib/actions.ts';
import { goalsState } from '../../lib/coaching.ts';
import { READ_ONLY } from '../../lib/changes/goals.ts';
import { cfg } from '../../lib/docs.ts';
import { headerLabel, todayLabel, weeksOf, type Goals } from '../../lib/goals.ts';
import { openSheet } from '../../lib/ui.ts';
import { NavBar } from '../../components/NavBar.tsx';
import { PlanLength } from '../../components/PlanLength.tsx';
import { ChoiceRows, RowBtn } from '../../components/ui.tsx';

/** The Goals row's value on the Settings hub: today's week or countdown, or "Ongoing". */
export const goalsValue = (): string => todayLabel(goalsState().goals, today()) ?? 'Ongoing';

/** A dated training goal put away (switched to ongoing) that hasn't finished: it can be brought back. (Study comes
 *  back with "Until the exam": the exam date stays in Targets and dates.) */
function putAway(g: Goals, t: string): string | null {
  const cur = g.training;
  if (cur.kind !== 'ongoing' || !cur.was) return null;
  const { stopped, end } = cur.was;
  return (stopped && stopped > end) || end < t ? null : end;
}

export function GoalsPage(): ReactNode {
  const t = today(),
    st = goalsState(t),
    g = st.goals,
    s = cfg().settings,
    tr = g.training,
    sd = g.study,
    trWeeks = tr.kind === 'dated' && tr.end >= t ? weeksOf(tr) : 0,
    trBack = putAway(g, t),
    sdDated = sd.kind === 'dated' && sd.end >= t,
    examAhead = !!s.exam && s.exam >= t;
  const now = (label: string | null): ReactNode => (label ? <small className="num">Today: {label}.</small> : null);
  return (
    <>
      <NavBar title="Goals" />
      <p className="m0">
        Each area carries on with no end date unless you give it one. A date adds a week count and phases. Days gone by
        keep what they had.
      </p>
      {st.readOnly ? <p className="callout">{READ_ONLY}</p> : null}
      {s.track.train ? (
        <section className="sgroup" aria-labelledby="gl-train">
          <h2 className="over" id="gl-train">
            Training
          </h2>
          <PlanLength
            label="Training"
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
          {now(tr.kind === 'dated' ? headerLabel(tr, t) : null)}
        </section>
      ) : null}
      {s.track.study ? (
        <section className="sgroup" aria-labelledby="gl-study">
          <h2 className="over" id="gl-study">
            Study
          </h2>
          <ChoiceRows label="Study" className="group">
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
          {now(sd.kind === 'dated' ? headerLabel(sd, t, 'study') : null)}
          <small>Weekly hours carry on either way. The exam adds a countdown and a revision run-up at the end.</small>
        </section>
      ) : null}
      {s.track.food === 'off' ? null : (
        <section className="sgroup" aria-labelledby="gl-eat">
          <h2 className="over" id="gl-eat">
            Eating
          </h2>
          <ChoiceRows label="Eating" className="group">
            <RowBtn title="Ongoing" checked onClick={() => {}} />
          </ChoiceRows>
          <small>Eating goals are ongoing for now.</small>
        </section>
      )}
    </>
  );
}
