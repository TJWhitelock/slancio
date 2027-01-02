// Inputs used only by the setup questions.
import { useEffect, useState, type ReactNode } from 'react';
import { today } from '../../../shared/model/dates.ts';
import { cfg } from '../../lib/docs.ts';
import {
  AIM,
  type BodyIn,
  bodyOf,
  DAY,
  type DayKind,
  keptOf,
  type Pace,
  RECOMP_LINE,
  SESSIONS,
  type Sessions,
  suggestTargets,
  type Used,
} from '../../lib/setup.ts';
import { weightNow } from '../../lib/eat.ts';
import { liftsNow, planSessions } from '../../lib/flow.ts';
import { CalcResult, KeepSwitch, paceItems } from '../../components/CalcParts.tsx';
import { BornField, ChoiceField } from '../../components/pickers.tsx';
import { ageFrom } from '../../lib/born.ts';
import { aimsFor, noLossNow, recompFor } from '../../lib/noloss.ts';
import { moderateOn } from '../../lib/foodprefs.ts';
import { setBorn as setBornOnce } from '../../lib/changes/plan.ts';
import { InfoButton } from '../../components/sheets/about.tsx';
import { DayChips } from '../../components/DayChips.tsx';

export const WEEK = [1, 2, 3, 4, 5, 6, 0] as const;

/** Days to pick (review nit, 1 Jan): the round letters Slancio uses everywhere, each read out by its full name, and
 *  a chip after them for all seven ("Every day", or "All days" for a week's or a month's hours shared out). */
export function DayPicker({
  label,
  value,
  onChange,
  all = 'Every day',
}: {
  label: string;
  value: number[];
  onChange: (v: number[]) => void;
  all?: string;
}): ReactNode {
  const every = WEEK.every((d) => value.includes(d));
  return (
    <div className="f">
      <span aria-hidden="true">{label}</span>
      <DayChips
        label={label}
        value={value}
        onTap={(d, on) => onChange(on ? value.filter((x) => x !== d) : [...value, d])}
        extra={{ l: all, on: every, onTap: () => onChange(every ? [] : [...WEEK]) }}
      />
    </div>
  );
}
export function Num({
  label,
  value,
  onChange,
  step,
  max,
  blank,
  invalid,
  describedBy,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  step?: string;
  max: number;
  blank?: boolean;
  /** Whether it is refused as it stands, and the words that say why (calorie floors, 17 Dec). */
  invalid?: boolean;
  describedBy?: string;
}): ReactNode {
  const shown = blank && !value ? '' : String(value);
  const [txt, setTxt] = useState(shown);
  // Follow changes made from outside the box (for example "Use these targets").
  useEffect(() => {
    setTxt((t) => (parseFloat(t) === value || (t === '' && !value) ? t : shown));
  }, [value, shown]);
  return (
    <label className="f">
      {label}
      <input
        type="number"
        inputMode="decimal"
        step={step ?? '1'}
        min="0"
        max={max}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        value={txt}
        onChange={(e) => {
          setTxt(e.target.value);
          const n = parseFloat(e.target.value);
          onChange(Number.isFinite(n) ? Math.min(max, Math.max(0, n)) : 0);
        }}
      />
    </label>
  );
}

/** What the calculator does, for its info button: the method (with the figures, once it has them); Lose fat, build
 *  muscle only while it is offered. */
function howWorkedOut(kcal: boolean, r: ReturnType<typeof suggestTargets>, recomp: boolean): string[] {
  return [
    'Fill in your month and year of birth, height and weight to see a suggestion. Sex is used for the formula and the lowest target.',
    kcal
      ? `Uses the Mifflin–St Jeor formula, a standard estimate of the energy your body uses at rest${r ? ` (${r.bmr} kcal)` : ''}, times an activity level from your day and your exercise${r ? ` (${r.tdee} kcal)` : ''}. Calories are never set below the resting estimate. With Lose, they stay within 600 kcal of your usual need, and no lower than 1,400 for women or 1,900 for men, unless your usual need is lower.${recomp ? ' With Lose fat, build muscle, they are about 5% under your usual need and within 300 kcal of it, with the same lowest figures of 1,400 and 1,900.' : ''}`
      : '',
    'Protein is set by your weight aim and whether you lift: 1.0 to 1.8 g per kg, at least 1.2 from 65. From BMI 30 it is worked from the weight at BMI 25 for your height.',
  ].filter(Boolean);
}

/**
 * Work out food targets from a few details (17 Dec: your day and sessions apart, a pace, the answer explained). Starts
 * from the answers kept last time, with the latest weight, when there are some.
 */
