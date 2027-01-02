// Settings: what you track. The four areas (Phase L2: Exercise, Study, Diet, Planner, as chosen at the start), then
// the smaller things tracked beside them, and how food is logged. An area switched off is hidden everywhere and never
// counts; nothing in it is deleted. Switched on again, its set-up card comes back on its tab.
import type { ReactNode } from 'react';
import type { SetupArea, Track as TrackSetting } from '../../../shared/model/types.ts';
import { FOOD_PICKS, pickOf, showsTargets } from '../../lib/foodlog.ts';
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

/** The four areas, with what each brings. */
export const AREAS: Record<SetupArea, { t: string; d: string }> = {
  exercise: { t: 'Exercise', d: 'Workouts, classes, cardio and steps' },
  study: { t: 'Study', d: 'Study plans, hours and exams' },
  diet: { t: 'Nutrition', d: 'Meals, protein and your diet type' },
  planner: { t: 'Your day', d: 'Work, waking, bedtime and when you train' },
};
/** Body measurements' one line (batch F, 28 Dec): what they are and how often, as set-up says it. */
export const BODY_LINE = 'Waist, hips, chest, upper arm and thigh, every 4 weeks';
// Weigh-ins are one row below that opens their page (readiness R12: a switch beside it could disagree with it). Never
// there means no weigh-in days; the weight is still tracked.
const MORE: { k: 'habits' | 'body'; t: string; d: string }[] = [
  // Brisk minutes are Exercise's activity minutes since 14 Dec (activemins.ts), not a habit (audit 30 Dec, L1).
  { k: 'habits', t: 'Habits', d: 'Steps and your own habits' },
  { k: 'body', t: 'Body measurements', d: BODY_LINE },
];

/** The hub's What you track row (review #28): what is on, in words ("Workouts, food, study, habits"), not a count. */
export function trackValue(): string {
  const t = cfg().settings.track,
    on = [
      t.train ? 'workouts' : '',
      t.food !== 'off' ? 'food' : '',
      t.study ? 'study' : '',
      t.habits ? 'habits' : '',
      t.body ? 'measurements' : '',
    ].filter(Boolean),
    line = on.join(', ');
  return line ? line.charAt(0).toUpperCase() + line.slice(1) : 'Nothing';
}

/** One switch row in a list. */
function SwitchRow(p: { id: string; t: string; d: string; on: boolean; flip: () => void }): ReactNode {
  return (
    <li className="row">
      <button
        type="button"
        className="rowbtn"
        role="switch"
        aria-checked={p.on}
        aria-labelledby={`trk-${p.id}`}
        aria-describedby={`trk-${p.id}-d`}
        onClick={p.flip}
      >
        <span className="lbl">
          <b id={`trk-${p.id}`}>{p.t}</b>
          <small id={`trk-${p.id}-d`}>{p.d}</small>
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

/** The smaller things tracked, and how food is tracked while Nutrition is on (batch E: the same four as set-up). */
function MoreChoices({ t, set }: { t: TrackSetting; set: (p: Partial<TrackSetting>) => void }): ReactNode {
  const pick = pickOf(t.food, cfg().settings.macroBy === 'meal');
  return (
    <>
      <ul className="rows">
        {MORE.map((x) => (
          <SwitchRow key={x.k} id={x.k} t={x.t} d={x.d} on={t[x.k]} flip={() => set({ [x.k]: !t[x.k] })} />
        ))}
      </ul>
      {t.food === 'off' ? null : (
        <>
          <fieldset className="opts">
            <legend>Food</legend>
            {FOOD_PICKS.map((f) => (
              <label key={f.v} className="row">
                <input type="radio" name="track-food" checked={pick === f.v} onChange={() => A.setFood(f.v)} />
                <span className="lbl">
                  <b>{f.t}</b>
                  <small>{f.d}</small>
                </span>
              </label>
            ))}
          </fieldset>
          {/* Calories only matter with the targets shown (18 Dec; batch E): ticking meals shows no numbers at all. */}
          {showsTargets(t) ? (
            <ul className="rows">
              <SwitchRow
                id="kcal"
                t="Show calories"
                d="Off for protein only: no calorie numbers or target anywhere"
                on={t.kcal}
                flip={() => set({ kcal: !t.kcal })}
              />
            </ul>
          ) : null}
        </>
      )}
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
        <div className="list group">
          <RowBtn
            title="Weigh-ins"
            value={weighText(c.settings.weighDays, c.settings.show.weigh !== false && c.settings.track.weight)}
            chevron
            opener="page-weighins"
            onClick={() => go('more', 'weighins')}
          />
        </div>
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
            // Your own words, not the weight aim (set-up audit C7: "Your goal: Not set" read as the aim lost).
            title="In your own words"
            value={c.settings.goal ? <span className="clip">{c.settings.goal}</span> : 'None written'}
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
 * Weigh-ins (16 Dec, the owner's choice of the recommended option): how often, the day for once a week, and body
 * measurements every 4 weeks on that day. From What you track.
 */
export function WeighIns(): ReactNode {
  const c = cfg(),
    s = c.settings,
    on = s.show.weigh !== false && s.track.weight,
    days = on ? s.weighDays : [],
    t = today();
  return (
    <>
      <NavBar title="Weigh-ins" />
      <section className="card" aria-label="How often">
        <WeighInChoice freq={weighFreq(s.weighDays, on)} days={days} onPick={A.setWeighIns} />
      </section>
      <section className="card" aria-labelledby="wi-m">
        <h2 className="over" id="wi-m">
          Measurements
        </h2>
        <ul className="rows">
          <SwitchRow
            id="meas"
            t="Body measurements"
            d={
              s.track.body
                ? `${days.length ? 'On your weigh-in day' : 'Every 4 weeks'} · ${whenNext(nextMeasure(t, lastMeasure(), days), t)}`
                : BODY_LINE
            }
            on={s.track.body}
            flip={() => A.setTrack({ body: !s.track.body })}
          />
        </ul>
      </section>
    </>
  );
}
