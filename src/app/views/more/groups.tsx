// Settings, Phase L2: the pages behind the area groups' rows (Weight training, Cardio and classes, Diet; Plans and exams
// is in plans.tsx, Phase L5), and the values the hub's rows show. Each page gathers what was spread over Targets and dates, Workouts and the
// rest, so nothing moved out of reach: those pages are still there, opened from here.
import type { ReactNode } from 'react';
import { exerciseOf } from '../../../shared/model/exerciseplan.ts';
import { PROGRAMMES } from '../../../shared/model/programmes.ts';
import type { Block } from '../../../shared/model/types.ts';
import { DIET_NAME, DIETS, dietNow } from '../../lib/diet.ts';
import { cfg } from '../../lib/docs.ts';
import { studyPlans } from '../../lib/studyplans.ts';
import { go, openWeekPage } from '../../lib/ui.ts';
import { plannerFrom } from '../../lib/setup.ts';
import * as A from '../../lib/actions.ts';
import { fixedText, shownAct } from '../../lib/changes/setup.ts';
import { ChoiceRows, RadioGrid, RowBtn } from '../../components/ui.tsx';
import { NavBar } from '../../components/NavBar.tsx';
import { goalsValue } from './goals.tsx';
import { Group } from './parts.tsx';
import { splitName } from '../train/Split.tsx';
import { planTitle } from '../train/Cardio.tsx';
import { ClassNameRow, NumRow } from './targets.tsx';

type Act = 'run' | 'cycle' | 'swim' | 'row';
const ACTS: { v: Act; l: string; n: string }[] = [
  { v: 'run', l: 'Run', n: 'Running' },
  { v: 'cycle', l: 'Cycle', n: 'Cycling' },
  { v: 'swim', l: 'Swim', n: 'Swimming' },
  { v: 'row', l: 'Row', n: 'Rowing' },
];

/* ----- the hub's values: short, and only what is true now ----- */
/** "3 days": the workouts a week. */
export const weightsValue = (): string => {
  const n = cfg().settings.lifts,
    s = exerciseOf(cfg()).plan?.split;
  return `${s ? `${splitName()} · ` : ''}${n} ${n === 1 ? 'day' : 'days'}`;
};
/** The cardio plan and the class: "Running, 3 a week", "Pilates, 1 a week", both shortened, or "None". */
export function cardioValue(): string {
  const s = cfg().settings,
    cardio = exerciseOf(cfg()).plan?.cardio,
    run = cardio ? ACTS.find((x) => x.v === shownAct(cardio.acts))?.n : '',
    cls = s.pilates ? s.className : '';
  if (run && cls) return `${run} · ${cls}`;
  if (run && cardio) return `${run}, ${cardio.perWeek} a week`;
  return cls ? `${cls}, ${s.pilates} a week` : 'None';
}
/** Steps a day, or Off when the steps row isn't shown. */
export const stepsValue = (): string => {
  const s = cfg().settings;
  return s.track.habits && s.show.steps !== false ? s.steps.toLocaleString('en-GB') : 'Off';
};
/** "2 plans". */
export const plansValue = (): string => {
  const n = studyPlans().length;
  return `${n} ${n === 1 ? 'plan' : 'plans'}`;
};
/** The Planner's rows: work days, waking and bedtime, and the gym's days. */
export function plannerValues(): { work: string; day: string; gym: string } {
  const sc = cfg().schedule,
    p = plannerFrom(sc),
    has = (f: (b: Block) => boolean): boolean => Object.values(sc).some((d) => d.some(f)),
    work = has((b) => b.kind === 'note' && !!b.e && b.label === 'Work'),
    day = has((b) => b.kind === 'note' && !b.e && (b.label === 'Wake up' || b.label === 'Go to bed')),
    gym = has((b) => b.kind === 'gym');
  return {
    work: work ? `${p.workDays.length} ${p.workDays.length === 1 ? 'day' : 'days'}` : 'None',
    day: day ? `${p.wake} – ${p.bed}` : 'Not set',
    gym: gym ? `${p.gymDays.length} ${p.gymDays.length === 1 ? 'day' : 'days'}` : 'None',
  };
}

