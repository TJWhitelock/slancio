// The set-up flow's Nutrition step (split from Flow.tsx, 20 Dec): food, how it is logged, targets and weigh-ins.
import { dietLabel, DIET_ORDER, Grp, Seg } from './parts.tsx';
import { unitsNow } from '../../lib/units.ts';
import { useEffect, type ReactNode } from 'react';
import { ALLERGEN_NAME, ALLERGENS, type Allergen } from '../../../shared/model/meals.ts';
import { today } from '../../../shared/model/dates.ts';
import { cfg } from '../../lib/docs.ts';
import * as F from '../../lib/flow.ts';
import { WeighInChoice } from '../../components/WeighIn.tsx';
import { AIM, DAY, type DayKind, SESSIONS, type Sessions } from '../../lib/setup.ts';
import { CalcResult, KeepSwitch, paceItems } from '../../components/CalcParts.tsx';
import { BornField, TickListField } from '../../components/pickers.tsx';
import { ageFrom } from '../../lib/born.ts';
import { Num } from '../onboarding/fields.tsx';
import { KcalAsk } from '../../components/KcalAsk.tsx';
import { kcalCheck } from '../../lib/kcalfloor.ts';
import { aimsFor, gatesNow, holdFloor, kcalRuleNow, noLossFor } from '../../lib/health.ts';
import * as HW from '../../lib/healthwords.ts';

/** Height and weight in the units the person uses (owner, 16 Dec): cm or feet and inches, kg or stone and pounds.
 *  Kept in cm and kg. */
