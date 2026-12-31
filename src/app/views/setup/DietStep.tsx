// The set-up flow's Nutrition step (split from Flow.tsx, 20 Dec): food, how it is logged and targets, then the
// calculator as pages ending on your targets and weigh-ins.
import { BodyChoice, dietLabel, DIET_ORDER, Grp, Seg } from './parts.tsx';
import { unitsNow } from '../../lib/units.ts';
import { useEffect, useId, type ReactNode } from 'react';
import { ALLERGEN_NAME, ALLERGENS, type Allergen } from '../../../shared/model/prefs.ts';
import { today } from '../../../shared/model/dates.ts';
import { cfg } from '../../lib/docs.ts';
import * as F from '../../lib/flow.ts';
import { moderateOn } from '../../lib/foodprefs.ts';
import { WeighInChoice } from '../../components/WeighIn.tsx';
import { AIM, DAY, type DayKind, RECOMP_LINE, SESSIONS, type Sessions } from '../../lib/setup.ts';
import { CalcResult, paceItems } from '../../components/CalcParts.tsx';
import { BornField, TickListField } from '../../components/pickers.tsx';
import { ageFrom } from '../../lib/born.ts';
import { Num } from '../onboarding/fields.tsx';
import { OptionList, RadioGrid } from '../../components/ui.tsx';
import { FOOD_PICKS, type FoodPick } from '../../lib/foodlog.ts';
import { KcalAsk } from '../../components/KcalAsk.tsx';
import { kcalCheck } from '../../lib/kcalfloor.ts';
import {
  aimOffered,
  aimsFor,
  holdFloor,
  kcalRuleNow,
  noLossFor,
  noLossNow,
  noLossText,
  recompNow,
  aimMatchLine,
} from '../../lib/noloss.ts';

/** Height and weight in the units the person uses (owner, 16 Dec): cm or feet and inches, kg or stone and pounds.
 *  Kept in cm and kg. */
export function BodyUnits({ d, set }: { d: F.DietDraft; set: (d: F.DietDraft) => void }): ReactNode {
  // Starting from Settings → Units (16 Dec); what is picked here fills that in.
  const hu = d.hUnit ?? unitsNow().h,
    wu = d.wUnit ?? (unitsNow().w === 'kg' ? 'kg' : 'st');
  return (
    <>
      <Seg
        label="Height in"
        items={[
          { v: 'cm', l: 'cm' },
          { v: 'ft', l: 'ft and in' },
        ]}
        value={hu}
        onPick={(v: 'cm' | 'ft') => set({ ...d, hUnit: v, height: null, ft: null, inch: null })}
      />
      {hu === 'cm' ? (
        <Num label="Height (cm)" value={d.height ?? 0} blank onChange={(v) => set({ ...d, height: v })} max={250} />
      ) : (
        <>
          <Num
            label="Feet"
            value={d.ft ?? 0}
            blank
            onChange={(v) => set({ ...d, ft: v, height: F.fromFeet(v, d.inch) })}
            max={8}
          />
          <Num
            label="Inches"
            value={d.inch ?? 0}
            blank
            onChange={(v) => set({ ...d, inch: v, height: F.fromFeet(d.ft, v) })}
            step="0.1"
            max={11.9}
          />
        </>
      )}
      <Seg
        label="Weight in"
        items={[
          { v: 'kg', l: 'kg' },
          { v: 'st', l: 'st and lb' },
        ]}
        value={wu}
        onPick={(v: 'kg' | 'st') => set({ ...d, wUnit: v, weight: null, st: null, lb: null })}
      />
      {wu === 'kg' ? (
        <Num label="Weight (kg)" value={d.weight ?? 0} blank onChange={(v) => set({ ...d, weight: v })} max={400} />
      ) : (
        <>
          <Num
            label="Stone"
            value={d.st ?? 0}
            blank
            onChange={(v) => set({ ...d, st: v, weight: F.fromStone(v, d.lb) })}
            max={60}
          />
          <Num
            label="Pounds"
            value={d.lb ?? 0}
            blank
            onChange={(v) => set({ ...d, lb: v, weight: F.fromStone(d.st, v) })}
            step="0.1"
            max={13.9}
          />
        </>
      )}
    </>
  );
}

/** How food is tracked (batch E, review #25; the Recommended mockup): one of four rows, each with its line, nothing
 *  picked. Until one is, a line says which ask the daily goal next. The slim first run's "What you eat" asks it too. */