export function Suggest({
  onUse,
  kcal = true,
}: {
  onUse: (v: Used) => void;
  /** Calories shown: off for protein only, when the sum still runs but only its grams are shown. */
  kcal?: boolean;
}): ReactNode {
  // Sex is asked once, in About you (15 Dec): known, it isn't asked again here.
  const s = cfg().settings,
    known = s.sex;
  const [b, setB] = useState<BodyIn>(() => {
    // Height and weight not kept (walkthrough N5): the rest as set-up saved it, the aim and pace the targets were
    // worked out for and the sessions from the plan, never Keep steady and None in their place.
    if (!s.calc) {
      const w = s.worked && !(s.worked.aim === 'lose' && noLossNow()) ? s.worked : null;
      return {
        sex: known ?? '',
        age: 0,
        height: 0,
        weight: 0,
        day: 'sit',
        sessions: planSessions()?.s ?? 0,
        aim: w?.aim ?? 'keep',
        ...(w?.pace && paceItems(w.aim).some((p) => p.v === w.pace) ? { pace: w.pace } : {}),
        lifts: liftsNow(),
      };
    }
    const k0 = { ...bodyOf(s.calc, known ?? '', weightNow()), lifts: liftsNow() },
      // A kept "Lose" is asked again under "no loss target" (under 18 or BMI under 18.5).
      k = k0.aim === 'lose' && noLossNow() ? { ...k0, aim: 'keep' as const, pace: null } : k0;
    // A kept pace no longer offered (e.g. "Faster" once experienced) is asked again (review, 17 Dec).
    return k.pace && !paceItems(k.aim).some((p) => p.v === k.pace) ? { ...k, pace: null } : k;
  });
  const [keep, setKeep] = useState(true),
    // Born from About you (17 Dec); asked here only for a plan made before it was asked, and then kept, once.
    [born, setBorn] = useState(s.born ?? '');
  const body: BodyIn = {
    ...(born ? { ...b, age: ageFrom(born, today()) } : { ...b, age: 0 }),
    hold: noLossNow(),
    moderate: moderateOn(),
  };
  // Lose fat, build muscle: offered while lifting, and not with Moderate protein on.
  const recomp = recompFor(!!b.lifts, !!body.moderate);
  // Nothing worked out until Born is known (17 Dec: never from a kept year alone); adults only, said plainly.
  const young = !!born && body.age < 18,
    r = born && !young ? suggestTargets(body) : null;
  const choice = <T extends string | number>(
    label: string,
    value: T | null,
    items: { v: T; l: string }[],
    on: (v: T) => void,
  ) => (
    <ChoiceField
      label={label}
      value={String(value ?? '')}
      items={items.map((x) => ({ v: String(x.v), l: x.l }))}
      onChange={(v) => {
        const hit = items.find((x) => String(x.v) === v);
        if (hit) on(hit.v);
      }}
    />
  );
  return (
    <div className="callout">
      <div className="infoline">
        <b>Work it out from a few details</b>
        <InfoButton
          title="How this is worked out"
          lines={howWorkedOut(kcal, r, aimsFor(noLossNow(), b, recomp).includes('recomp'))}
        />
      </div>
      <div className="grid2">
        {known
          ? null
          : choice(
              'Sex',
              b.sex || null,
              [
                { v: 'female', l: 'Female' },
                { v: 'male', l: 'Male' },
              ],
              (v) => setB({ ...b, sex: v as BodyIn['sex'] }),
            )}
        {s.born ? null : <BornField label="Born" value={born} onChange={setBorn} />}
        <Num blank label="Height (cm)" value={b.height} onChange={(v) => setB({ ...b, height: v })} max={250} />
        <Num
          blank
          label="Weight (kg)"
          value={b.weight}
          onChange={(v) => setB({ ...b, weight: v })}
          step="0.1"
          max={400}
        />
      </div>
      {choice(
        'Your day, mostly',
        b.day,
        (Object.keys(DAY) as DayKind[]).map((v) => ({ v, l: DAY[v].l })),
        (v) => setB({ ...b, day: v }),
      )}
      {choice(
        'Exercise sessions a week',
        b.sessions,
        SESSIONS.map((x) => ({ v: x.v as Sessions, l: x.l })),
        (v) => setB({ ...b, sessions: v }),
      )}
      {/* Your weight (Lose, Keep steady, Gain) as a group of its own, apart from the Weight (kg) box, so it can't read
          as a place to type a weight (re-review, 25 Dec). */}
      <div className="calcaim">
        {/* Lose fat, build muscle while lifting without Moderate protein (batch O3); kept but no longer offered (weight
            training gone, or Moderate protein on), it shows as Choose and nothing is worked out (suggestTargets) until
            an aim is picked. */}
        {choice(
          'Your weight',
          b.aim,
          aimsFor(noLossNow(), b, recomp).map((v) => ({ v, l: AIM[v].l })),
          (v) => setB({ ...b, aim: v, pace: null }),
        )}
        {paceItems(b.aim).length ? (
          choice('How fast?', b.pace ?? null, paceItems(b.aim), (v) => setB({ ...b, pace: v as Pace }))
        ) : b.aim === 'recomp' && recomp ? (
          <p className="m0 muted">{RECOMP_LINE}</p>
        ) : null}
      </div>
      {young ? <p className="m0">The calculator is for adults. Enter your own numbers instead.</p> : null}
      {r ? (
        <>
          <CalcResult r={r} b={body} kcal={kcal} />
          <KeepSwitch on={keep} flip={() => setKeep(!keep)} />
          <button
            type="button"
            className="btn sm self-start"
            onClick={() => {
              if (born) setBornOnce(born);
              onUse({
                kcal: r.kcal,
                protein: r.protein,
                carbs: r.carbs,
                fat: r.fat,
                fibre: r.fibre,
                kept: keep ? keptOf(body, undefined, born) : null,
              });
            }}
          >
            Use these targets
          </button>
        </>
      ) : null}
    </div>
  );
}
