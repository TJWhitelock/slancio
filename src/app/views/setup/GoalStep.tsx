// "Your cardio goal" (Tom, 1 Jan, decision 4; mockups 06–09 and 16): General fitness, Go further or Get quicker,
// nothing picked; then the distance, when, the longest session lately and (a half or marathon) how long you've been
// running, each asked only where set-up hasn't already answered it; and the plan it builds, in a few words. The goal
// is built as the Train for something sheet builds one (goaldraft.ts).
import type { ReactNode } from 'react';
import { addD, today } from '../../../shared/model/dates.ts';
import { expOf } from '../../../shared/model/experience.ts';
import {
  type Built,
  GOAL_WORDS,
  type Goal,
  goalAct,
  type GoalDist,
  MAX_AHEAD,
} from '../../../shared/model/goalplan.ts';
import { quickDaysLine, STARTER_WHY } from '../../../shared/model/goaldraft.ts';
import * as F from '../../lib/flow.ts';
import { longestOf } from '../../lib/exercise.ts';
import { DateField } from '../../components/pickers.tsx';
import { ChoiceRows, Input, RadioGrid, RowBtn } from '../../components/ui.tsx';

type SetEx = (d: F.ExDraft) => void;
const DISTS: Record<'run' | 'cycle' | 'swim' | 'row', { head: string; list: readonly GoalDist[] }> = {
  run: { head: 'Run', list: ['5k', '10k', 'half', 'marathon'] },
  cycle: { head: 'Ride', list: ['ride50', 'ride100', 'ride160'] },
  swim: { head: 'Pool swim', list: ['swim1500', 'swim3800'] },
  row: { head: 'Row', list: ['row2000'] },
};
const NOUNS = { run: 'runs', cycle: 'rides', swim: 'swims', row: 'rows' } as const;
const NOUN = { run: 'run', cycle: 'ride', swim: 'swim', row: 'row' } as const;