export function FoodLog({ value, onPick }: { value: FoodPick | null; onPick: (v: FoodPick) => void }): ReactNode {
  const id = useId();
  return (
    <div className="fsec" data-q="food">
      <h2 className="over" id={id}>
        How you’ll log food
      </h2>
      <OptionList
        labelledBy={id}
        items={FOOD_PICKS.map((x) => ({ v: x.v, l: x.t, meta: `${x.d}.` }))}
        value={value}
        onPick={onPick}
      />
      {value ? null : (
        <small className="fhint">
          With targets, totals or meal by meal, the daily goal for calories and protein is asked next.
        </small>
      )}
    </div>
  );
}

/** Nutrition (onboarding redesign, 20 Dec; mockups 15 and 16): the main page, then the calculator as pages. */
export function DietStep({ page, d, set }: { page: string; d: F.DietDraft; set: (d: F.DietDraft) => void }): ReactNode {
  const fromPlan = F.planSessions();
  // The Exercise step's sessions are the calculator's (a Back to Exercise and a change there follows through).
  useEffect(() => {
    if (fromPlan && d.sessions !== fromPlan.s) set({ ...d, sessions: fromPlan.s });
  }, [fromPlan, d, set]);
  if (page === 'calc-body') return <CalcBody d={d} set={set} />;
  if (page === 'calc-day') return <CalcDay d={d} set={set} />;
  if (page === 'calc-aim') return <CalcAim d={d} set={set} />;
  if (page === 'calc-result') return <CalcTargets d={d} set={set} />;
  return <DietMain d={d} set={set} />;
}

/** What you eat, allergies (None beside Choose), how you'll log food and, unless meals are ticked, the daily goal. */
function DietMain({ d, set }: { d: F.DietDraft; set: (d: F.DietDraft) => void }): ReactNode {
  return (
    <>
      <Grp title="Food">
        <Seg
          label="What do you eat?"
          wrap
          items={DIET_ORDER.map((v) => ({ v, l: dietLabel(v) }))}
          value={d.diet}
          onPick={(v) => set({ ...d, diet: v })}
        />
        {/* Allergies (owner, 18 Dec): picked from a list that scrolls; None is a chip of its own (Fable's M2). */}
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
      <FoodLog value={d.food} onPick={(v) => set({ ...d, food: v })} />
      {/* Calories and protein only with the targets shown (owner, 18 Dec; batch E): "Tick meals" weighs nothing, and
          Just show my targets needs a goal to show. */}
      {!F.targetsAsked(d) ? null : (
        <Grp title="Calories and protein">
          <Seg
            label="A daily goal for calories and protein"
            wrap
            items={[
              { v: 'calc' as const, l: 'Work them out for me' },
              { v: 'own' as const, l: 'I know my numbers' },
              ...(F.noGoalOffered(d) ? [{ v: 'none' as const, l: 'No goal' }] : []),
            ]}
            value={d.targets === 'none' && !F.noGoalOffered(d) ? null : d.targets}
            onPick={(v: 'calc' | 'own' | 'none') => set({ ...d, targets: v })}
          />
          {d.targets === 'own' ? (
            <>
              <Num
                label="Calories"
                value={d.kcal ?? 0}
                blank
                onChange={(v) => set({ ...d, kcal: Math.round(v) })}
                max={20000}
                invalid={kcalCheck(d.kcal ?? 0, cfg().settings.sex, kcalRuleNow()) === 'stop' && (d.kcal ?? 0) >= 100}
                describedBy="fl-kcal-floor"
              />
              <Num
                label="Protein (g)"
                value={d.protein ?? 0}
                blank
                onChange={(v) => set({ ...d, protein: Math.round(v) })}
                max={1000}
              />
            </>
          ) : null}
        </Grp>
      )}
      {F.targetsAsked(d) && d.targets === 'own' && d.kcal ? (
        <KcalAsk kcal={d.kcal} ok={d.kcalOk} onOk={(n) => set({ ...d, kcalOk: n })} id="fl-kcal-floor" />
      ) : null}
      {/* Without the calculator this is Nutrition's last page: body measurements are asked here (batch F). */}
      {F.calcAsked(d) ? null : <BodyChoice on={d.body === true} onFlip={() => set({ ...d, body: d.body !== true })} />}
    </>
  );
}

/** The calculator, 1 of 3 (mockup 16): your height and weight (and born, for a plan made before About you asked). */
function CalcBody({ d, set }: { d: F.DietDraft; set: (d: F.DietDraft) => void }): ReactNode {
  return (
    <>
      <p className="m0 muted qlead">Used only to work out your targets.</p>
      <Grp>
        {/* Born comes from About you (17 Dec); asked here only for a plan made before it was asked. */}
        {cfg().settings.born ? null : (
          <BornField
            label="Born"
            value={d.born ?? ''}
            onChange={(v) => set({ ...d, born: v, age: ageFrom(v, today()) })}
          />
        )}
        <div data-q="body">
          <BodyUnits d={d} set={set} />
        </div>
      </Grp>
    </>
  );
}

