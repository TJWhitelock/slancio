// Change programme (combined review, 14 Dec): the one way to change weight training, in place of Pick a programme,
// Personal trainer and Your split. One set of questions (days, experience, aim, where, anything to avoid), the split
// suggested for the answers (splits.ts) with the others ranked after it, and "Your own" (its editor). Choosing one
// opens a sheet for its weekdays and how long it runs; nothing changes until then. The older ready-made programmes
// were removed (18 Dec, the workout audit): the splits are the one library.
import { type ReactNode, useState } from 'react';
import { SPLITS } from '../../../shared/model/splits.ts';
import { cleanAnswers, type Answers } from '../../../shared/model/trainer.ts';
import { cfg } from '../../lib/docs.ts';
import { EXERCISE_READ_ONLY, exercisePlan, exercisePlanOn } from '../../lib/exercise.ts';
import { planOn } from '../../lib/dated.ts';
import { today } from '../../../shared/model/dates.ts';
import { NavBar } from '../../components/NavBar.tsx';
import { kitShown, onChooseSplit, SplitChoice, startAnswers, TrainerQuestions } from '../settings/trainer.tsx';

/** The split in use today in a few words: "Upper/lower, 4 days" or "Your own". Read
 *  through the dated plan, so a change dated later doesn't show early. */
export function splitName(): string {
  const s = exercisePlanOn(today())?.split;
  return s && s.id !== 'own' ? SPLITS[s.id].name : 'Your own';
}
/** The Programme row's value: "Full body, 3 days" (the name says its days), or "Your own · 4 days" (the workouts a
 *  week in effect today). */
export function programmeValue(): string {
  const s = exercisePlanOn(today())?.split;
  if (s && s.id !== 'own') return SPLITS[s.id].name;
  const n = planOn(today()).settings.lifts;
  return `Your own · ${n} ${n === 1 ? 'day' : 'days'}`;
}

export function SplitPage(): ReactNode {
  const { readOnly } = exercisePlan(),
    lifts = cfg().settings.lifts,
    [a, setA] = useState<Answers>(() => cleanAnswers({ ...startAnswers(), days: Math.min(6, Math.max(1, lifts)) })),
    // Home-kit plan: the splits at home are built from what there is (kept in Settings, from the row above).
    aa: Answers = a.place === 'home' ? { ...a, kit: [...kitShown(a)] } : a;
  return (
    <>
      <NavBar title="Change programme" />
      {readOnly ? <p className="callout">{EXERCISE_READ_ONLY}</p> : null}
      <small>
        General guidance for healthy adults, not personal medical advice. Stop and swap any exercise that hurts.
      </small>
      {readOnly ? null : (
        <section className="card">
          <TrainerQuestions a={a} set={setA} />
        </section>
      )}
      {readOnly ? null : <SplitChoice a={aa} onChoose={onChooseSplit(aa)} />}
    </>
  );
}
