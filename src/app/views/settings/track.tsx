// Settings: what you track. The four areas (Phase L2: Exercise, Study, Diet, Planner, as chosen at the start), then
// the smaller things tracked beside them, and how food is logged. An area switched off is hidden everywhere and never
// counts; nothing in it is deleted. Switched on again, its set-up card comes back on its tab.
import type { ReactNode } from 'react';
import type { FoodTrack, SetupArea, Track as TrackSetting } from '../../../shared/model/types.ts';
import { areaOn, SETUP_AREAS } from '../../lib/areas.ts';
import { cfg } from '../../lib/docs.ts';
import { periodOffered, periodOn } from '../../lib/period.ts';
import * as A from '../../lib/actions.ts';
import { NavBar } from '../../components/NavBar.tsx';
import { RowBtn } from '../../components/ui.tsx';
import { WeighInChoice } from '../../components/WeighIn.tsx';
import { go, openSheet, toast } from '../../lib/ui.ts';
import { lastMeasure } from '../../lib/plan.ts';
import { nextMeasure, weighFreq, weighText } from '../../lib/weighins.ts';
import { fmtD, today } from '../../../shared/model/dates.ts';

const whenNext = (d: string, t: string): string => (d === t ? 'due today' : `next ${fmtD(d)}`);
import { planValue } from '../../components/sheets/settings.tsx';
import { gatesNow } from '../../lib/health.ts';
import * as HW from '../../lib/healthwords.ts';

/** The four areas, with what each brings. */
export const AREAS: Record<SetupArea, { t: string; d: string }> = {
  exercise: { t: 'Exercise', d: 'Workouts, classes, cardio and steps' },
  study: { t: 'Study', d: 'Study plans, hours and exams' },
  diet: { t: 'Nutrition', d: 'Meals, protein and your diet type' },
  planner: { t: 'Planner', d: 'Your week: work, waking, bedtime and when you train' },
};
const MORE: { k: 'habits' | 'weight' | 'body'; t: string; d: string }[] = [
  { k: 'habits', t: 'Daily habits', d: 'Steps, brisk minutes and your own habits' },
  { k: 'weight', t: 'Weigh-ins', d: 'A morning weigh-in on your weigh days, and the weight trend' },
  { k: 'body', t: 'Body measurements and photos', d: 'Waist and hips every 4 weeks, and reminders for photos' },
];
export const FOOD: { k: Exclude<FoodTrack, 'off'>; t: string; d: string }[] = [
  { k: 'meals', t: 'Tick it’s done', d: 'Tick each meal when you’ve had it' },
  {
    k: 'mfp',
    t: 'Track macros',
    d: 'Calories, protein, carbs and fat for the day or meal by meal, from MyFitnessPal or any tracker',
  },
];

/** One switch row in a list. `locked`: off and not to be switched here, with the line that says why (health answers,
 *  20 Dec, Q12). */
function SwitchRow(p: { id: string; t: string; d: string; on: boolean; flip: () => void; locked?: string }): ReactNode {
  return (
    <li className="row">
      <button
        type="button"
        className="rowbtn"
        role="switch"
        aria-checked={p.on}
        aria-labelledby={`trk-${p.id}`}
        aria-describedby={`trk-${p.id}-d`}
        {...(p.locked ? { 'aria-disabled': true } : {})}
        onClick={p.locked ? undefined : p.flip}
      >
        <span className="lbl">
          <b id={`trk-${p.id}`}>{p.t}</b>
          <small id={`trk-${p.id}-d`}>
            {p.d}
            {p.locked ? (
              <>
                <br />
                <b className="locked">{p.locked}</b>
              </>
            ) : null}
          </small>
        </span>
        <span className={`switch${p.on ? ' on' : ''}`} aria-hidden="true" />
      </button>
    </li>
  );
}

/** The four areas as switches: first run's "Your areas" and the top of this page. */
export function AreaChoices({
  on,
  set,
}: {
  on: Record<SetupArea, boolean>;
  set: (a: SetupArea, v: boolean) => void;
}): ReactNode {
  return (
    <ul className="rows">
      {SETUP_AREAS.map((a) => (
        <SwitchRow key={a} id={a} t={AREAS[a].t} d={AREAS[a].d} on={on[a]} flip={() => set(a, !on[a])} />
      ))}
    </ul>
  );
}

