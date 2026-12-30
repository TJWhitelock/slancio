// The slim first run's pages (owner, 23 Dec; mockups r3 to r6): Exercise's "Your training" (its other pages are in
// YourWeek.tsx, 27 Dec), Nutrition as "What you eat" and "Your targets". What they don't ask comes from lib/flow.ts
// (fillExercise, quickDiet); Nutrition's full pages stay as Fine-tune.
import { type ReactNode, useId } from 'react';
import { ALLERGEN_NAME, ALLERGENS, type Allergen } from '../../../shared/model/prefs.ts';
import { RUN_ANSWERS, RUN_FOR, RUN_FOR_QUESTION, RUN_QUESTION } from '../../../shared/model/runwalk.ts';
import * as F from '../../lib/flow.ts';
import { moderateOn } from '../../lib/foodprefs.ts';
import { AIM, DAY, type DayKind, RECOMP_LINE, SESSIONS, type Sessions } from '../../lib/setup.ts';
import {
  aimOffered,
  aimsFor,
  holdFloor,
  kcalRuleNow,
  noLossFor,
  noLossNow,
  noLossText,
  recompNow,
} from '../../lib/noloss.ts';
import { kcalCheck } from '../../lib/kcalfloor.ts';
import { KcalAsk } from '../../components/KcalAsk.tsx';
import { Num } from '../onboarding/fields.tsx';
import { cfg } from '../../lib/docs.ts';
import { ageNow } from '../../lib/born.ts';
import { OLDER } from '../../../shared/model/trainer.ts';
import { OptionList, RadioGrid } from '../../components/ui.tsx';
import { TickListField } from '../../components/pickers.tsx';
import { CalcResult } from '../../components/CalcParts.tsx';
import { Minus, Plus } from '../../components/icons.tsx';
import { AimPage, LEVELS } from './ExerciseParts.tsx';
import { BodyUnits, FoodLog } from './DietStep.tsx';
import { BodyChoice, dietLabel, DIET_ORDER, Grp, Seg } from './parts.tsx';

type SetEx = (d: F.ExDraft) => void;
type SetDiet = (d: F.DietDraft) => void;
const noMove = (): void => {};

/** A number with minus and plus (44px each), for a suggested amount the person can change. */
export function Stepper(p: {
  label: string;
  value: number;
  step: number;
  min: number;
  max: number;
  show?: (n: number) => string;
  onChange: (n: number) => void;
}): ReactNode {
  const show = p.show ?? ((n: number) => n.toLocaleString('en-GB')),
    // An id without spaces: aria-labelledby reads a space as a list of ids.
    lab = useId();
  return (
    <div className="f stepper">
      <span className="flab" id={lab}>
        {p.label}
      </span>
      <div className="stepbtns" role="group" aria-labelledby={lab}>
        <button
          type="button"
          className="iconbtn"
          aria-label={`Fewer, ${p.label.toLowerCase()}`}
          disabled={p.value - p.step < p.min}
          onClick={() => p.onChange(Math.max(p.min, p.value - p.step))}
        >
          <Minus />
        </button>
        <output className="num" aria-live="polite">
          {show(p.value)}
        </output>
        <button
          type="button"
          className="iconbtn"
          aria-label={`More, ${p.label.toLowerCase()}`}
          disabled={p.value + p.step > p.max}
          onClick={() => p.onChange(Math.min(p.max, p.value + p.step))}
        >
          <Plus />
        </button>
      </div>
    </div>
  );
}

/** "Your training": where, lifting so far and the main aim (Help with a sport keeps Which sport?), each with a line
 *  under it. A new place or experience chooses the split again, as on the full pages. */
