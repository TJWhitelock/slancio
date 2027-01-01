// Settings, Phase L2: the pages behind the area groups' rows (Weight training, Cardio and classes, Diet; Plans and exams
// is in plans.tsx, Phase L5), and the values the hub's rows show. Each page gathers what was spread over Targets and dates, Workouts and the
// rest, so nothing moved out of reach: those pages are still there, opened from here.
import type { ReactNode } from 'react';
import { exerciseOf } from '../../../shared/model/exerciseplan.ts';
import { cfg } from '../../lib/docs.ts';
import { fmtDist } from '../../lib/units.ts';
import { studyPlans } from '../../lib/studyplans.ts';
import { go, openSheet } from '../../lib/ui.ts';
import { goalFits } from '../../lib/flow.ts';
import { GOAL_WORDS, goalAct } from '../../../shared/model/goalplan.ts';
import { goalWeekNow } from '../../lib/exercise.ts';
import { fmtD } from '../../../shared/model/dates.ts';
import * as A from '../../lib/actions.ts';
import { shownAct } from '../../lib/changes/setup.ts';
import { RowBtn } from '../../components/ui.tsx';
import { NavBar } from '../../components/NavBar.tsx';
import { Group } from './parts.tsx';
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
/** The cardio plan and the class: "Running, 3 a week", "Pilates, 1 a week", both shortened, or "None". */
export function cardioValue(): string {
  const s = cfg().settings,
    cardio = exerciseOf(cfg()).plan?.cardio,
    run = cardio ? ACTS.find((x) => x.v === shownAct(cardio.acts))?.n : '',
    cls = s.pilates ? s.className : '',
    // Set-up audit W2 (1 Jan): a goal plan says its own week's count, as Today has it (it said "Running, 1 a week").
    gw = goalWeekNow();
  // Set-up audit F3 (1 Jan): walks alone (your own week with no run, ride, swim or row) are walking, not running.
  const walks = (cardio?.extra ?? []).filter((x) => x.act === 'walk').reduce((n, x) => n + x.days.length, 0);
  if (cardio?.own && !cardio.goal && walks && !cardio.fixed.some((x) => x.act !== 'class')) {
    const one = `Walking, ${walks} a week`;
    return cls ? `${one} · ${cls}` : one;
  }
  if (cardio?.goal && gw) {
    const one = `${ACTS.find((x) => x.v === goalAct(cardio.goal?.dist ?? '5k'))?.n ?? run}, ${gw.n} a week`;
    return cls ? `${one} · ${cls}` : one;
  }
  // Batch G: several activities, each with its count ("Cycle 2, Swim 1, Row 1 a week"), the class after it.
  // Only counts that were saved: a plan with one count says its one count (re-review S4: the real one).
  const per = cardio && !cardio.own && !cardio.goal ? (cardio.per ?? null) : null,
    many = cardio && !cardio.own && !cardio.goal ? ACTS.filter((x) => cardio.acts.includes(x.v)) : [];
  if (!per && many.length > 1 && cardio) {
    const one = `${many.map((x) => x.l).join(', ')}: ${Math.max(1, cardio.perWeek - cardio.fixed.length)} a week`;
    return cls ? `${one} · ${cls}` : one;
  }
  if (per) {
    const each = `${ACTS.filter((x) => per[x.v] != null)
      .map((x) => `${x.l} ${per[x.v]}`)
      .join(', ')} a week`;
    return cls ? `${each} · ${cls}` : each;
  }
  if (run && cls) return `${run} · ${cls}`;
  if (run && cardio) return `${run}, ${cardio.perWeek} a week`;
  return cls ? `${cls}, ${s.pilates} a week` : 'None';
}
/** "2 plans". */
export const plansValue = (): string => {
  const n = studyPlans().length;
  return `${n} ${n === 1 ? 'plan' : 'plans'}`;
};
/** A row that opens another page. */
function Go({ k, title, value, meta }: { k: string; title: string; value?: string; meta?: string }): ReactNode {
  return <RowBtn title={title} value={value} meta={meta} chevron opener={`page-${k}`} onClick={() => go('more', k)} />;
}

/** Cardio extras (running list #30): the routes saved when logging, each with Remove (Undo). Only when there are some. */
function Routes(): ReactNode {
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
/** Exercise → Cardio and classes: the cardio plan (its page, Phase L4), the class, and the saved routes. Cardio
 *  sessions a week and what you like are Exercise's set-up's (Settings › Exercise › Cardio, Your week 27 Dec). */
export function Cardio(): ReactNode {
  const cardio = exerciseOf(cfg()).plan?.cardio;
  return (
    <>
      <NavBar title="Cardio and classes" />
      <section className="sgroup" aria-labelledby="cd-h">
        <h2 className="over" id="cd-h">
          Cardio plan
        </h2>
        <div className="list group">
          <Go k="cardioplan" title="Cardio plan" value={cardio ? planTitle(cardio) : 'None'} />
          <GoalRow />
        </div>
      </section>
      <Group id="cd-cls" title="Classes">
        <ClassNameRow />
        <NumRow k="pilates" />
      </Group>
      <Routes />
    </>
  );
}
