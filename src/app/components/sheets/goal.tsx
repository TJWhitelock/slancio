// Running batch 2, #14–#16 (owner 18 Dec, recommended answers): "Train for something". What for, a date or none, your
// longest run in the last 30 days, how long you've been running, which days you could run (never "how many") and the
// long run's day; then the plan shown before it's saved, with the date check (§2.13): when it's short, what it
// reaches and four equal choices, nothing picked; far too short, the plan isn't built for that distance and date.
import { Fragment, type ReactNode, useEffect, useState } from 'react';
import { type CardioPlan, defaultCardio, easyWeeksFor, runWalkStarter } from '../../../shared/model/cardio.ts';
import { expFromPlan, expMeans } from '../../../shared/model/experience.ts';
import {
  aimReason,
  type Choice,
  fromSetUp,
  goalMissing,
  goalOf,
  goalProblem,
  levelIn,
  quickDaysLine,
} from '../../../shared/model/goaldraft.ts';
import { addD, DN, dayFull, fmtD, today } from '../../../shared/model/dates.ts';
import {
  buildGoal,
  byMetre,
  easierWeekNos,
  fitWords,
  fromOnPick,
  type Fourth,
  fourthDays,
  fourthFits,
  fourthMins,
  goalAct,
  goalAmt,
  goalRuns,
  goalStart,
  type RecentTime,
  recentOk,
  recentWords,
  MAX_AHEAD,
  GOAL_WORDS,
  type Goal,
  type GoalDist,
  MIN_FROM,
  RIDE_DISTS,
  ROW_DISTS,
  RUN_DISTS,
  SWIM_DISTS,
} from '../../../shared/model/goalplan.ts';
import * as A from '../../lib/actions.ts';
import { exercisePlan, longestOf, paceNow } from '../../lib/exercise.ts';
import { cfg } from '../../lib/docs.ts';
import { gymDayOptions, splitWord } from '../../../shared/model/gymdays.ts';
import { weekWords } from '../../lib/cardiowords.ts';
import { clearFail, fail } from '../../lib/ui.ts';
import { DateField } from '../pickers.tsx';
import { ChoiceRows, Input, RadioGrid, RowBtn } from '../ui.tsx';
import { DayChip, DayChips } from '../DayChips.tsx';
import { ChangeRow } from '../../views/setup/parts.tsx';
import { SheetPage } from './frame.tsx';

