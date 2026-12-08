// First sign-in: import a profile file, or answer a few questions to build a plan.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { buildPlan, defaultAnswers, type SetupAnswers } from '../../lib/setup.ts';
import { setPlan } from '../../lib/docs.ts';
import { go } from '../../lib/ui.ts';

import { CheckStep, PlanStep, type SetAnswer, TrackStep, WeekStep } from './steps.tsx';
import { Welcome } from './welcome.tsx';

export function Onboarding(): ReactNode {
  const [step, setStep] = useState(0);
  const [a, setA] = useState<SetupAnswers>(defaultAnswers);
  const set: SetAnswer = (k, v) => setA((o) => ({ ...o, [k]: v }));
  // Four steps: what to track, the week, the goal and targets, and a check. Parts for areas switched off are left out.
  const order = ['track', 'week', 'plan', 'check'] as const;
  const STEPS = order.length,
    at = order[step - 1];
  // On a step change: back to the top, and focus on the new step's heading so it is read out and Tab carries on from
  // there (the old step's button has gone). Not on first opening.
  const moved = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs on each step change, though it does not read the step
  useEffect(() => {
    if (!moved.current) return;
    window.scrollTo(0, 0);
    document.querySelector<HTMLElement>('#app h1')?.focus({ preventScroll: true });
  }, [step]);
  const goTo = (n: number) => {
    moved.current = true;
    setStep(n);
  };
  const nav = (
    <div className="btns fill">
      <button type="button" className="btn ghost" onClick={() => goTo(step - 1)}>
        Back
      </button>
      {step < STEPS ? (
        <button type="button" className="btn" onClick={() => goTo(step + 1)}>
          Next
        </button>
      ) : (
        <button
          type="button"
          className="btn"
          onClick={() => {
            setPlan(buildPlan(a));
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
      <Welcome onStart={() => goTo(1)} />
    ) : at === 'track' ? (
      <TrackStep a={a} setA={setA} nav={nav} />
    ) : at === 'week' ? (
      <WeekStep a={a} set={set} nav={nav} />
    ) : at === 'plan' ? (
      <PlanStep a={a} set={set} setA={setA} nav={nav} />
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
