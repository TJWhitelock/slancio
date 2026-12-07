// First sign-in: import a profile file, or answer a few questions to build a plan.
import { useState, type ReactNode } from 'react';
import { buildPlan, defaultAnswers, type SetupAnswers } from '../../lib/setup.ts';
import { setPlan } from '../../lib/docs.ts';
import { go, toast } from '../../lib/ui.ts';

import {
  CheckStep,
  DayStep,
  FoodStep,
  GoalStep,
  HabitsStep,
  type SetAnswer,
  StudyStep,
  TrackStep,
  TrainingStep,
} from './steps.tsx';
import { Welcome } from './welcome.tsx';

export function Onboarding(): ReactNode {
  const [step, setStep] = useState(0);
  const [a, setA] = useState<SetupAnswers>(defaultAnswers);
  const set: SetAnswer = (k, v) => setA((o) => ({ ...o, [k]: v }));
  // The steps for areas switched off are skipped.
  const order = [
    'track',
    'day',
    ...(a.track.train ? ['training'] : []),
    ...(a.track.study ? ['study'] : []),
    'goal',
    ...(a.track.food !== 'off' ? ['food'] : []),
    ...(a.track.habits ? ['habits'] : []),
    'check',
  ] as const;
  const STEPS = order.length,
    at = order[step - 1];
  const nav = (
    <div className="btns fill">
      <button type="button" className="btn ghost" onClick={() => setStep(step - 1)}>
        Back
      </button>
      {step < STEPS ? (
        <button
          type="button"
          className="btn"
          onClick={() => {
            setStep(step + 1);
            window.scrollTo(0, 0);
          }}
        >
          Next
        </button>
      ) : (
        <button
          type="button"
          className="btn"
          onClick={() => {
            setPlan(buildPlan(a));
            toast('Your plan is ready');
            go('today');
          }}
        >
          Create my plan
        </button>
      )}
    </div>
  );
  const progress =
    step > 0 ? (
      <div
        className="strip steps"
        role="img"
        aria-label={`Step ${step} of ${STEPS}`}
        style={{ gridTemplateColumns: `repeat(${STEPS}, 1fr)` }}
      >
        {Array.from({ length: STEPS }, (_, i) => (
          <span key={i} className={i < step ? 'now' : ''} />
        ))}
      </div>
    ) : null;

  const body =
    step === 0 ? (
      <Welcome onStart={() => setStep(1)} />
    ) : at === 'track' ? (
      <TrackStep a={a} setA={setA} nav={nav} />
    ) : at === 'day' ? (
      <DayStep a={a} set={set} nav={nav} />
    ) : at === 'training' ? (
      <TrainingStep a={a} set={set} nav={nav} />
    ) : at === 'study' ? (
      <StudyStep a={a} set={set} nav={nav} />
    ) : at === 'goal' ? (
      <GoalStep a={a} set={set} nav={nav} />
    ) : at === 'food' ? (
      <FoodStep a={a} set={set} setA={setA} nav={nav} />
    ) : at === 'habits' ? (
      <HabitsStep a={a} set={set} nav={nav} />
    ) : (
      <CheckStep a={a} nav={nav} />
    );
  return (
    <main id="app" className="onboard">
      {progress}
      {body}
    </main>
  );
}
