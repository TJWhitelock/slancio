// Settings: what you track. An area switched off is hidden everywhere and never counts; nothing in it is deleted.
import type { ReactNode } from 'react';
import { cfg } from '../../lib/docs.ts';
import * as A from '../../lib/actions.ts';
import type { FoodTrack, Track as TrackSetting } from '../../../shared/model/types.ts';
import { Back } from './parts.tsx';

const AREAS: { k: 'train' | 'study' | 'habits' | 'weight' | 'body'; t: string; d: string }[] = [
  { k: 'train', t: 'Training', d: 'Workouts, classes and the Train tab' },
  { k: 'study', t: 'Study', d: 'Study blocks, hours and targets' },
  { k: 'habits', t: 'Daily habits', d: 'Steps, brisk minutes and your own habits' },
  { k: 'weight', t: 'Weigh-ins', d: 'A morning weigh-in on your weigh days, and the weight trend' },
  { k: 'body', t: 'Body measurements and photos', d: 'Waist and hips every two weeks, and reminders for photos' },
];
export const FOOD: { k: FoodTrack; t: string; d: string }[] = [
  { k: 'meals', t: 'Tick meals', d: 'Tick each meal from your plan, or log what you had' },
  { k: 'mfp', t: 'MyFitnessPal totals', d: 'Enter the day’s totals once a day; that is what counts' },
  { k: 'off', t: 'Don’t track food', d: 'No meals, no Eat tab' },
];

/** The switches and the food choice, shared with set-up. */
export function TrackChoices({ t, set }: { t: TrackSetting; set: (p: Partial<TrackSetting>) => void }): ReactNode {
  return (
    <>
      <ul className="rows">
        {AREAS.map((a) => (
          <li className="row" key={a.k}>
            <button
              type="button"
              className="rowbtn"
              role="switch"
              aria-checked={t[a.k]}
              aria-labelledby={`trk-${a.k}`}
              aria-describedby={`trk-${a.k}-d`}
              onClick={() => set({ [a.k]: !t[a.k] })}
            >
              <span className="lbl">
                <b id={`trk-${a.k}`}>{a.t}</b>
                <small id={`trk-${a.k}-d`}>{a.d}</small>
              </span>
              <span className={`switch${t[a.k] ? ' on' : ''}`} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      <fieldset className="opts">
        <legend>Food</legend>
        {FOOD.map((f) => (
          <label key={f.k} className={`opt${t.food === f.k ? ' on' : ''}`}>
            <input type="radio" name="track-food" checked={t.food === f.k} onChange={() => set({ food: f.k })} />
            <span className="lbl">
              <b>{f.t}</b>
              <small>{f.d}</small>
            </span>
          </label>
        ))}
      </fieldset>
      {t.food === 'off' ? null : (
        <ul className="rows">
          <li className="row">
            <button
              type="button"
              className="rowbtn"
              role="switch"
              aria-checked={t.kcal}
              aria-labelledby="trk-kcal"
              aria-describedby="trk-kcal-d"
              onClick={() => set({ kcal: !t.kcal })}
            >
              <span className="lbl">
                <b id="trk-kcal">Show calories</b>
                <small id="trk-kcal-d">Off for protein only: no calorie numbers or target anywhere</small>
              </span>
              <span className={`switch${t.kcal ? ' on' : ''}`} aria-hidden="true" />
            </button>
          </li>
        </ul>
      )}
    </>
  );
}

export function Track(): ReactNode {
  return (
    <>
      <Back />
      <h1>What you track</h1>
      <section className="card">
        <TrackChoices t={cfg().settings.track} set={A.setTrack} />
        <small>
          Switching something off hides it and stops it counting towards your day. Nothing is deleted: switch it back on
          and it is all still there.
        </small>
      </section>
    </>
  );
}
