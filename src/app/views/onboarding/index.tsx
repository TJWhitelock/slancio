// First sign-in (14 Dec): Welcome, then one screen, About you (photo, names and @handle, so Friends is ready) and what
// to plan; or a profile file to import. Each area chosen is then set up on its own tab the first time it is opened
// (views/setup), so the first run is short.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AboutYou } from './about.tsx';
import { Welcome } from './welcome.tsx';

export function Onboarding(): ReactNode {
  const [step, setStep] = useState(0);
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
  return (
    <main id="app" className="onboard">
      {step === 0 ? <Welcome onStart={() => goTo(1)} /> : <AboutYou onBack={() => goTo(0)} />}
    </main>
  );
}
