// Exercise → Your programme (combined review, 14 Dec): one page for weight training, in place of Weight training,
// Workouts, Your split and the programme rows spread over seven pages. The programme in use (its days, length and how
// long it runs) and one way to change it; its workouts, each opening its editor; the easier weeks; the rules for every
// session; and how long it runs.
import type { ReactNode } from 'react';
import { physioOf, withGym } from '../../../shared/model/physio.ts';
import { PxNoteCard } from './Physio.tsx';
import { CADENCES } from '../../../shared/model/cadence.ts';
import { cfg } from '../../lib/docs.ts';
import { EXERCISE_READ_ONLY, exercisePlan } from '../../lib/exercise.ts';
import { exFor } from '../../lib/plan.ts';
import { today } from '../../../shared/model/dates.ts';
import { go, setUi } from '../../lib/ui.ts';
import * as A from '../../lib/actions.ts';
import { RadioGrid, RowBtn } from '../../components/ui.tsx';
import { NavBar } from '../../components/NavBar.tsx';
import { daysText } from '../settings/trainer.tsx';
import { TrainingLength } from '../settings/goals.tsx';
import { NumRow } from '../settings/targets.tsx';
import { programmeValue } from './Split.tsx';
import { Rules } from './Home.tsx';

/** The sport aim's one help line (the sport-aim fact-check's softened wording). */
export const IN_SEASON =
  'During a season, one gym session a week is often enough to hold on to the strength you’ve built, as long as the weights stay heavy.';

export function ProgrammePage(): ReactNode {
  const c = cfg(),
    { plan, readOnly } = exercisePlan(),
    s = plan?.split,
    keys = c.order.filter((k) => c.workouts[k]),
    mins = keys.map((k) => c.workouts[k]?.mins ?? 0).filter((m) => m > 0),
    about = mins.length ? Math.round(mins.reduce((a, b) => a + b, 0) / mins.length / 5) * 5 : 0,
    // "My physio's exercises" done with gym sessions (they come after each workout's own).
    px = physioOf(c).filter(withGym).length;
  // How long it runs says itself further down (its own section): not repeated here (programme review M6).
  const meta = [s?.weekdays.length ? daysText(s.weekdays) : '', about ? `about ${about} min` : '']
    .filter(Boolean)
    .join(' · ');
  return (
    <>
      <NavBar title="Your programme" />
      {readOnly ? <p className="callout">{EXERCISE_READ_ONLY}</p> : null}
      <section className="card hero" aria-labelledby="pg-now">
        <p className="over hl">In use</p>
        <h2 id="pg-now" className="exn">
          {programmeValue()}
        </h2>
        {meta ? <p className="hsub num">{meta}</p> : null}
        {readOnly ? null : (
          <button
            type="button"
            className="btn tonal self-start"
            data-opener="page-split"
            onClick={() => go('more', 'split')}
          >
            Change programme
          </button>
        )}
      </section>
      <section className="sgroup" aria-labelledby="pg-wk">
        <h2 className="sect" id="pg-wk">
          Workouts
        </h2>
        <div className="list group">
          {keys.map((k) => {
            const w = c.workouts[k],
              n = exFor(k, today()).length,
              line = [`${n} ${n === 1 ? 'exercise' : 'exercises'}`, w?.mins ? `about ${w.mins} min` : '']
                .filter(Boolean)
                .join(' · ');
            return (
              <RowBtn
                key={k}
                title={w?.name ?? k}
                meta={
                  // Batch G (Tom's review item 20): the physio entries done with gym sessions join every workout.
                  px ? (
                    <>
                      {line}
                      <br />
                      <span className="pxplus">{`+ ${px} from your physio`}</span>
                    </>
                  ) : (
                    line
                  )
                }
                chevron
                opener={`edit-exercises-${k}`}
                onClick={() => {
                  setUi({ editingWorkout: k });
                  go('more', 'workouts');
                }}
              />
            );
          })}
          {s?.id === 'own' ? (
            <RowBtn
              title="Your own split"
              meta="Its days and workouts"
              chevron
              opener="page-own"
              onClick={() => go('more', 'own')}
            />
          ) : null}
          {/* Without a split, the workouts a week are set here (a split sets its own). */}
          {s || readOnly ? null : <NumRow k="lifts" />}
        </div>
        {/* Batch G (review S6): the note on sets taken off or put back, until put away. */}
        <PxNoteCard />
        {/* "Help with a sport" (21 Dec, Q8, mockup 6): one line, the fact-checked wording; no season switch. */}
        {s?.aim === 'run' ? <small>{IN_SEASON}</small> : null}
      </section>
      {s && !readOnly ? (
        <section className="sgroup" aria-labelledby="pg-easy">
          <h2 className="sect" id="pg-easy">
            Easier week
          </h2>
          <RadioGrid
            label="Easier week"
            className="seg tap"
            items={CADENCES.map((x) => ({ v: x, l: `Every ${x + 1}th` }))}
            value={s.cadence}
            onPick={(x) => A.setGymCadence(x)}
          />
          <small>Fewer sets at the same weights, then build again.</small>
        </section>
      ) : null}
      <Rules />
      <TrainingLength />
    </>
  );
}
