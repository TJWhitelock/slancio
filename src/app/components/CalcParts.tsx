// The calorie calculator's answer and its "Keep these answers" switch (owner, 17 Dec), shared by set-up's "Work them
// out", the per-area set-up card and Settings → Nutrition → Work my targets out again.
import { type ReactNode, useId } from 'react';
import { answers } from '../lib/coaching.ts';
import {
  type Aim,
  type BodyIn,
  PACE,
  type Pace,
  paceWords,
  pacesFor,
  proteinWhy,
  type Suggested,
} from '../lib/setup.ts';

const kc = (n: number): string => n.toLocaleString('en-GB');

/** The answer: calories as a range with the likely pace, protein with its reason, and how it was worked out. */
export function CalcResult(p: {
  r: Suggested;
  b: Pick<BodyIn, 'aim' | 'lifts' | 'age' | 'weight' | 'moderate'>;
  kcal: boolean;
}): ReactNode {
  const id = useId();
  // Named by its own heading; changes are read out as the answers change (review, 17 Dec).
  return (
    <section className="calccard" aria-labelledby={id} aria-live="polite">
      <p className="muted" id={id}>
        Your targets
      </p>
      {p.kcal ? (
        <>
          <p className="calcbig num">About {kc(p.r.kcal)} kcal a day</p>
          <p className="muted num">
            Somewhere between {kc(p.r.low)} and {kc(p.r.high)}
          </p>
        </>
      ) : null}
      <p className="calcmid num">{p.r.protein} g protein</p>
      <p className="muted">{proteinWhy(p.r, p.b)}</p>
      <p className="muted">
        {/* Lose fat, build muscle has its own line under the choice, not a weekly pace (batch O3). */}
        {p.kcal && p.b.aim !== 'recomp' ? `${paceWords(p.r.weekKg)} ` : ''}Worked out from your age, height, weight and
        activity. It’s an estimate: after four weeks your own trend says more.
      </p>
    </section>
  );
}

/** "Keep these answers" (on unless switched off): kept privately in the plan, to work the targets out again later. */
export function KeepSwitch(p: { on: boolean; flip: () => void }): ReactNode {
  return (
    <button type="button" className="row rowb calckeep" role="switch" aria-checked={p.on} onClick={p.flip}>
      <span className="lbl">
        <span className="what">Keep these answers so I can update your targets as your weight changes</span>
      </span>
      <span className={`switch${p.on ? ' on' : ''}`} aria-hidden="true" />
    </button>
  );
}

/** The paces offered for an aim: "Faster" building only in the first two years of lifting (not "experienced"). */
export function paceItems(aim: Aim | null): { v: Pace; l: string }[] {
  const lots = answers()?.level === 'experienced';
  return pacesFor(aim)
    .filter((v) => !(v === 'faster' && lots))
    .map((v) => ({ v, l: PACE[v].l }));
}