function BodyUnits({ d, set }: { d: F.DietDraft; set: (d: F.DietDraft) => void }): ReactNode {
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

/** How food is logged (owner, 18 Dec): "Tick it's done" or "Track macros", a plain two-way choice with one line on the
 *  one picked (16:14: the cards didn't look like a choice). */
const FOOD_LOG: { v: 'meals' | 'mfp'; t: string; d: string }[] = [
  { v: 'meals', t: 'Tick it’s done', d: 'Tick each meal when you’ve had it.' },
  { v: 'mfp', t: 'Track macros', d: 'Calories and protein, by the day or meal by meal.' },
];
function FoodLog({
  value,
  onPick,
  kcal = true,
}: {
  value: 'meals' | 'mfp' | null;
  onPick: (v: 'meals' | 'mfp') => void;
  /** Calories off (health answers, 20 Dec): Track macros is protein, by the day or meal by meal. */
  kcal?: boolean;
}): ReactNode {
  const said0 = FOOD_LOG.find((x) => x.v === value),
    said = said0 && !kcal && said0.v === 'mfp' ? { ...said0, d: 'Protein, by the day or meal by meal.' } : said0;
  return (
    <Grp title="How you’ll log food">
      <Seg
        label="How you’ll log food"
        items={FOOD_LOG.map((x) => ({ v: x.v, l: x.t }))}
        value={value}
        onPick={(v: 'meals' | 'mfp') => onPick(v)}
      />
      {said ? <small className="fhint">{said.d}</small> : null}
    </Grp>
  );
}

export function DietStep({ d, set }: { d: F.DietDraft; set: (d: F.DietDraft) => void }): ReactNode {
  const fromPlan = F.planSessions(),
    g = gatesNow(),
    // Health answers (20 Dec, Mockup 4): calories and weigh-ins left out while they are off.
    hid = F.dietHidden(),
    al = d.allergens,
    r = d.targets === 'calc' ? F.calcResult(d) : null;
  // The Exercise step's sessions are the calculator's (a Back to Exercise and a change there follows through).
  useEffect(() => {
    if (fromPlan && d.sessions !== fromPlan.s) set({ ...d, sessions: fromPlan.s });
  }, [fromPlan, d, set]);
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
        {/* Allergies (owner, 18 Dec): one row, picked from a list that scrolls. */}
        <TickListField
          label="Allergies"
          items={ALLERGENS.map((a) => ({ v: a, l: ALLERGEN_NAME[a] }))}
          none="None"
          value={al}
          onChange={(v: Allergen[]) => set({ ...d, allergens: v })}
        />
      </Grp>
      <FoodLog value={d.food} onPick={(v) => set({ ...d, food: v })} kcal={!hid.kcal} />
      {/* Calories and protein only with Track macros (owner, 18 Dec): "Tick it's done" weighs nothing. */}
      {d.food !== 'mfp' ? null : (
        <Grp title={hid.kcal ? 'Protein' : 'Calories and protein'}>
          <Seg
            label={hid.kcal ? 'A daily goal for protein' : 'A daily goal for calories and protein'}
            wrap
            items={[
              { v: 'calc', l: hid.kcal ? 'Work it out for me' : 'Work them out for me' },
              { v: 'own', l: hid.kcal ? 'I know my number' : 'I know my numbers' },
              { v: 'none', l: 'No goal' },
            ]}
            value={d.targets}
            onPick={(v: 'calc' | 'own' | 'none') => set({ ...d, targets: v })}
          />
          {d.targets === 'own' && hid.kcal ? (
            <Num
              label="Protein (g)"
              value={d.protein ?? 0}
              blank
              onChange={(v) => set({ ...d, protein: Math.round(v) })}
              max={1000}
            />
          ) : d.targets === 'own' ? (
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
      {d.food === 'mfp' && d.targets === 'own' && d.kcal && !hid.kcal ? (
        <KcalAsk kcal={d.kcal} ok={d.kcalOk} onOk={(n) => set({ ...d, kcalOk: n })} id="fl-kcal-floor" />
      ) : null}
      {d.food === 'mfp' && d.targets === 'calc' ? (
        <>
          <Grp title="You">
            {/* Born comes from About you (17 Dec); asked here only for a plan made before it was asked. */}
            {cfg().settings.born ? null : (
              <BornField
                label="Born"
                value={d.born ?? ''}
                onChange={(v) => set({ ...d, born: v, age: ageFrom(v, today()) })}
              />
            )}
            <BodyUnits d={d} set={set} />
            {/* Activity in two parts (17 Dec): the research's activity levels, not the old multipliers. */}
            <Seg
              label="Your day, mostly"
              wrap
              items={(Object.keys(DAY) as DayKind[]).map((v) => ({ v, l: DAY[v].l }))}
              value={d.day}
              onPick={(v) => set({ ...d, day: v })}
            />
            {/* From the Exercise step (owner, 18 Dec): never asked again what Exercise answered. */}
            {fromPlan ? (
              <div className="list group">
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
          <Grp title="Aim">
            <Seg
              label="Your aim"
              wrap
              items={aimsFor(g, d).map((v) => ({ v, l: AIM[v].l }))}
              value={d.aim === 'lose' && noLossFor(g, d) ? null : d.aim}
              onPick={(v) => set({ ...d, aim: v, pace: null })}
            />
            {/* Health answers (20 Dec): no "Lose fat" while the targets are held, said in one line. */}
            {noLossFor(g, d) ? (
              <small className="fhint">{HW.noLoss(holdFloor({ ...g, noLoss: true }, cfg().settings.sex))}</small>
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
          {r && d.aim ? (
            <CalcResult
              r={r}
              b={{ aim: d.aim, lifts: F.liftsNow(), age: d.age ?? 0, weight: d.weight ?? 0 }}
              kcal={!hid.kcal}
            />
          ) : null}
          <div className="list group">
            <KeepSwitch on={d.keep !== false} flip={() => set({ ...d, keep: d.keep === false })} />
          </div>
        </>
      ) : null}
      {/* Weigh-ins (16 Dec): how often, nothing picked; once a week asks for the day, Saturday first. */}
      {hid.weigh ? null : (
        <Grp title="Weigh-ins">
          <WeighInChoice
            title="How often do you want to weigh in?"
            freq={d.weigh ?? null}
            days={d.weighDays ?? []}
            onPick={(days, f) => set({ ...d, weigh: f, weighDays: days })}
          />
        </Grp>
      )}
      {hid.now ? <small className="fhint">{HW.DIET_HIDDEN}</small> : null}
    </>
  );
}