const andList = (xs: readonly string[]): string =>
  xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1) ?? ''}`;

/** A build week of the plan (or its first week), to check the key runs' days against the gym. */
function weeks0(g: Goal | null): string | null {
  if (!g) return null;
  const w = buildGoal(g).weeks;
  return (w.find((x) => x.kind === 'build') ?? w[0])?.monday ?? null;
}

/** The days you could do cardio, exactly as set-up has them (walkthrough C3: every day read Mon, Wed, Fri, Sat once
 *  the gym days were taken off): where a goal plan's sessions go to start with. [] when they weren't given. */
function cardioDaysSet(): number[] {
  return [...(cfg().settings.cardioAvail ?? [])];
}
export function GoalSheet(): ReactNode {
  const t = today(),
    base: CardioPlan = exercisePlan().plan?.cardio ?? { ...defaultCardio(t), own: true },
    cur = base.goal,
    // Review of H2: on the run/walk start under MIN_FROM minutes (rides, swims or rows open the sheet), no run plans.
    noRuns = runWalkStarter(base),
    logged = longestOf(t, cur ? goalAct(cur.dist) : 'run'),
    // Decision 5 (Tom, 1 Jan): a new plan starts from set-up's answers where they say something (about 20 minutes
    // today; running for a year or more), shown as "From your set-up · Change". Logged runs win for the longest run.
    mine = expFromPlan(base, 'run'),
    seed = fromSetUp(mine),
    [aim, setAimRaw] = useState<'further' | 'quicker' | null>(cur ? (cur.aim ?? 'further') : null),
    [setupOpen, setSetupOpen] = useState(false),
    [choice, setChoiceRaw] = useState<Choice | null>(cur?.walk ? 'walk' : null),
    // Review of 6b: a choice tapped on the sheet, not the one the plan being changed came with.
    [picked, setPicked] = useState(false),
    setChoice = (c: Choice): void => {
      setChoiceRaw(c);
      setPicked(true);
    },
    // Any change to the answers clears the choice: it was made for another plan (review #4).
    reset =
      <T,>(set: (v: T) => void) =>
      (v: T): void => {
        set(v);
        setChoiceRaw(null);
      },
    [dist, setDistRaw] = useState<GoalDist | null>(cur?.dist ?? null),
    [dated, setDatedRaw] = useState<'date' | 'none' | null>(cur ? (cur.date ? 'date' : 'none') : null),
    [date, setDateRaw] = useState(cur?.date ?? ''),
    [from, setFromRaw] = useState(cur ? String(cur.from) : logged ? String(logged) : seed.from),
    // Nothing picked for a new plan unless set-up's answers say it (decision 5, reversing L3 of 30 Dec on Tom's call).
    [newer, setNewerRaw] = useState<'newer' | 'longer' | null>(cur ? (cur.newer ? 'newer' : 'longer') : seed.newer),
    // Your week (27 Dec; G5): a new plan's days start from the days you could do cardio, without the gym days.
    [days, setDaysRaw] = useState<number[]>(() => cur?.days ?? cardioDaysSet()),
    // Set-up audit C3 (1 Jan): the long day set-up saved, when it is one of those days ("Long run on" was empty).
    [longDay, setLongDayRaw] = useState<number | null>(
      cur?.longDay ??
        (base.longDay != null && base.longDay >= 0 && cardioDaysSet().includes(base.longDay) ? base.longDay : null),
    ),
    [taper2, setTaper2Raw] = useState<'three' | 'two'>(cur?.taper2 ? 'two' : 'three'),
    // Race plans 6a: the gym days for the plan (B3) and lining up the gym's easier weeks (D1), nothing picked. Changing
    // the plan leaves the gym as it is until a row is picked.
    [gymN, setGymN] = useState<number | null>(null),
    [lineUp, setLineUp] = useState<'yes' | 'no' | null>(cur ? (cur.lineUp ? 'yes' : null) : null),
    // Batch G (running row 20): the fourth easy session, nothing picked until tapped (a plan being changed keeps its
    // answer).
    [fourth, setFourth] = useState<Fourth | null>(cur?.fourth ?? null),
    // 6b: another activity (a run to a ride) asks its own longest session, from its logs; a value typed for the same
    // activity stays (review).
    setDist = reset((d: GoalDist) => {
      setFromRaw(fromOnPick(dist, d, from, cur, (a) => longestOf(t, a)));
      setDistRaw(d);
    }),
    setDated = reset(setDatedRaw),
    setAim = reset(setAimRaw),
    setDate = reset(setDateRaw),
    setFrom = reset(setFromRaw),
    setNewer = reset(setNewerRaw),
    setDays = reset(setDaysRaw),
    setLongDay = reset(setLongDayRaw),
    setTaper2 = reset(setTaper2Raw);
  // 6b: the goal's activity, and its words ("ride", "Long ride on").
  const act = dist ? goalAct(dist) : 'run',
    run = act === 'run',
    noun = { run: 'run', cycle: 'ride', swim: 'swim', row: 'row' }[act],
    answers = {
      aim,
      dist,
      dated,
      date,
      from,
      newer,
      days,
      longDay,
      taper2: taper2 === 'two',
      fourth,
      choice,
      picked,
    },
    made = goalOf(answers, {
      today: t,
      runStart: base.runStart,
      pace: dist === 'marathon' ? paceNow(t) : null,
      cur,
      easyWks: dist ? easyWeeksFor(base, act, goalStart(t, base.runStart, dist)) : 0,
    }),
    { goal, built, short, later, shorter } = made,
    quickWhy = aimReason(act, levelIn(base, act)),
    // From set-up: what it filled in, in one line (the person's own answers, never assumed).
    means = expMeans('run', mine),
    fromSetup = run && !!means && !setupOpen,
    // Each field set-up filled in waits behind "From your set-up · Change" (logged runs win for the longest run); for a
    // plan set up already, its own answers as they stand (walkthrough C3: the returner was asked again).
    hideFrom =
      fromSetup && (cur ? from !== '' && from === String(cur.from) : !logged && seed.from !== '' && from === seed.from),
    hideNewer =
      fromSetup && (cur ? newer === (cur.newer ? 'newer' : 'longer') : seed.newer != null && newer === seed.newer),
    ld = longDay != null && days.includes(longDay) ? longDay : null;
  // What saving builds: the goal with the choice made.
  const final = (): Goal | null => made.final;
  const save = (): void => {
    const missing = [...goalMissing(answers), ...gymMissing];
    if (missing.length) {
      fail(`Choose ${missing.join(', ')}.`);
      return;
    }
    const problem = goalProblem(answers);
    if (problem) {
      fail(problem);
      return;
    }
    const g = final();
    if (!g) {
      fail('Choose one of the options.');
      return;
    }
    const { lineUp: _l, fourth: _f, ...kept } = g,
      pick = gymOpts.find((o) => o.n === gymN) ?? null,
      // Re-review nit: the fourth session only with a day for it, as the row says, with the gym days picked here.
      rest = g.fourth && fourthFree.length ? { ...kept, fourth: g.fourth } : kept;
    A.startGoalPlan(
      { ...base, own: true, goal: lineUp === 'yes' && lined.length ? { ...rest, lineUp: true } : rest },
      pick,
      cur ? 'Plan changed' : 'Plan saved',
    );
  };
  // Race plans 6a, B3: "Gym days during this plan", laid out round the plan's key runs (planKeyDays), before you save.
  const chosen = final() ?? goal,
    keyWeek = weeks0(chosen),
    gymOpts = chosen ? gymDayOptions(cfg(), chosen, t) : [],
    runsLine =
      chosen && keyWeek
        ? goalRuns(chosen, keyWeek)
            .filter((r) => r.kind !== 'race')
            .map((r) => `${DN[r.day]} ${r.kind}`)
            .join(', ')
        : '',
    curSplit = exercisePlan().plan?.split,
    switches = gymOpts.some((o) => o.split !== curSplit?.id),
    // D1: the plan's easier weeks, to line the gym's up with (asked only with a split, and easier weeks to line up).
    lined = chosen && curSplit ? easierWeekNos(chosen) : [],
    // C20: the one Recommended: your split as it is when it fits round the plan, else the most days that fit.
    gymRec =
      gymOpts.find((o) => o.n === 0 && o.fits)?.n ??
      [...gymOpts].filter((o) => o.n && o.fits).sort((a, b) => b.n - a.n)[0]?.n ??
      null;
  // Open point 3: the days the fourth session could take (the days you could do cardio less weights and the runs).
  const fourthFree = chosen
    ? fourthDays(
        chosen,
        cfg().settings.cardioAvail,
        gymOpts.find((o) => o.n === gymN)?.days ?? (cfg().settings.lifts > 0 ? (curSplit?.weekdays ?? []) : []),
      )
    : [];
  // Set-up audit C20 (1 Jan): a new plan's gym questions are answered before it saves (one is Recommended), never left
  // half-answered; a plan being changed keeps its gym as it is until a row is picked.
  const gymAsked = !cur && gymOpts.length > 0,
    lineAsked = !cur && lined.length > 0 && (!short || !!final()),
    gymMissing = [
      gymAsked && gymN == null ? 'the gym days during this plan' : '',
      lineAsked && lineUp == null ? 'whether to line up your gym easier weeks' : '',
    ].filter(Boolean);
  // M7: the error goes once what it asked for is in.
  const settled = !goalMissing(answers).length && !goalProblem(answers) && !gymMissing.length;
  useEffect(() => {
    if (settled) clearFail();
  }, [settled]);
  const weeks = (() => {
    const g = final() ?? goal;
    return g ? buildGoal(g).weeks : [];
  })();
  return (
    <SheetPage title="Train for something" cancel save={{ l: 'Save', on: save }}>
      {/* 6b (mockup 10, Recommended): one grouped "What for" list, nothing picked. */}
      <div className="f whatfor">
        <span aria-hidden="true">What for</span>
        {noRuns ? (
          <small className="fhint">{`Run events open once your run/walk sessions reach a run of ${MIN_FROM} minutes.`}</small>
        ) : null}
        <ChoiceRows label="What for" className="group">
          {(
            [
              ['Run', RUN_DISTS],
              ['Ride', RIDE_DISTS],
              ['Pool swim', SWIM_DISTS],
              ['Row', ROW_DISTS],
            ] as const
          )
            .filter(([head]) => !(noRuns && head === 'Run'))
            .map(([head, list]) => (
              <Fragment key={head}>
                <p className="over m0 wfhead" aria-hidden="true">
                  {head}
                </p>
                {list.map((d) => (
                  <RowBtn key={d} title={GOAL_WORDS[d]} checked={dist === d} onClick={() => setDist(d)} />
                ))}
              </Fragment>
            ))}
        </ChoiceRows>
      </div>
      {/* Cardio goal build (Tom, 1 Jan): Go further, a finish plan, or Get quicker, a harder session most weeks (no
          target time). Get quicker needs Some or Lots in that activity: greyed with the reason. */}
      <div className="f segbox" data-q="goal-aim">
        <span aria-hidden="true">Your goal</span>
        <RadioGrid
          label="Your goal"
          items={[
            { v: 'further' as const, l: 'Go further' },
            {
              v: 'quicker' as const,
              l: 'Get quicker',
              off: !!quickWhy,
              ...(quickWhy ? { aria: `Get quicker: ${quickWhy}` } : {}),
            },
          ]}
          value={aim === 'quicker' && quickWhy ? null : aim}
          onPick={setAim}
        />
        {quickWhy ? <small className="fhint">{`Get quicker: ${quickWhy}`}</small> : null}
        {aim === 'quicker' && !quickWhy && days.length < 3 ? (
          <small className="fhint">{quickDaysLine(act)}</small>
        ) : null}
      </div>
      <div className="f segbox">
        <span aria-hidden="true">{run ? 'Race day' : 'Event day'}</span>
        <RadioGrid
          label={run ? 'Race day' : 'Event day'}
          items={[
            { v: 'date' as const, l: 'On a date' },
            { v: 'none' as const, l: 'No date' },
          ]}
          value={dated}
          onPick={setDated}
        />
      </div>
      {dated === 'date' ? (
        <DateField label="The date" value={date} onChange={setDate} min={t} max={addD(t, MAX_AHEAD)} />
      ) : null}
      {dated === 'none' ? <small className="fhint">The plan builds to the distance, then holds there.</small> : null}
      {hideFrom || hideNewer ? (
        // Decision 5 (Tom, 1 Jan): what set-up's answers filled in, with Change to see or change it.
        <div className="list group" data-q="goal-setup">
          <ChangeRow
            what="From your set-up"
            line={[
              means?.name ?? '',
              hideFrom ? (cur ? `longest ${from} min` : 'about 20 minutes today') : '',
              hideNewer ? (newer === 'longer' ? 'running 6 months or more' : 'running under 6 months') : '',
            ]
              .filter(Boolean)
              .join(' · ')}
            open={() => setSetupOpen(true)}
          />
        </div>
      ) : null}
      {hideFrom ? null : (
        <Input
          type="number"
          label={
            byMetre(act)
              ? `Longest ${noun} without stopping, last 30 days (metres)`
              : `Your longest ${noun} in the last 30 days, in minutes`
          }
          value={from}
          onChange={setFrom}
          mode="numeric"
          step={byMetre(act) ? '50' : '5'}
        />
      )}
      {logged && !cur && run && !hideFrom ? <small className="fhint">From your runs.</small> : null}
      {run && !hideNewer ? (
        <div className="f segbox">
          <span aria-hidden="true">How long you’ve been running</span>
          <RadioGrid
            label="How long you’ve been running"
            items={[
              { v: 'newer' as const, l: 'Under 6 months' },
              { v: 'longer' as const, l: '6 months or more' },
            ]}
            value={newer}
            onPick={setNewer}
          />
        </div>
      ) : null}
      {/* One weekday control (walkthrough F6 leftover): the round letters. */}
      <div className="f">
        <span aria-hidden="true">{`Days you could ${noun}`}</span>
        <DayChips
          label={`Days you could ${noun}`}
          value={days}
          onTap={(d, on) => setDays(on ? days.filter((x) => x !== d) : [...days, d])}
        />
      </div>
      {days.length ? (
        <div className="f">
          <span aria-hidden="true">{`Long ${noun} on`}</span>
          <DayChip
            label={`Long ${noun} on`}
            off={new Set([0, 1, 2, 3, 4, 5, 6].filter((d) => !days.includes(d)))}
            value={ld}
            onPick={(d) => setLongDay(d as number)}
          />
          {/* Persona round 2, item 11: why some days aren't there. */}
          {days.length < 7 ? <small className="fhint">{`Only days you could ${noun} are offered.`}</small> : null}
        </div>
      ) : null}
      {dist === 'marathon' ? (
        <div className="f segbox">
          <span aria-hidden="true">Easing off before the day</span>
          <RadioGrid
            label="Easing off before the day"
            items={[
              { v: 'three' as const, l: 'Three weeks' },
              { v: 'two' as const, l: 'Two weeks' },
            ]}
            value={taper2}
            onPick={setTaper2}
          />
        </div>
      ) : null}
      {gymOpts.length ? (
        <section className="sgroup" aria-labelledby="goal-gym">
          <h2 className="sect" id="goal-gym">
            Gym days during this plan
          </h2>
          {runsLine ? (
            <small>{`${{ run: 'Runs', cycle: 'Rides', swim: 'Swims', row: 'Rows' }[act]}: ${runsLine}.`}</small>
          ) : null}
          <ChoiceRows label="Gym days during this plan">
            {gymOpts.map((o) => (
              <RowBtn
                key={o.n}
                title={`${o.n ? `${o.n} ${o.n === 1 ? 'day' : 'days'}` : `Keep my split (${o.days.length} days)`}${o.n === gymRec ? ' (Recommended)' : ''}`}
                meta={
                  <>
                    <span className="gymdays">{o.meta}</span>
                    <span className="gymline">{o.line}</span>
                  </>
                }
                label={`${o.n ? `${o.n} ${o.n === 1 ? 'day' : 'days'}` : 'Keep my split'}${o.n === gymRec ? ' (Recommended)' : ''}: ${o.meta}. ${o.line}`}
                checked={gymN === o.n}
                onClick={() => setGymN(o.n)}
              />
            ))}
          </ChoiceRows>
          {switches && curSplit ? (
            <small className="foot">{`With 1 or 2 days the plan uses full-body workouts. ${splitWord(curSplit.id)} is offered back when the plan ends.`}</small>
          ) : null}
        </section>
      ) : null}
      {chosen && fourthFits(chosen) && !fourthFree.length ? (
        // Open point 3: no day for it, said instead of offering it.
        <div className="f fourth" data-q="goal-fourth">
          <small className="fhint">
            A fourth easy session would fit this plan, but every day you could do cardio has a run or weights.
          </small>
        </div>
      ) : chosen && fourthFits(chosen) ? (
        // Batch G (running row 20; the cross-training research, change 5): equal choices, none picked.
        <div className="f fourth" data-q="goal-fourth">
          <span className="flab" id="goal-fourth">
            A fourth easy session fits here: a run, or a ride, swim or row.
          </span>
          <div className="chips tap" role="group" aria-labelledby="goal-fourth">
            {(
              [
                ['run', 'Run'],
                ['cycle', 'Ride'],
                ['swim', 'Swim'],
                ['row', 'Row'],
                ['none', 'No fourth session'],
              ] as const
            ).map(([v, l]) => (
              <button
                key={v}
                type="button"
                className={`chip${fourth === v ? ' on' : ''}`}
                aria-pressed={fourth === v}
                onClick={() => setFourth(fourth === v ? null : v)}
              >
                {fourth === v ? <span aria-hidden="true">✓ </span> : null}
                {l}
              </button>
            ))}
          </div>
          <small className="fhint">{`Easy effort, about ${fourthMins(chosen)} min, in the weeks the long run passes two hours.`}</small>
        </div>
      ) : null}
      {goal && built ? (
        <section className="sgroup" aria-labelledby="goal-plan">
          <h2 className="sect" id="goal-plan">
            Your plan
          </h2>
          {fitWords(goal, built) ? <p className="m0">{fitWords(goal, built)}</p> : null}
          {built.fit === 'far' && !later && !shorter ? (
            <p className="m0">Choose a date further off, or a shorter goal.</p>
          ) : null}
          {short ? (
            <ChoiceRows label="Choose one">
              {later ? (
                <RowBtn
                  title={`A later date: ${fmtD(later)}`}
                  checked={choice === 'later'}
                  onClick={() => setChoice('later')}
                />
              ) : null}
              {shorter ? (
                <RowBtn
                  title={`${GOAL_WORDS[shorter]} on the same date`}
                  checked={choice === 'shorter'}
                  onClick={() => setChoice('shorter')}
                />
              ) : null}
              {built.fit === 'short' ? (
                <>
                  {run ? (
                    <RowBtn
                      title="Finish with planned walk breaks"
                      meta="Long runs as run 9 minutes, walk 1"
                      checked={choice === 'walk'}
                      onClick={() => setChoice('walk')}
                    />
                  ) : null}
                  <RowBtn
                    title="Keep the date and the distance"
                    meta={`Your longest ${noun} reaches ${goalAmt(goal, built.reach)}`}
                    checked={choice === 'keep'}
                    onClick={() => setChoice('keep')}
                  />
                </>
              ) : null}
            </ChoiceRows>
          ) : null}
          {weeks.length && (!short || final()) ? (
            // biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none
            <ul className="rows group goalweeks" role="list">
              {weeks.map((w) => (
                <li key={w.monday} className="row">
                  <span className="lbl">
                    <span className="what">{`Week ${w.no} · ${fmtD(w.monday)}`}</span>
                    <small>{weekWords(w, final() ?? goal ?? undefined)}</small>
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          {lined.length && (!short || final()) ? (
            <div className="f">
              <span aria-hidden="true">Line up your gym easier weeks with the plan’s?</span>
              <small>{`Gym easier weeks would fall in ${lined.length === 1 ? 'week' : 'weeks'} ${andList(lined.map(String))}, the same as the ${noun}s.`}</small>
              <RadioGrid
                label="Line up your gym easier weeks with the plan’s?"
                items={[
                  { v: 'yes' as const, l: 'Yes (Recommended)' },
                  { v: 'no' as const, l: 'No' },
                ]}
                value={lineUp}
                onPick={setLineUp}
              />
            </div>
          ) : null}
          <small className="foot">
            {`Long ${noun}s step up by about ${act === 'cycle' ? 'a fifth' : 'a tenth'}, with an easier week after every four. ${{ run: 'Runs', cycle: 'Rides', swim: 'Swims', row: 'Rows' }[act]} on ${days.map((d) => dayFull(d)).join(', ')}.`}
          </small>
        </section>
      ) : null}
    </SheetPage>
  );
}

/**
 * Race plans 6b, F3 (mockup 6, Recommended): "Add a recent time", from a 10k or half plan's page. The distance, the
 * time in minutes and when; it reads back one "about" line for the plan's distance, never compared with anything (the
 * course question was cut, owner 22 Dec: it changed no figure). Nothing is set until Save.
 */
export function RecentSheet(): ReactNode {
  const t = today(),
    p = exercisePlan().plan?.cardio,
    g = p?.goal,
    cur = g?.recent,
    [d, setD] = useState<RecentTime['d']>(cur?.d ?? (g?.dist === 'half' ? '10k' : '5k')),
    [mins, setMins] = useState(cur ? String(cur.mins) : ''),
    [on, setOn] = useState(cur?.on ?? t);
  if (!p || !g || !recentOk(g)) return null;
  const m = Number(mins),
    ok = mins.trim() !== '' && Number.isInteger(m) && m >= 10 && m <= 300,
    r: RecentTime | null = ok ? { d, mins: m, on } : null;
  return (
    <SheetPage
      title="Add a recent time"
      cancel
      save={{
        l: 'Save',
        on: () => {
          if (!r) {
            fail('Enter the time in whole minutes, from 10 to 300.');
            return;
          }
          A.saveCardioPlan({ ...p, goal: { ...g, recent: r } }, 'Recent time saved');
        },
      }}
    >
      <div className="f">
        <span aria-hidden="true">Distance</span>
        <RadioGrid
          label="Distance"
          items={[
            { v: '5k' as const, l: '5k' },
            { v: '10k' as const, l: '10k' },
            { v: 'half' as const, l: 'Half' },
          ]}
          value={d}
          onPick={setD}
        />
      </div>
      <Input type="number" label="Time in minutes" value={mins} onChange={setMins} mode="numeric" step="1" />
      <DateField label="When" value={on} onChange={setOn} max={t} min={addD(t, -365)} />
      {r ? <p className="callout m0 recentline">{recentWords(r, g.dist)}</p> : null}
    </SheetPage>
  );
}
