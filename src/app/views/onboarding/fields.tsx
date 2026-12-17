// Inputs used only by the setup questions.
import { useEffect, useState, type ReactNode } from 'react';
import { DN } from '../../../shared/model/dates.ts';
import { cfg } from '../../lib/docs.ts';
import { ACTIVITY, AIM, suggestTargets, type Activity, type Aim, type BodyIn } from '../../lib/setup.ts';
import { ChoiceField } from '../../components/pickers.tsx';
import { InfoButton } from '../../components/sheets/about.tsx';

export const WEEK = [1, 2, 3, 4, 5, 6, 0] as const;

export function DayPicker({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number[];
  onChange: (v: number[]) => void;
}): ReactNode {
  return (
    <div className="f">
      <span>{label}</span>
      <div className="chips" role="group" aria-label={label}>
        {WEEK.map((d) => {
          const on = value.includes(d);
          return (
            <button
              type="button"
              key={d}
              className={`chip${on ? ' on' : ''}`}
              aria-pressed={on}
              onClick={() => onChange(on ? value.filter((x) => x !== d) : [...value, d])}
            >
              {DN[d]}
            </button>
          );
        })}
      </div>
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

/** What the calculator does, for its info button: the formula (with the figures, once it has them), and that nothing
 *  typed into it is kept. */
function howWorkedOut(kcal: boolean, r: ReturnType<typeof suggestTargets>): string[] {
  return [
    'Fill in age, height and weight to see a suggestion. Sex is used for the formula and the lowest target.',
    kcal
      ? `Uses the Mifflin–St Jeor formula, a standard estimate of the energy your body uses at rest${r ? ` (${r.bmr} kcal)` : ''}, multiplied for your activity${r ? ` (${r.tdee} kcal)` : ''}. Calories are never set below the resting estimate. To lose fat, they stay within 600 kcal of that, and no lower than 1,400 for women or 1,900 for men, unless your usual need is lower.`
      : '',
    'Protein is about 1.6 g per kg of body weight, a common target when lifting weights.',
    'These numbers are used only for this sum and are not saved. It is an estimate, not medical advice.',
  ].filter(Boolean);
}

/** Optional: work out starting food targets from height, weight, age and activity. Nothing typed here is saved. */
export function Suggest({
  onUse,
  kcal = true,
}: {
  onUse: (v: { kcal: number; protein: number; carbs: number; fat: number; fibre: number }) => void;
  /** Calories shown: off for protein only, when the sum still runs but only its grams are shown. */
  kcal?: boolean;
}): ReactNode {
  // Sex is asked once, in About you (15 Dec): known, it isn't asked again here.
  const known = cfg().settings.sex;
  const [b, setB] = useState<BodyIn>({
    sex: known ?? '',
    age: 0,
    height: 0,
    weight: 0,
    activity: 'light',
    aim: 'keep',
  });
  const r = suggestTargets(b);
  const sel = <K extends 'sex' | 'activity' | 'aim'>(k: K, label: string, opts: [BodyIn[K], string][]) => (
    <ChoiceField
      label={label}
      value={String(b[k])}
      items={opts.map(([v, l]) => ({ v: String(v), l }))}
      onChange={(v) => setB({ ...b, [k]: v as BodyIn[K] })}
    />
  );
  return (
    <div className="callout">
      <div className="infoline">
        <b>Work it out from a few details</b>
        <InfoButton title="How this is worked out" lines={howWorkedOut(kcal, r)} />
      </div>
      <div className="grid2">
        {known
          ? null
          : sel('sex', 'Sex', [
              ['female', 'Female'],
              ['male', 'Male'],
            ])}
        <Num blank label="Age" value={b.age} onChange={(v) => setB({ ...b, age: v })} max={120} />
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
      {sel(
        'activity',
        'A typical week',
        (Object.keys(ACTIVITY) as Activity[]).map((k) => [k, ACTIVITY[k].l]),
      )}
      {sel(
        'aim',
        'Your aim',
        (Object.keys(AIM) as Aim[]).map((k) => [k, AIM[k].l]),
      )}
      {r ? (
        <>
          <p className="num">
            Suggested: {kcal ? <b>{r.kcal} kcal, </b> : null}
            <b>{r.protein} g protein</b>, {r.carbs} g carbs, {r.fat} g fat, {r.fibre} g fibre a day.
          </p>
          <button type="button" className="btn sm self-start" onClick={() => onUse(r)}>
            Use these targets
          </button>
        </>
      ) : null}
    </div>
  );
}