export function QuickTraining({ d, set }: { d: F.ExDraft; set: SetEx }): ReactNode {
  const id = useId(),
    age = ageNow(),
    older = age != null && age >= OLDER;
  return (
    <>
      <div className="f" data-q="place">
        <span className="flab" id={`${id}w`}>
          Where
        </span>
        <RadioGrid
          label="Where"
          className="seg tap"
          items={[
            { v: 'gym' as const, l: 'Gym' },
            { v: 'home' as const, l: 'Home' },
          ]}
          value={d.place}
          onPick={(v) => set(v === d.place ? d : { ...d, place: v, split: null, splitPick: null })}
        />
      </div>
      <div className="f" data-q="level">
        <span className="flab" id={`${id}l`}>
          Lifting so far
        </span>
        <OptionList
          labelledBy={`${id}l`}
          items={LEVELS}
          value={d.level}
          onPick={(v) => set(v === d.level ? d : { ...d, level: v, split: null, splitPick: null })}
        />
        {older ? <small className="fhint">Gentler start at 65 and over</small> : null}
      </div>
      <div className="f">
        <span className="flab" id={`${id}a`}>
          Main aim
        </span>
        <AimPage d={d} set={set} advance={noMove} labelledBy={`${id}a`} />
      </div>
    </>
  );
}

/** Run liked (23 Dec): the running question under the chips, one tap, with its one follow-up for 30 minutes or more
 *  (the same answers and rules as the cardio sheet and the full pages), so a new runner starts on run/walk. Each answer
 *  has a line saying where it starts you (batch D). */
export function QuickRun({ d, set }: { d: F.ExDraft; set: SetEx }): ReactNode {
  const id = useId();
  return (
    <>
      <div className="f" data-q="cardio-run">
        <span className="flab" id={`${id}r`}>
          {RUN_QUESTION}
        </span>
        {/* Each answer says where it starts you (batch D, Tom's review item 9). */}
        <OptionList
          labelledBy={`${id}r`}
          items={RUN_ANSWERS.map((x) => ({ ...x, meta: F.runMeta(x.v) }))}
          value={d.cardioRun ?? null}
          onPick={(v) => set({ ...d, cardioRun: v, ...(v === '30' ? {} : { cardioRunFor: null }) })}
        />
      </div>
      {d.cardioRun === '30' ? (
        <div className="f" data-q="cardio-run-for">
          <span className="flab" id={`${id}f`}>
            {RUN_FOR_QUESTION}
          </span>
          <OptionList
            labelledBy={`${id}f`}
            items={RUN_FOR}
            value={d.cardioRunFor ?? null}
            onPick={(v) => set({ ...d, cardioRunFor: v })}
          />
        </div>
      ) : null}
    </>
  );
}

/** "What you eat": the diet, allergies (None beside Choose), and how food is tracked (batch E). */
export function QuickFood({ d, set }: { d: F.DietDraft; set: SetDiet }): ReactNode {
  return (
    <>
      <QuickFoodWhat d={d} set={set} />
      <FoodLog value={d.food} onPick={(v) => set({ ...d, food: v })} />
      {/* Tick meals asks no goal, so Nutrition ends here: body measurements are asked here then (batch F). */}
      {d.food === 'meals' ? (
        <BodyChoice on={d.body === true} onFlip={() => set({ ...d, body: d.body !== true })} />
      ) : null}
    </>
  );
}
function QuickFoodWhat({ d, set }: { d: F.DietDraft; set: SetDiet }): ReactNode {
  return (
    <Grp>
      <div data-q="diet">
        <Seg
          label="Diet"
          wrap
          items={DIET_ORDER.map((v) => ({ v, l: dietLabel(v) }))}
          value={d.diet}
          onPick={(v) => set({ ...d, diet: v })}
        />
      </div>
      <div data-q="allergens">
        <TickListField
          label="Allergies"
          items={ALLERGENS.map((a) => ({ v: a, l: ALLERGEN_NAME[a] }))}
          none="None"
          noneChip
          value={d.allergens}
          onChange={(v: Allergen[]) => set({ ...d, allergens: v })}
        />
      </div>
    </Grp>
  );
}

/** Your targets under 18 or over 100 (the review, 23 Dec): the calculator isn't for those ages, so what the full pages
 *  offer then: your own calories and protein (the calorie floors as everywhere), or No goal (not with Just show my
 *  targets, which needs a goal to show). */
