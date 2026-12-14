// The first run's two questions (Phase L2: a name, and the areas wanted), and the parts each area's own set-up uses
// (views/setup): the personal trainer and the food targets.
import { createContext, useContext, useState, type ReactNode } from 'react';
import type { SetupAnswers } from '../../lib/setup.ts';
import { defaultAnswers } from '../../lib/setup.ts';
import type { SetupArea } from '../../../shared/model/types.ts';
import { MAX_NAME } from '../../../shared/model/validate.ts';
import { toast } from '../../lib/ui.ts';
import { Input } from '../../components/ui.tsx';

import { Num, Suggest } from './fields.tsx';
import { AreaChoices } from '../settings/track.tsx';
import { SplitChoice, TrainerQuestions } from '../settings/trainer.tsx';
import { choose, cleanAnswers, type Answers } from '../../lib/trainer.ts';

export type SetAnswer = <K extends keyof SetupAnswers>(k: K, v: SetupAnswers[K]) => void;
export type SetAll = (f: (o: SetupAnswers) => SetupAnswers) => void;

/** Which step this is ("Step 2 of 5"), for the step's heading. */
export const StepNo = createContext('');
/**
 * A step's heading, focused on arrival. It starts with "Step 2 of 5: " for screen readers, as the focus lands on it
 * and passes over the step bar (G review r1a #2).
 */
function StepTitle({ children }: { children: ReactNode }): ReactNode {
  const n = useContext(StepNo);
  return (
    <h1 className="h2" tabIndex={-1}>
      {n ? <span className="sr">{n}: </span> : null}
      {children}
    </h1>
  );
}

/** A heading inside a part. */
export const Sub = ({ children }: { children: ReactNode }): ReactNode => <h3>{children}</h3>;

/** A part of a set-up: its own heading and no buttons. */
export function Part({ title, info, children }: { title: string; info?: ReactNode; children: ReactNode }): ReactNode {
  return (
    <div className="part">
      {info ? (
        <div className="infoline">
          <h2 className="part-h">{title}</h2>
          {info}
        </div>
      ) : (
        <h2 className="part-h">{title}</h2>
      )}
      {children}
    </div>
  );
}

/** A step of its own: a card with the step's heading (focused on arrival) and the Back and Next buttons. */
function StepCard({ title, children, nav }: { title: string; children: ReactNode; nav: ReactNode }): ReactNode {
  return (
    <section className="card">
      <StepTitle>{title}</StepTitle>
      {children}
      {nav}
    </section>
  );
}

/** First run, step 1: what to call the person. Optional: without one, You shows the account. */
export function NameStep({ a, set, nav }: { a: SetupAnswers; set: SetAnswer; nav: ReactNode }): ReactNode {
  return (
    <StepCard title="Your name" nav={nav}>
      <Input
        label="What should we call you?"
        value={a.name}
        onChange={(v) => set('name', v)}
        max={MAX_NAME}
        autoComplete="given-name"
      />
      {/* True of the plan's name: Friends uses the name chosen there, which only starts as this (review, 14 Dec). */}
      <small>Shown on You. Only you see it, unless you use it in Friends.</small>
    </StepCard>
  );
}

/** First run, step 2: the areas wanted. Each one chosen is set up on its own tab the first time it is opened. */
export function AreasStep({ a, setA, nav }: { a: SetupAnswers; setA: SetAll; nav: ReactNode }): ReactNode {
  const on: Record<SetupArea, boolean> = {
    exercise: a.track.train,
    study: a.track.study,
    diet: a.track.food !== 'off',
    planner: a.planner,
  };
  const set = (k: SetupArea, v: boolean): void =>
    setA((o) =>
      k === 'planner'
        ? { ...o, planner: v }
        : {
            ...o,
            track: {
              ...o.track,
              ...(k === 'exercise' ? { train: v } : k === 'study' ? { study: v } : { food: v ? 'meals' : 'off' }),
            },
          },
    );
  return (
    <StepCard title="Your areas" nav={nav}>
      <small>Choose what you want help with. Each one is set up when you first open it.</small>
      <AreaChoices on={on} set={set} />
      <small>You can switch areas on or off any time in Settings.</small>
    </StepCard>
  );
}