/** 2 of 3: your day (the research's activity levels, 17 Dec), and exercise from the Exercise step when it was planned
 *  there (owner, 18 Dec: never asked again). */
function CalcDay({ d, set }: { d: F.DietDraft; set: (d: F.DietDraft) => void }): ReactNode {
  const fromPlan = F.planSessions();
  return (
    <Grp>
      <Seg
        label="Your day, mostly"
        wrap
        items={(Object.keys(DAY) as DayKind[]).map((v) => ({ v, l: DAY[v].l }))}
        value={d.day}
        onPick={(v) => set({ ...d, day: v })}
      />
      {fromPlan ? (
        // A plain box, so the field's rule above it is straight (readiness P5: a list's rounded top showed as a stray rule).
        <div>
          <div className="row">
            <span className="lbl">
              <span className="what">Exercise</span>
              <small>
                {fromPlan.n} {fromPlan.n === 1 ? 'session' : 'sessions'} a week, from your plan
              </small>
            </span>
          </div>
        </div>
      ) : (
        <Seg
          label="Exercise sessions a week"
          wrap
          items={SESSIONS.map((x) => ({ v: x.v as Sessions, l: x.l }))}
          value={d.sessions}
          onPick={(v) => set({ ...d, sessions: v })}
        />
      )}
    </Grp>
  );
}

/** 3 of 3: your weight (Lose, Keep steady, Gain, and Lose fat, build muscle while lifting without Moderate protein), and
 *  how fast once it has
 *  paces (Lose fat, build muscle has a line instead); then See my targets. */
function CalcAim({ d, set }: { d: F.DietDraft; set: (d: F.DietDraft) => void }): ReactNode {
  const held = noLossNow(),
    recomp = recompNow(),
    match = aimMatchLine(recomp);
  return (
    <Grp>
      <Seg
        label="Your weight"
        wrap
        items={aimsFor(held, d, recomp).map((v) => ({ v, l: AIM[v].l }))}
        value={aimOffered(d.aim, held, d, recomp) ? d.aim : null}
        onPick={(v) => set({ ...d, aim: v, pace: null })}
      />
      {/* The training aim is Lose fat, build muscle (Tom, 31 Dec): said, never picked. */}
      {match && !noLossFor(held, d) ? <small className="fhint">{match}</small> : null}
      {/* No "Lose" under 18 or under BMI 18.5, said in one line. */}
      {noLossFor(held, d) ? (
        <small className="fhint">{noLossText(holdFloor(cfg().settings.sex), recomp)}</small>
      ) : d.aim === 'recomp' && recomp ? (
        <small className="fhint">{RECOMP_LINE}</small>
      ) : null}
      {paceItems(d.aim).length ? (
        <Seg
          label="How fast?"
          wrap
          items={paceItems(d.aim)}
          value={d.pace ?? null}
          onPick={(v) => set({ ...d, pace: v })}
        />
      ) : null}
    </Grp>
  );
}

const KEEP_Q = 'Keep your height and weight so Slancio can update your targets as your weight changes?';
/** Your targets (mockup 16): the result, "Keep your height and weight?" Yes or No with nothing set (owner, 20 Dec), and
 *  how often you weigh in (asked here only). */
function CalcTargets({ d, set }: { d: F.DietDraft; set: (d: F.DietDraft) => void }): ReactNode {
  const r = F.calcResult(d);
  return (
    <>
      {r && d.aim ? (
        <CalcResult
          r={r}
          b={{ aim: d.aim, lifts: F.liftsNow(), age: d.age ?? 0, weight: d.weight ?? 0, moderate: moderateOn() }}
          kcal
        />
      ) : null}
      <Grp>
        <div className="f" data-q="keep">
          <span className="flab" aria-hidden="true">
            {KEEP_Q}
          </span>
          <RadioGrid
            label={KEEP_Q}
            items={[
              { v: 'yes', l: 'Yes' },
              { v: 'no', l: 'No' },
            ]}
            value={d.keep === undefined ? null : d.keep ? 'yes' : 'no'}
            onPick={(v) => set({ ...d, keep: v === 'yes' })}
            wrap
            className="chips tap"
          />
        </div>
      </Grp>
      {/* Weigh-ins (16 Dec): how often, nothing picked; once a week asks for the day, Saturday first. */}
      <Grp title="Weigh-ins">
        <WeighInChoice
          title="How often do you want to weigh in?"
          chips
          freq={d.weigh ?? null}
          days={d.weighDays ?? []}
          onPick={(days, f) => set({ ...d, weigh: f, weighDays: days })}
        />
      </Grp>
      <BodyChoice on={d.body === true} onFlip={() => set({ ...d, body: d.body !== true })} />
    </>
  );
}