export function GoalStep({ d, set }: { d: F.ExDraft; set: SetEx }): ReactNode {
  const g = d.cardioGoal ?? F.NO_GOAL_DRAFT,
    sports = F.sportsPicked(d),
    starter = F.goalStarter(d),
    act = F.goalActOf(d),
    // Get quicker: open when any activity picked has a regular level (greyed with the reason otherwise); with a
    // distance picked, that activity's.
    quickFor = act ?? sports.find((a) => !F.quickReason(d, a)) ?? sports[0] ?? 'run',
    quickWhy = starter && quickFor === 'run' ? STARTER_WHY : F.quickReason(d, quickFor),
    distGoal = g.aim === 'further' || g.aim === 'quicker',
    t = today(),
    made = act ? F.goalMadeOf(d) : null,
    logged = act ? longestOf(t, act) : null;
  const AIMS = [
    {
      v: 'fitness' as const,
      l: 'General fitness',
      meta: 'A steady cardio week that builds slowly, with easier weeks.',
    },
    { v: 'further' as const, l: 'Go further', meta: 'Build up to a distance: a 10k, a half marathon, a 100 km ride.' },
    {
      v: 'quicker' as const,
      l: 'Get quicker',
      meta: quickWhy ?? 'Get quicker over a distance. Adds a harder session most weeks, no target time.',
    },
  ];
  return (
    <>
      <ChoiceRows label="What’s your goal?" className="group">
        {AIMS.map((x) => (
          <RowBtn
            key={x.v}
            title={x.l}
            meta={x.meta}
            checked={g.aim === x.v}
            circle
            disabled={x.v === 'quicker' && !!quickWhy}
            onClick={() => set(F.setGoal(d, { aim: x.v }))}
          />
        ))}
      </ChoiceRows>
      {distGoal ? (
        <div className="f" data-q="goal-dist">
          <span className="flab" id="goal-dist">
            At what distance?
          </span>
          {starter && sports.includes('run') ? (
            <small className="fhint">{`Run distances: ${STARTER_WHY.charAt(0).toLowerCase()}${STARTER_WHY.slice(1)}`}</small>
          ) : null}
          <div className="chips tap goaldists" role="group" aria-labelledby="goal-dist">
            {starter && sports.includes('run') ? (
              <Chip on={g.dist === 'run30'} onClick={() => set(F.setGoal(d, { dist: 'run30' }))}>
                30 minutes without stopping
              </Chip>
            ) : null}
            {(['run', 'cycle', 'swim', 'row'] as const)
              .filter((a) => sports.includes(a))
              .map((a) => (
                <span key={a} className="goalgroup">
                  <span className="grouplab" aria-hidden="true">
                    {DISTS[a].head}
                  </span>
                  {DISTS[a].list.map((x) => {
                    const off = a === 'run' && starter;
                    return (
                      <Chip
                        key={x}
                        on={g.dist === x}
                        off={off}
                        label={`${GOAL_WORDS[x]}${off ? `: ${STARTER_WHY}` : ''}`}
                        onClick={() => (off ? undefined : set(F.setGoal(d, { dist: x })))}
                      >
                        {GOAL_WORDS[x].replace(/ (ride|swim|row)$/, '')}
                      </Chip>
                    );
                  })}
                </span>
              ))}
          </div>
        </div>
      ) : null}
      {g.dist === 'run30' && distGoal ? (
        <small className="fhint">Your run/walk stages build to 30 minutes without stopping.</small>
      ) : null}
      {act ? (
        <>
          <div className="f segbox" data-q="goal-when">
            <span aria-hidden="true">When?</span>
            <RadioGrid
              label="When?"
              items={[
                { v: 'date' as const, l: 'On a date' },
                { v: 'none' as const, l: 'No date' },
              ]}
              value={g.dated}
              onPick={(dated) => set(F.setGoal(d, { dated }))}
            />
          </div>
          {g.dated === 'date' ? (
            <DateField
              label={act === 'run' ? 'Race day' : 'Event day'}
              value={g.date}
              onChange={(date) => set(F.setGoal(d, { date }))}
              min={t}
              max={addD(t, MAX_AHEAD)}
            />
          ) : null}
          {g.dated === 'none' ? (
            <small className="fhint">The plan builds to the distance, then holds there.</small>
          ) : null}
          {F.goalFromAsked(d) ? (
            <div data-q="goal-from">
              <Input
                type="number"
                label={F.goalFromLabel(d)}
                value={F.goalAnswersOf(d).from}
                onChange={(from) => set(F.setGoal(d, { from }))}
                mode="numeric"
                step={act === 'swim' || act === 'row' ? '50' : '5'}
              />
              {logged && !g.from ? <small className="fhint">From your logs.</small> : null}
            </div>
          ) : act === 'run' && expOf('run', d.cardioExp?.run).today === '20' ? (
            <small className="fhint">Your longest run: about 20 minutes, from your answer on the Cardio page.</small>
          ) : null}
          {F.goalNewerAsked(d) ? (
            <div className="f segbox" data-q="goal-newer">
              <span aria-hidden="true">Running for</span>
              <RadioGrid
                label="Running for"
                items={[
                  { v: 'newer' as const, l: 'Under 6 months' },
                  { v: 'longer' as const, l: '6 months or more' },
                ]}
                value={g.newer}
                onPick={(newer) => set(F.setGoal(d, { newer }))}
              />
            </div>
          ) : null}
          {g.aim === 'quicker' && F.cardioAvailOf(d).length > 0 && F.cardioAvailOf(d).length < 3 ? (
            <small className="fhint">{quickDaysLine(act)}</small>
          ) : null}
          {made?.goal && made.built ? <PlanBox goal={made.final ?? made.goal} built={made.built} /> : null}
        </>
      ) : null}
    </>
  );
}
/** A chip that can be greyed with its reason (read as its name). */
function Chip(p: { on: boolean; off?: boolean; label?: string; onClick: () => void; children: ReactNode }): ReactNode {
  return (
    <button
      type="button"
      className={`chip${p.on ? ' on' : ''}${p.off ? ' off' : ''}`}
      aria-pressed={p.on}
      {...(p.off ? { 'aria-disabled': true } : {})}
      {...(p.label ? { 'aria-label': p.label } : {})}
      onClick={p.onClick}
    >
      {p.on ? <span aria-hidden="true">✓ </span> : null}
      {p.children}
    </button>
  );
}
/** "Your plan" in a few words (mockup 16): how many weeks, the easy weeks first, and from which week a harder session
 *  comes, all from the plan as built. */
export function PlanBox({ goal, built }: { goal: Goal; built: Built }): ReactNode {
  const act = goalAct(goal.dist),
    weeks = built.weeks.filter((w) => w.kind !== 'after'),
    firstHard = weeks.find((w) => w.hard)?.no ?? null,
    head = goal.date
      ? `${weeks.length} weeks to your ${GOAL_WORDS[goal.dist].toLowerCase()}`
      : `Builds to ${GOAL_WORDS[goal.dist].toLowerCase()}, then holds there`,
    from = act === 'swim' || act === 'row' ? `${goal.from} m` : `${goal.from} minutes`,
    lines =
      goal.aim === 'quicker'
        ? firstHard
          ? [
              firstHard > 1 ? `Weeks 1–${firstHard - 1}: easy ${NOUNS[act]} only, building from ${from}.` : '',
              `From week ${firstHard}: one harder ${NOUN[act]} most weeks, the long ${NOUN[act]} building. Easier week every fourth.`,
            ]
          : [
              `No harder ${NOUN[act]} in this plan: ${quickDaysLine(act).charAt(0).toLowerCase()}${quickDaysLine(act).slice(1)}`,
            ]
        : [
            `Easy ${NOUNS[act]}, the long ${NOUN[act]} building from ${from}, an easier week every fourth. No harder ${NOUNS[act]}.`,
          ];
  return (
    <div className="ssbox goalplan" role="status">
      <p className="over m0">Your plan</p>
      <p className="ssname m0">{head}</p>
      {lines.filter(Boolean).map((l) => (
        <p key={l} className="m0">
          {l}
        </p>
      ))}
    </div>
  );
}