/** A row that opens another page. */
function Go({ k, title, value, meta }: { k: string; title: string; value?: string; meta?: string }): ReactNode {
  return <RowBtn title={title} value={value} meta={meta} chevron opener={`page-${k}`} onClick={() => go('more', k)} />;
}

/** Exercise → Weight training: the split (Phase L4's picker) and "Your own", the easier weeks, the programme list, the
 *  workouts, how many a week, the goal and the trainer. */
export function Weights(): ReactNode {
  const s = cfg().settings,
    split = exerciseOf(cfg()).plan?.split;
  return (
    <>
      <NavBar title="Weight training" />
      <Group id="wt-plan">
        <Go k="split" title="Split" value={splitName()} />
        <Go k="own" title="Your own split" value={split?.id === 'own' ? 'In use' : undefined} />
        <Go k="programme" title="Programme" value={PROGRAMMES[s.prog]?.name ?? 'None'} />
        <Go k="workouts" title="Workouts" value={`${s.lifts} a week`} />
        <NumRow k="lifts" />
        <Go k="goals" title="Goal" value={goalsValue()} />
        <Go k="trainer" title="Personal trainer" />
      </Group>
      {split ? (
        <small className="foot">{`Easier week every ${split.cadence + 1}th week. Change it under Split.`}</small>
      ) : null}
    </>
  );
}

/** Exercise → Cardio and classes: the cardio plan (its page, Phase L4) and a quick sessions a week and activity, the
 *  class, and brisk minutes. */
export function Cardio(): ReactNode {
  const cardio = exerciseOf(cfg()).plan?.cardio,
    n = cardio?.perWeek ?? 0,
    act = shownAct(cardio?.acts),
    // Never fewer than the fixed sessions (as the cardio plan's "Runs a week"); None stops the plan.
    fixed = cardio?.fixed.length ?? 0;
  return (
    <>
      <NavBar title="Cardio and classes" />
      <section className="sgroup" aria-labelledby="cd-h">
        <h2 className="over" id="cd-h">
          Cardio plan
        </h2>
        <div className="list group">
          <Go k="cardioplan" title="Cardio plan" value={cardio ? planTitle(cardio) : 'None'} />
        </div>
        <div className="cardiobox">
          <RadioGrid
            label="Cardio sessions a week"
            className="seg tap"
            items={[0, 1, 2, 3, 4, 5].map((v) => ({ v, l: v ? String(v) : 'None', off: v > 0 && v < fixed }))}
            value={n > 5 ? null : n}
            onPick={(v) => A.setCardio(v, act)}
          />
          {fixed ? <small>{fixedText(fixed)}</small> : null}
        </div>
        {n ? (
          <RadioGrid label="Activity" className="seg tap" items={ACTS} value={act} onPick={(v) => A.setCardio(n, v)} />
        ) : null}
      </section>
      <Group id="cd-cls" title="Classes">
        <ClassNameRow />
        <NumRow k="pilates" />
      </Group>
      <Group id="cd-brisk" title="Walking">
        <NumRow k="brisk" />
      </Group>
    </>
  );
}

/** Diet → Diet: the diet type, from today. */
export function DietType(): ReactNode {
  const d = dietNow(cfg());
  return (
    <>
      <NavBar title="Diet" />
      <ChoiceRows label="Diet" className="group">
        {DIETS.map((v) => (
          <RowBtn
            key={v}
            title={DIET_NAME[v]}
            checked={v === d}
            onClick={() => {
              if (v !== d) A.setDietType(v);
            }}
          />
        ))}
      </ChoiceRows>
      <small className="foot">Meal ideas, ready-made weeks and shopping follow it from today.</small>
    </>
  );
}

/** Planner → Plan week, for this week. */
export const toPlanWeek = (): void => openWeekPage('planweek');
