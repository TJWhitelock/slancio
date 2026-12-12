// First sign-in: import a profile file, or answer two questions (Phase L2: a name and the areas wanted) to start a
// plan. Each area chosen is then set up on its own tab the first time it is opened (views/setup), so the first run is
// short; the plan starts from set-up's usual answers until then.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { buildPlan, defaultAnswers, type SetupAnswers } from '../../lib/setup.ts';
import { setPlan } from '../../lib/docs.ts';
import { go } from '../../lib/ui.ts';

import { AreasStep, NameStep, type SetAnswer, StepNo } from './steps.tsx';
import { Welcome } from './welcome.tsx';

export function Onboarding(): ReactNode {
  const [step, setStep] = useState(0);
  const [a, setA] = useState<SetupAnswers>(defaultAnswers);
  const set: SetAnswer = (k, v) => setA((o) => ({ ...o, [k]: v }));
  const order = ['name', 'areas'] as const;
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
      <button type="button" className="btn tonal" onClick={() => goTo(step - 1)}>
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
            // Today is already the screen on record behind set-up, so nothing else resets the scroll: start at its
            // top (before go, so the position it notes for Today is the top too), with the focus on its title.
            window.scrollTo(0, 0);
            setPlan(buildPlan(a));
            go('today');
            requestAnimationFrame(() => document.querySelector<HTMLElement>('#app h1')?.focus({ preventScroll: true }));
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
        className="stepbar"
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
    ) : at === 'name' ? (
      <NameStep a={a} set={set} nav={nav} />
    ) : (
      <AreasStep a={a} setA={setA} nav={nav} />
    );
  return (
    <main id="app" className="onboard">
      {progress}
      <StepNo.Provider value={step > 0 ? `Step ${step} of ${STEPS}` : ''}>{body}</StepNo.Provider>
    </main>
  );
}
