// How long training runs (Phase K's Goals; since 14 Dec on Programme, "How long it runs"): it carries on with no end
// date (ongoing, the default) or runs for a block of weeks from this week. Study's is each subject's own "After the
// exam" on Subjects and exams (final walk N2). A date brings the week count ("Week 3 of 12") and phases; days gone by
// keep what they had. Switching loses nothing: a dated goal put away can be brought back, and every change has Undo.
import type { ReactNode } from 'react';
import { fmtD, today } from '../../../shared/model/dates.ts';
import * as A from '../../lib/actions.ts';
import { goalsState } from '../../lib/coaching.ts';
import { cfg } from '../../lib/docs.ts';
import { headerLabel, weeksOf, type Goals } from '../../lib/goals.ts';
import { PlanLength } from '../../components/PlanLength.tsx';
import { RowBtn } from '../../components/ui.tsx';

/** How long it runs, in a few words: today's week or countdown, or "Ongoing". */
/** Training's own: how long it runs (set-up audit M13: "Training · 24 days to your exam" was study's). */
export const goalsValue = (): string => headerLabel(goalsState().goals.training, today(), 'training') ?? 'Ongoing';

/** A dated training goal put away (switched to ongoing) that hasn't finished: it can be brought back. */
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
    st = goalsState(),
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