function OwnTargets({ d, set }: { d: F.DietDraft; set: SetDiet }): ReactNode {
  const none = F.noGoalOffered(d);
  return (
    <>
      <p className="m0 muted qlead">
        {none
          ? 'The calculator is for ages 18 to 100. Enter your own numbers, or choose No goal.'
          : 'The calculator is for ages 18 to 100. Enter your own numbers.'}
      </p>
      <Grp>
        <div data-q="targets">
          <Seg
            label="A daily goal for calories and protein"
            wrap
            items={[
              { v: 'own' as const, l: 'I know my numbers' },
              ...(none ? [{ v: 'none' as const, l: 'No goal' }] : []),
            ]}
            value={d.targets === 'own' || (d.targets === 'none' && none) ? d.targets : null}
            onPick={(v) => set({ ...d, targets: v })}
          />
        </div>
        {d.targets === 'own' ? (
          <>
            <div data-q="kcal">
              <Num
                label="Calories"
                value={d.kcal ?? 0}
                blank
                onChange={(v) => set({ ...d, kcal: Math.round(v) })}
                max={20000}
                invalid={kcalCheck(d.kcal ?? 0, cfg().settings.sex, kcalRuleNow()) === 'stop' && (d.kcal ?? 0) >= 100}
                describedBy="qt-kcal-floor"
              />
            </div>
            <div data-q="protein">
              <Num
                label="Protein (g)"
                value={d.protein ?? 0}
                blank
                onChange={(v) => set({ ...d, protein: Math.round(v) })}
                max={1000}
              />
            </div>
          </>
        ) : null}
      </Grp>
      {d.targets === 'own' && d.kcal ? (
        <KcalAsk kcal={d.kcal} ok={d.kcalOk} onOk={(n) => set({ ...d, kcalOk: n })} id="qt-kcal-floor" />
      ) : null}
    </>
  );
}

/** "Your targets": height and weight, day to day (and exercise sessions only when Exercise isn't planned), the aim,
 *  and the targets as they are worked out. */
export function QuickTargets({ d, set }: { d: F.DietDraft; set: SetDiet }): ReactNode {
  const fromPlan = F.planSessions(),
    held = noLossNow(),
    recomp = recompNow(),
    q = F.quickDiet(d),
    r = F.calcResult(q);
  // Nutrition's last page: body measurements are asked at its end (batch F, 28 Dec), never ticked to start.
  const bodyAsk = <BodyChoice on={d.body === true} onFlip={() => set({ ...d, body: d.body !== true })} />;
  if (F.calcOutOfAge(d))
    return (
      <>
        <OwnTargets d={d} set={set} />
        {bodyAsk}
      </>
    );
  return (
    <>
      <Grp>
        <div data-q="body">
          <BodyUnits d={d} set={set} />
        </div>
      </Grp>
      <Grp>
        <div data-q="day">
          <Seg
            label="Day to day"
            wrap
            items={(Object.keys(DAY) as DayKind[]).map((v) => ({ v, l: DAY[v].l }))}
            value={d.day}
            onPick={(v) => set({ ...d, day: v })}
          />
        </div>
        {fromPlan ? null : (
          <div data-q="sessions">
            <Seg
              label="Exercise sessions a week"
              wrap
              items={SESSIONS.map((x) => ({ v: x.v as Sessions, l: x.l }))}
              value={d.sessions}
              onPick={(v) => set({ ...d, sessions: v })}
            />
          </div>
        )}
        <div data-q="aim">
          <Seg
            label="Your weight"
            wrap
            items={aimsFor(held, d, recomp).map((v) => ({ v, l: AIM[v].l }))}
            value={aimOffered(d.aim, held, d, recomp) ? d.aim : null}
            onPick={(v) => set({ ...d, aim: v, pace: null })}
          />
        </div>
        {noLossFor(held, d) ? (
          <small className="fhint">{noLossText(holdFloor(cfg().settings.sex), recomp)}</small>
        ) : d.aim === 'recomp' && recomp ? (
          <small className="fhint">{RECOMP_LINE}</small>
        ) : null}
      </Grp>
      {r && q.aim ? (
        <CalcResult
          r={r}
          b={{ aim: q.aim, lifts: F.liftsNow(), age: q.age ?? 0, weight: q.weight ?? 0, moderate: moderateOn() }}
          kcal
        />
      ) : null}
      {bodyAsk}
    </>
  );
}
