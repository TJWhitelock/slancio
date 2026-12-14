// Change programme (combined review, 14 Dec): the one way to change weight training, in place of Pick a programme,
// Personal trainer and Your split. One set of questions (days, experience, aim, where, anything to avoid), the split
// suggested for the answers (splits.ts) with the others ranked after it, and "Your own" (its editor). Choosing one
// opens a sheet for its weekdays and how long it runs; nothing changes until then. The older ready-made programmes are
// a row away; picking one drops the split from today (changes/plan.ts applyProgramme), with Undo.
import { type ReactNode, useState } from 'react';
import { PROGRAMMES } from '../../../shared/model/programmes.ts';
import { SPLITS } from '../../../shared/model/splits.ts';
import { cleanAnswers, type Answers } from '../../../shared/model/trainer.ts';
import { cfg } from '../../lib/docs.ts';
import { EXERCISE_READ_ONLY, exercisePlan, exercisePlanOn } from '../../lib/exercise.ts';
import { planOn } from '../../lib/dated.ts';
import { today } from '../../../shared/model/dates.ts';
import { go } from '../../lib/ui.ts';
import { RowBtn } from '../../components/ui.tsx';
import { NavBar } from '../../components/NavBar.tsx';
import { onChooseSplit, SplitChoice, startAnswers, TrainerQuestions } from '../settings/trainer.tsx';

/** The split (or programme) in use today in a few words: "Upper/lower 4", "Your own", or a programme's name. Read
 *  through the dated plan, so a change dated later doesn't show early. */
export function splitName(): string {
  const s = exercisePlanOn(today())?.split;
  if (s) return s.id === 'own' ? 'Your own' : SPLITS[s.id].name;
  return PROGRAMMES[cfg().settings.prog]?.name ?? 'Your own';
}
/** The Programme row's value: "Your own · 4 days" (the workouts a week in effect today). */
export function programmeValue(): string {
  const n = planOn(today()).settings.lifts;
  return `${splitName()} · ${n} ${n === 1 ? 'day' : 'days'}`;
}

export function SplitPage(): ReactNode {
  const { readOnly } = exercisePlan(),
    lifts = cfg().settings.lifts,
    [a, setA] = useState<Answers>(() => cleanAnswers({ ...startAnswers(), days: Math.min(6, Math.max(2, lifts)) }));
  return (
    <>
      <NavBar title="Change programme" />
      {readOnly ? <p className="callout">{EXERCISE_READ_ONLY}</p> : null}
      <small>
        General guidance for healthy adults, not personal medical advice. If you are pregnant, have a health condition,
        an injury or pain, check with your GP or a physiotherapist first. Stop and swap any exercise that hurts.
      </small>
      {readOnly ? null : (
        <section className="card">
          <TrainerQuestions a={a} set={setA} />
        </section>
      )}
      {readOnly ? null : <SplitChoice a={a} onChoose={onChooseSplit(a)} />}
      <div className="list group">
        <RowBtn
          title="Ready-made programmes"
          chevron
          opener="page-programmes"
          onClick={() => go('more', 'programmes')}
        />
      </div>
    </>
  );
}
