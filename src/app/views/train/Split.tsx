// Phase L4, the split picker: Exercise → Your plan → Programme, and Settings → Weight training → Split. The split in
// use (its days and easier weeks), then days a week, 2 to 6, and the split suggested for them (splits.ts) with the
// others for those days and the rest, and "Your own" (its editor). Choosing one opens a sheet for its weekdays and how
// long it runs; nothing changes until then. Pick a programme (the older programme list) is a row away, and picking one
// there drops the split from today (changes/plan.ts applyProgramme), with Undo.
import { type ReactNode, useState } from 'react';
import { CADENCES } from '../../../shared/model/cadence.ts';
import { PROGRAMMES } from '../../../shared/model/programmes.ts';
import { SPLITS } from '../../../shared/model/splits.ts';
import { cleanAnswers, type Answers } from '../../../shared/model/trainer.ts';
import { cfg } from '../../lib/docs.ts';
import { EXERCISE_READ_ONLY, exercisePlan, exercisePlanOn } from '../../lib/exercise.ts';
import { planOn } from '../../lib/dated.ts';
import { today } from '../../../shared/model/dates.ts';
import { go } from '../../lib/ui.ts';
import * as A from '../../lib/actions.ts';
import { RadioGrid, RowBtn } from '../../components/ui.tsx';
import { NavBar } from '../../components/NavBar.tsx';
import { daysText, onChooseSplit, SplitChoice, startAnswers } from '../settings/trainer.tsx';

/** The split (or programme) in use today in a few words: "Upper/lower 4", "Your own", or a programme's name. Read
 *  through the dated plan, so a change dated later doesn't show early. */
export function splitName(): string {
  const s = exercisePlanOn(today())?.split;
  if (s) return s.id === 'own' ? 'Your own' : SPLITS[s.id].name;
  return PROGRAMMES[cfg().settings.prog]?.name ?? 'Your own';
}
/** The Programme row's value: "Your own · 4 days" (the workouts a week in effect today). */
export function programmeValue(): string {
  const n = planOn(today()).settings.lifts;
  return `${splitName()} · ${n} ${n === 1 ? 'day' : 'days'}`;
}

export function SplitPage(): ReactNode {
  const { plan, readOnly } = exercisePlan(),
    s = plan?.split,
    lifts = cfg().settings.lifts,
    [a, setA] = useState<Answers>(() => cleanAnswers({ ...startAnswers(), days: Math.min(6, Math.max(2, lifts)) }));
  return (
    <>
      <NavBar title="Your split" />
      {readOnly ? <p className="callout">{EXERCISE_READ_ONLY}</p> : null}
      <section className="sgroup" aria-labelledby="sp-now">
        <h2 className="sect" id="sp-now">
          In use
        </h2>
        <div className="list group">
          <div className="row">
            <span className="lbl">
              <span className="what">{splitName()}</span>
              <small className="num">
                {[
                  `${lifts} ${lifts === 1 ? 'workout' : 'workouts'} a week`,
                  s?.weekdays.length ? daysText(s.weekdays) : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
            </span>
          </div>
          <RowBtn
            title="Your own split"
            value={s?.id === 'own' ? 'Edit' : plan?.own ? 'Saved' : 'Make one'}
            chevron
            opener="page-own"
            onClick={() => go('more', 'own')}
          />
        </div>
        {s && !readOnly ? (
          <div className="f">
            <span aria-hidden="true">Easier week</span>
            <RadioGrid
              label="Easier week"
              className="seg tap"
              items={CADENCES.map((c) => ({ v: c, l: `Every ${c + 1}th` }))}
              value={s.cadence}
              onPick={(c) => A.setGymCadence(c)}
            />
            <small>Fewer sets at the same weights, then build again. A common approach is every 4th week.</small>
          </div>
        ) : null}
      </section>
      <section className="sgroup" aria-labelledby="sp-pick">
        <h2 className="sect" id="sp-pick">
          Choose a split
        </h2>
        <div className="f">
          <span aria-hidden="true">Days a week</span>
          <RadioGrid
            label="Days a week"
            className="seg tap"
            items={[2, 3, 4, 5, 6].map((v) => ({ v, l: String(v) }))}
            value={a.days}
            onPick={(days) => setA(cleanAnswers({ ...a, days }))}
          />
        </div>
      </section>
      {readOnly ? null : <SplitChoice a={a} onChoose={onChooseSplit(a)} />}
      <div className="list group">
        <RowBtn
          title="Personal trainer"
          meta="A few more questions"
          chevron
          opener="page-trainer"
          onClick={() => go('more', 'trainer')}
        />
        <RowBtn title="All programmes" chevron opener="page-programme" onClick={() => go('more', 'programme')} />
      </div>
    </>
  );
}