/** The smaller things tracked, and how food is logged while Diet is on. */
function MoreChoices({ t, set }: { t: TrackSetting; set: (p: Partial<TrackSetting>) => void }): ReactNode {
  // Health answers (20 Dec, Q12): under Eating, now, weigh-ins, measurements and calories are off and locked.
  const lock = gatesNow().hide === 'now' ? HW.LOCKED : undefined;
  return (
    <>
      <ul className="rows">
        {MORE.map((x) => (
          <SwitchRow
            key={x.k}
            id={x.k}
            t={x.t}
            d={x.d}
            on={t[x.k]}
            flip={() => set({ [x.k]: !t[x.k] })}
            {...(lock && x.k !== 'habits' ? { locked: lock } : {})}
          />
        ))}
      </ul>
      {t.food === 'off' ? null : (
        <>
          <fieldset className="opts">
            <legend>Food</legend>
            {FOOD.map((f) => (
              <label key={f.k} className="row">
                <input type="radio" name="track-food" checked={t.food === f.k} onChange={() => set({ food: f.k })} />
                <span className="lbl">
                  <b>{f.t}</b>
                  <small>{f.d}</small>
                </span>
              </label>
            ))}
          </fieldset>
          {/* Calories only matter with Track macros (18 Dec): ticking meals shows no numbers at all. */}
          {t.food === 'mfp' ? (
            <ul className="rows">
              <SwitchRow
                id="kcal"
                t="Show calories"
                d="Off for protein only: no calorie numbers or target anywhere"
                on={t.kcal}
                flip={() => set({ kcal: !t.kcal })}
                {...(lock ? { locked: lock } : {})}
              />
            </ul>
          ) : null}
        </>
      )}
      {lock ? <small>{HW.LOCKED_FOOT}</small> : null}
    </>
  );
}

export function Track(): ReactNode {
  const c = cfg(),
    on = Object.fromEntries(SETUP_AREAS.map((a) => [a, areaOn(a, c)])) as Record<SetupArea, boolean>;
  return (
    <>
      <NavBar title="What you track" />
      <section className="card" aria-labelledby="trk-areas-h">
        <h2 className="over" id="trk-areas-h">
          Areas
        </h2>
        <AreaChoices on={on} set={A.setArea} />
        <h2 className="over">Also track</h2>
        <MoreChoices t={c.settings.track} set={A.setTrack} />
        {/* Weigh-ins on a chosen day, and measurements with them (16 Dec: its own page; it was a Today switch). */}
        {c.settings.track.weight ? (
          <div className="list group">
            <RowBtn
              title="Weigh-ins"
              value={weighText(c.settings.weighDays, c.settings.show.weigh !== false)}
              chevron
              opener="page-weighins"
              onClick={() => go('more', 'weighins')}
            />
          </div>
        ) : null}
        {/* Period days (15 Dec): offered when Sex is Female (or once on, to switch off). Its one home is Body log. */}
        {periodOffered() ? (
          <ul className="rows">
            <SwitchRow
              id="period"
              t="Period days"
              d="Kept on your account. Whoever runs Slancio can see its data."
              on={periodOn()}
              flip={() => A.toggleShow('period')}
            />
          </ul>
        ) : null}
        {A.anyPeriodDays() ? (
          <button
            type="button"
            className="btn text sm self-start"
            onClick={() => toast('Period days removed', A.removePeriodDays())}
          >
            Remove period days
          </button>
        ) : null}
        {/* What switching off does to your data (kept: review r1). */}
        <small>Nothing is deleted: switch it back on and it is all still there.</small>
      </section>
      {/* The plan as a whole (14 Dec: from Targets and dates, which went). */}
      <section className="sgroup" aria-labelledby="trk-plan-h">
        <h2 className="over" id="trk-plan-h">
          Your plan
        </h2>
        <div className="list group">
          <RowBtn
            title="Plan"
            value={planValue()}
            chevron
            haspopup
            opener="set-plan"
            onClick={() => openSheet({ k: 'plan' })}
          />
          <RowBtn
            title="Your goal"
            value={c.settings.goal ? <span className="clip">{c.settings.goal}</span> : 'Not set'}
            chevron
            haspopup
            opener="set-goal"
            onClick={() => openSheet({ k: 'setting', key: 'goal' })}
          />
        </div>
      </section>
    </>
  );
}

/**
 * Weigh-ins (16 Dec, the owner's choice of the recommended option): how often, the day for once a week, and waist and
 * hips every 4 weeks on that day. From What you track.
 */
export function WeighIns(): ReactNode {
  const c = cfg(),
    s = c.settings,
    on = s.show.weigh !== false,
    days = on ? s.weighDays : [],
    t = today();
  return (
    <>
      <NavBar title="Weigh-ins" />
      <section className="card" aria-label="How often">
        <WeighInChoice freq={weighFreq(s.weighDays, on)} days={days} onPick={(d) => A.setWeighDays(d)} />
      </section>
      <section className="card" aria-labelledby="wi-m">
        <h2 className="over" id="wi-m">
          Measurements
        </h2>
        <ul className="rows">
          <SwitchRow
            id="meas"
            t="Waist and hips every 4 weeks"
            d={
              s.track.body
                ? `${days.length ? 'On your weigh-in day' : 'Every 4 weeks'} · ${whenNext(nextMeasure(t, lastMeasure(), days), t)}`
                : 'With a progress photo'
            }
            on={s.track.body}
            flip={() => A.setTrack({ body: !s.track.body })}
          />
        </ul>
      </section>
    </>
  );
}
