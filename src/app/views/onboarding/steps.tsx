// The parts each area's own set-up uses (views/setup): the personal trainer and the food targets. (The first run's
// questions are onboarding/about.tsx since 14 Dec.)
import { useState, type ReactNode } from 'react';
import type { SetupAnswers } from '../../lib/setup.ts';
import { defaultAnswers, withOwn } from '../../lib/setup.ts';
import { toast } from '../../lib/ui.ts';

import { Num, Suggest } from './fields.tsx';
import { KcalAsk } from '../../components/KcalAsk.tsx';
import { cfg } from '../../lib/docs.ts';
import { kcalCheck } from '../../lib/kcalfloor.ts';
import { buildCtx, kcalRuleNow } from '../../lib/health.ts';
import { SplitChoice, TrainerQuestions } from '../settings/trainer.tsx';
import { choose, cleanAnswers, type Answers } from '../../lib/trainer.ts';

export type SetAnswer = <K extends keyof SetupAnswers>(k: K, v: SetupAnswers[K]) => void;
export type SetAll = (f: (o: SetupAnswers) => SetupAnswers) => void;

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

/** The personal trainer: optional, the same six questions and split cards as on Exercise. A split chosen here sets the
 *  workouts a week and the workouts. */
export function TrainerPart({ a, setA }: { a: SetupAnswers; setA: SetAll }): ReactNode {
  const [open, setOpen] = useState(!!a.split),
    ta: Answers = a.trainer ?? cleanAnswers({ days: a.lifts, length: 45 }),
    setTa = (t: Answers): void => setA((o) => ({ ...o, trainer: t })),
    ch = a.split ? choose(ta, a.split, buildCtx()) : null;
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
            onChoose={(id) =>
              setA((o) => ({ ...o, trainer: ta, split: id, lifts: choose(ta, id, buildCtx()).card.days }))
            }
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
  const mine = (k: 'kcal' | 'protein' | 'carbs' | 'fat' | 'fibre', v: number): void => setA((o) => withOwn(o, k, v));
  return (
    <Part title="Food targets">
      <Suggest
        kcal={a.track.kcal}
        onUse={(v) => {
          // The calculator's own answer needs no "Use anyway?" (calorie floors, 17 Dec).
          const { kept, ...t } = v;
          setA((o) => ({ ...o, ...t, kcalOk: t.kcal, calcKept: kept }));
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
            <Num
              label="Calories a day"
              value={a.kcal}
              onChange={(v) => mine('kcal', v)}
              max={20000}
              invalid={
                a.kcal !== cfg().settings.kcal &&
                a.kcal >= 100 &&
                kcalCheck(a.kcal, cfg().settings.sex, kcalRuleNow()) === 'stop'
              }
              describedBy="su-kcal-floor"
            />
          ) : null}
          <Num label="Protein a day (g)" value={a.protein} onChange={(v) => mine('protein', v)} max={1000} />
          <Num label="Carbs a day (g)" value={a.carbs} onChange={(v) => mine('carbs', v)} max={2000} />
          <Num label="Fat a day (g)" value={a.fat} onChange={(v) => mine('fat', v)} max={1000} />
          <Num label="Fibre a day (g)" value={a.fibre} onChange={(v) => mine('fibre', v)} max={500} />
        </div>
      ) : null}
      {own && a.track.kcal ? (
        <KcalAsk
          kcal={a.kcal}
          ok={a.kcalOk}
          onOk={(n) => set('kcalOk', n)}
          id="su-kcal-floor"
          kept={cfg().settings.kcal}
        />
      ) : null}
      <small>Starting points you can change any time, not medical advice.</small>
    </Part>
  );
}
