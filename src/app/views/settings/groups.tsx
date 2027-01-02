// Settings, Phase L2: the pages behind the area groups' rows (Weight training, Cardio and classes, Diet; Plans and exams
// is in plans.tsx, Phase L5), and the values the hub's rows show. Each page gathers what was spread over Targets and dates, Workouts and the
// rest, so nothing moved out of reach: those pages are still there, opened from here.
import type { ReactNode } from 'react';
import { exerciseOf } from '../../../shared/model/exerciseplan.ts';
import { cfg } from '../../lib/docs.ts';
import { fmtDist } from '../../lib/units.ts';
import { studyPlans } from '../../lib/studyplans.ts';
import { openSheet } from '../../lib/ui.ts';
import { cardioWords, goalFits } from '../../lib/flow.ts';
import { GOAL_WORDS } from '../../../shared/model/goalplan.ts';
import { fmtD } from '../../../shared/model/dates.ts';
import * as A from '../../lib/actions.ts';
import { RowBtn } from '../../components/ui.tsx';

/* ----- the hub's values: short, and only what is true now ----- */
/** "3 days": the workouts a week. */
/** The cardio in one line (flow.ts cardioWords: "Swim · 2 a week, plus Club swim Thu"), or "None". */
export function cardioValue(): string {
  const s = cfg().settings;
  // One story with the Cardio row and Your first week (walkthrough C15).
  const words = cardioWords(),
    cls = s.pilates ? s.className : '';
  if (words) return cls ? `${words} · ${cls}` : words;
  return cls ? `${cls}, ${s.pilates} a week` : 'None';
}
/** "2 plans". */
export const plansValue = (): string => {
  const n = studyPlans().length;
  return `${n} ${n === 1 ? 'subject' : 'subjects'}`;
};

/** Cardio extras (running list #30): the routes saved when logging, each with Remove (Undo). Only when there are some. */
export function Routes(): ReactNode {
  const routes = cfg().settings.routes ?? [];
  if (!routes.length) return null;
  return (
    <section className="sgroup" aria-labelledby="cd-routes">
      <h2 className="over" id="cd-routes">
        Saved routes
      </h2>
      {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
      <ul className="rows group" role="list">
        {routes.map((r) => (
          <li key={r.n} className="row">
            <span className="lbl">
              <span className="what">{r.n}</span>
              <small>{fmtDist(r.km)}</small>
            </span>
            <button
              type="button"
              className="btn text sm bad"
              aria-label={`Remove ${r.n}`}
              onClick={() => A.removeRoute(r.n)}
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Train for something from Settings (persona round 2, item 6): "Training for 10k · Sat 17 Apr" with a goal, else
 *  "Train for something"; the goal sheet either way. Only where the cardio plan can take a goal (goalFits). */
export function GoalRow(): ReactNode {
  if (!goalFits()) return null;
  const g = exerciseOf(cfg()).plan?.cardio?.goal;
  return (
    <RowBtn
      title={g ? 'Training for' : 'Train for something'}
      meta={g ? [GOAL_WORDS[g.dist], g.date ? fmtD(g.date) : 'no date'].join(' · ') : undefined}
      chevron
      haspopup
      onClick={() => openSheet({ k: 'goal' })}
    />
  );
}