/** The personal trainer: optional, the same six questions and split cards as on Exercise. A split chosen here sets the
 *  workouts a week and, with a ready-made programme, the workouts. */
export function TrainerPart({ a, setA }: { a: SetupAnswers; setA: SetAll }): ReactNode {
  const [open, setOpen] = useState(!!a.split),
    ta: Answers = a.trainer ?? cleanAnswers({ days: a.lifts, length: 45 }),
    setTa = (t: Answers): void => setA((o) => ({ ...o, trainer: t })),
    ch = a.split ? choose(ta, a.split) : null;
  return (
    <>
      <Sub>Personal trainer</Sub>
      <small>Five questions and the trainer suggests a split. You can also do this later from Exercise.</small>
      <button type="button" className="chip self-start tap" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Hide the trainer' : 'Help me choose'}
      </button>
      {open ? (
        <>
          <TrainerQuestions a={ta} set={setTa} />
          {ch ? (
            <p className="callout" role="status">
              <b>Chosen: {ch.card.name}. </b>
              {ch.note ?? 'It fits your answers.'}
            </p>
          ) : null}
          <SplitChoice
            a={ta}
            chosen={a.split}
            own={false}
            onChoose={(id) => setA((o) => ({ ...o, trainer: ta, split: id, lifts: choose(ta, id).card.days }))}
          />
        </>
      ) : null}
    </>
  );
}

/** Food targets: worked out from a few details, or typed in. */
export function FoodPart({ a, set, setA }: { a: SetupAnswers; set: SetAnswer; setA: SetAll }): ReactNode {
  const [own, setOwn] = useState(false),
    [used, setUsed] = useState(false);
  // Targets that differ from the starting ones were chosen, even after hiding the numbers.
  const d0 = defaultAnswers(),
    chosen = (['kcal', 'protein', 'carbs', 'fat', 'fibre'] as const).some((k) => a[k] !== d0[k]);
  return (
    <Part title="Food targets">
      <Suggest
        kcal={a.track.kcal}
        onUse={(v) => {
          setA((o) => ({ ...o, ...v }));
          setUsed(true);
          toast('Targets filled in. You can still change them.');
        }}
      />
      {used || own || chosen ? (
        <p className="m0 num">
          Your targets: {a.track.kcal ? <b>{a.kcal} kcal</b> : null}
          {a.track.kcal ? ' and ' : null}
          <b>{a.protein} g protein</b> a day, {a.carbs} g carbs, {a.fat} g fat, {a.fibre} g fibre.
        </p>
      ) : (
        <p className="m0 num">
          Starting targets: {a.track.kcal ? `${a.kcal} kcal and ` : ''}
          {a.protein} g protein a day
        </p>
      )}
      <button type="button" className="chip self-start" aria-expanded={own} onClick={() => setOwn(!own)}>
        {own ? 'Hide the numbers' : 'Set my own numbers'}
      </button>
      {own ? (
        <div className="grid2">
          {a.track.kcal ? (
            <Num label="Calories a day" value={a.kcal} onChange={(v) => set('kcal', v)} max={20000} />
          ) : null}
          <Num label="Protein a day (g)" value={a.protein} onChange={(v) => set('protein', v)} max={1000} />
          <Num label="Carbs a day (g)" value={a.carbs} onChange={(v) => set('carbs', v)} max={2000} />
          <Num label="Fat a day (g)" value={a.fat} onChange={(v) => set('fat', v)} max={1000} />
          <Num label="Fibre a day (g)" value={a.fibre} onChange={(v) => set('fibre', v)} max={500} />
        </div>
      ) : null}
      <small>
        Starting points you can change any time, not medical advice. With a health condition, check your targets with
        your GP or a dietitian.
      </small>
    </Part>
  );
}
