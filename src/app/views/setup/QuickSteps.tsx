// The slim first run's pages (owner, 23 Dec; mockups r3 to r6): Exercise's "Your training" (its other pages are in
// YourWeek.tsx, 27 Dec), Nutrition as "What you eat" and "Your targets". What they don't ask comes from lib/flow.ts
// (fillExercise, quickDiet); Nutrition's full pages stay as Fine-tune.
import { type ReactNode, useId, useState } from 'react';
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
  aimMatchLine,
} from '../../lib/noloss.ts';
import { kcalCheck } from '../../lib/kcalfloor.ts';
import { KcalAsk } from '../../components/KcalAsk.tsx';
import { Num } from '../onboarding/fields.tsx';
import { cfg } from '../../lib/docs.ts';
import { ageNow } from '../../lib/born.ts';
import { OLDER } from '../../../shared/model/trainer.ts';
import { OptionList, RadioGrid } from '../../components/ui.tsx';
import { TickListField } from '../../components/pickers.tsx';
import { KitList } from '../../components/KitList.tsx';
import { dbFrom } from '../../lib/kit.ts';
import { CalcResult, paceItems } from '../../components/CalcParts.tsx';
import { WeighInChoice } from '../../components/WeighIn.tsx';
import { AimPage, LEVELS } from './ExerciseParts.tsx';
import { BodyUnits, FoodLog } from './DietStep.tsx';
import { BodyChoice, dietLabel, DIET_ORDER, Grp, Seg } from './parts.tsx';

type SetEx = (d: F.ExDraft) => void;
type SetDiet = (d: F.DietDraft) => void;
const noMove = (): void => {};

/** "Your training": where (with Home, what you have there, H5), lifting so far and the main aim (Help with a sport
 *  keeps Which sport?), each with a line under it. A new place, kit or experience chooses the split again. */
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
      {d.place === 'home' ? <HomeKitQ d={d} set={set} /> : null}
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

/** "What you have at home" (H5, fine-comb 30 Dec): the same rows as Settings, nothing picked until tapped, and the
 *  heaviest dumbbell (optional) with Dumbbells ticked, kept as typed while it is typed. */
function HomeKitQ({ d, set }: { d: F.ExDraft; set: SetEx }): ReactNode {
  const id = useId(),
    [db, setDb] = useState(d.dbMax ? String(d.dbMax) : '');
  return (
    <div className="f">
      <span className="flab" id={id}>
        What you have at home
      </span>
      <KitList
        kit={d.kit ?? null}
        labelledBy={id}
        onChange={(k) => set(F.setKit(d, k, dbFrom(db)))}
        db={{
          value: db,
          onChange: (v) => {
            setDb(v);
            set({ ...d, dbMax: dbFrom(v) });
          },
        }}
      />
    </div>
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
      {/* Meals a day (set-up audit M15): asked, nothing picked; the meal rows and their aims follow it. */}
      <Grp>
        <div data-q="eats">
          <Seg
            label="Meals a day"
            items={([3, 4, 5, 6] as const).map((v) => ({ v, l: String(v) }))}
            value={d.eats ?? null}
            onPick={(v) => set({ ...d, eats: v })}
          />
        </div>
      </Grp>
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
  if (d.food === 'meals') return <MealsAim d={d} set={set} />;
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
        {/* The training aim is Lose fat, build muscle (Tom, 31 Dec): said, never picked. */}
        {aimMatchLine(recomp) && !noLossFor(held, d) ? <small className="fhint">{aimMatchLine(recomp)}</small> : null}
        {noLossFor(held, d) ? (
          <small className="fhint">{noLossText(holdFloor(cfg().settings.sex), recomp)}</small>
        ) : d.aim === 'recomp' && recomp ? (
          <small className="fhint">{RECOMP_LINE}</small>
        ) : null}
        {/* How fast, with Lose or Gain (set-up audit C8): nothing picked, as Settings asks it. */}
        {paceItems(d.aim).length ? (
          <div data-q="pace">
            <Seg
              label="How fast?"
              wrap
              items={paceItems(d.aim)}
              value={d.pace ?? null}
              onPick={(v) => set({ ...d, pace: v })}
            />
          </div>
        ) : null}
      </Grp>
      {r && q.aim ? (
        <CalcResult
          r={r}
          b={{ aim: q.aim, lifts: F.liftsNow(), age: q.age ?? 0, weight: q.weight ?? 0, moderate: moderateOn() }}
          kcal
        />
      ) : null}
      <WeighAsk d={d} set={set} />
      <KeepAsk d={d} set={set} />
      {bodyAsk}
    </>
  );
}

/** "How often will you weigh in?" with a weight aim (set-up audit C7): nothing picked; once a week asks the day. */
function WeighAsk({ d, set }: { d: F.DietDraft; set: SetDiet }): ReactNode {
  if (!F.weightAim(d.aim)) return null;
  return (
    <Grp>
      <div data-q="weigh">
        <WeighInChoice
          title="How often will you weigh in?"
          chips
          freq={d.weigh ?? null}
          days={d.weighDays ?? []}
          onPick={(days, f) => set({ ...d, weigh: f, weighDays: days })}
        />
      </div>
    </Grp>
  );
}
/** Keep height and weight so the targets follow weight changes (set-up audit C7): it is consent, so off unless ticked. */
function KeepAsk({ d, set }: { d: F.DietDraft; set: SetDiet }): ReactNode {
  const id = useId();
  return (
    <div className="fsec" data-q="keep">
      <div className="areapick bodyask">
        <button
          type="button"
          role="checkbox"
          aria-checked={d.keep === true}
          aria-labelledby={`${id}t`}
          aria-describedby={`${id}d`}
          className={`s-plan${d.keep === true ? ' on' : ''}`}
          onClick={() => set({ ...d, keep: d.keep !== true })}
        >
          <span className="lbl">
            <b id={`${id}t`}>Keep my height and weight</b>
            <small id={`${id}d`}>So your targets can change as your weight does.</small>
          </span>
          <span className="box" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
/** Your weight with "Tick meals" (set-up audit C9): the aim alone; Lose fat, build muscle asks height and weight for
 *  its protein target; a weight aim asks weigh-ins; body measurements at the end. No calorie goal. */
function MealsAim({ d, set }: { d: F.DietDraft; set: SetDiet }): ReactNode {
  const held = noLossNow(),
    recomp = recompNow();
  return (
    <>
      <Grp>
        <div data-q="aim">
          <Seg
            label="Your weight"
            wrap
            items={aimsFor(held, d, recomp).map((v) => ({ v, l: AIM[v].l }))}
            value={aimOffered(d.aim, held, d, recomp) ? d.aim : null}
            onPick={(v) => set({ ...d, aim: v, pace: null })}
          />
        </div>
        {d.aim === 'recomp' && recomp ? <small className="fhint">{RECOMP_LINE}</small> : null}
      </Grp>
      {d.aim === 'recomp' ? (
        <Grp>
          <div data-q="body">
            <BodyUnits d={d} set={set} />
          </div>
          <small className="fhint">For your protein target.</small>
        </Grp>
      ) : null}
      <WeighAsk d={d} set={set} />
      <BodyChoice on={d.body === true} onFlip={() => set({ ...d, body: d.body !== true })} />
    </>
  );
}
