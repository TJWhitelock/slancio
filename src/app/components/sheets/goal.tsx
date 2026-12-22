// Running batch 2, #14–#16 (owner 18 Dec, recommended answers): "Train for something". What for, a date or none, your
// longest run in the last 30 days, how long you've been running, which days you can run (never "how many") and the
// long run's day; then the plan shown before it's saved, with the date check (§2.13): when it's short, what it
// reaches and four equal choices, nothing picked; far too short, the plan isn't built for that distance and date.
import { type ReactNode, useState } from 'react';
import { type CardioPlan, defaultCardio } from '../../../shared/model/cardio.ts';
import { addD, DN, dayFull, fmtD, today, wkStart } from '../../../shared/model/dates.ts';
import {
  buildGoal,
  easierWeekNos,
  fitWords,
  goalHm,
  goalRuns,
  goalStart,
  goalTop,
  laterFit,
  type RecentTime,
  recentOk,
  recentWords,
  runningFor,
  MAX_AHEAD,
  GOAL_DISTS,
  GOAL_WORDS,
  type Goal,
  type GoalDist,
  MIN_FROM,
  MIN_RUNS,
  shorterFit,
} from '../../../shared/model/goalplan.ts';
import * as A from '../../lib/actions.ts';
import { exercisePlan, paceNow, runsNow } from '../../lib/exercise.ts';
import { cfg } from '../../lib/docs.ts';
import { gymDayOptions, splitWord } from '../../../shared/model/gymdays.ts';
import { weekWords } from '../../lib/cardiowords.ts';
import { fail } from '../../lib/ui.ts';
import { DateField } from '../pickers.tsx';
import { ChoiceRows, Input, RadioGrid, RowBtn } from '../ui.tsx';
import { DayPicker } from '../../views/onboarding/fields.tsx';
import { SheetPage } from './frame.tsx';

type Choice = 'later' | 'shorter' | 'walk' | 'keep';
const andList = (xs: readonly string[]): string =>
  xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1) ?? ''}`;
const hm = goalHm;

/** A build week of the plan (or its first week), to check the key runs' days against the gym. */
function weeks0(g: Goal | null): string | null {
  if (!g) return null;
  const w = buildGoal(g).weeks;
  return (w.find((x) => x.kind === 'build') ?? w[0])?.monday ?? null;
}

export function GoalSheet(): ReactNode {
  const t = today(),
    base: CardioPlan = exercisePlan().plan?.cardio ?? { ...defaultCardio(t), own: true },
    cur = base.goal,
    logged = runsNow(t).longest,
    [choice, setChoice] = useState<Choice | null>(cur?.walk ? 'walk' : null),
    // Any change to the answers clears the choice: it was made for another plan (review #4).
    reset =
      <T,>(set: (v: T) => void) =>
      (v: T): void => {
        set(v);
        setChoice(null);
      },
    [dist, setDistRaw] = useState<GoalDist | null>(cur?.dist ?? null),
    [dated, setDatedRaw] = useState<'date' | 'none' | null>(cur ? (cur.date ? 'date' : 'none') : null),
    [date, setDateRaw] = useState(cur?.date ?? ''),
    [from, setFromRaw] = useState(cur ? String(cur.from) : logged ? String(logged) : ''),
    // F4: filled from the set-up's running level when there's no plan yet.
    [newer, setNewerRaw] = useState<'newer' | 'longer' | null>(
      cur ? (cur.newer ? 'newer' : 'longer') : runningFor(base.runLevel, base.runFrom, t),
    ),
    [days, setDaysRaw] = useState<number[]>(cur?.days ?? []),
    [longDay, setLongDayRaw] = useState<number | null>(cur?.longDay ?? null),
    [taper2, setTaper2Raw] = useState<'three' | 'two'>(cur?.taper2 ? 'two' : 'three'),
    // Race plans 6a: the gym days for the plan (B3) and lining up the gym's easier weeks (D1), nothing picked. Changing
    // the plan leaves the gym as it is until a row is picked.
    [gymN, setGymN] = useState<number | null>(null),
    [lineUp, setLineUp] = useState<'yes' | 'no' | null>(cur ? (cur.lineUp ? 'yes' : null) : null),
    setDist = reset(setDistRaw),
    setDated = reset(setDatedRaw),
    setDate = reset(setDateRaw),
    setFrom = reset(setFromRaw),
    setNewer = reset(setNewerRaw),
    setDays = reset(setDaysRaw),
    setLongDay = reset(setLongDayRaw),
    setTaper2 = reset(setTaper2Raw);
  const top = dist ? goalTop(cur, dist, dist === 'marathon' ? paceNow(t) : null) : undefined;
  const mins = Number(from),
    fromOk = from.trim() !== '' && Number.isFinite(mins) && mins >= MIN_FROM && mins <= 240,
    ld = longDay != null && days.includes(longDay) ? longDay : null,
    ready = dist && dated && (dated === 'none' || date) && fromOk && newer != null && ld != null,
    goal: Goal | null = ready
      ? {
          dist,
          ...(dated === 'date' ? { date } : {}),
          days: [...days].sort((a, b) => a - b),
          longDay: ld,
          from: Math.round(mins),
          // F4: built from this week, or from the week running starts while it waits ("Start running in two weeks").
          start: goalStart(t, base.runStart),
          ...(newer === 'newer' ? { newer: true as const } : {}),
          ...(dist === 'marathon' && taper2 === 'two' ? { taper2: true as const } : {}),
          // F1 (owner Q2): a new marathon plan's long run, 210 minutes or about 32 km at your pace; one being changed
          // keeps its own.
          ...(top ? { top } : {}),
          ...(cur?.pickups ? { pickups: true as const } : {}),
          // Kept from the plan being changed: its gym days, leg exercises for after the race and lighter weeks.
          ...(cur?.gym ? { gym: cur.gym } : {}),
          ...(cur?.later ? { later: [...cur.later] } : {}),
          ...(cur?.lighter ? { lighter: { ...cur.lighter } } : {}),
        }
      : null,
    built = goal ? buildGoal(goal) : null,
    short = built?.fit === 'short' || built?.fit === 'far',
    later = goal && short ? laterFit(goal) : null,
    shorter = goal && short ? shorterFit(goal) : null;
  // What saving builds: the goal with the choice made.
  const final = (): Goal | null => {
    if (!goal || !built) return null;
    if (!short) return goal;
    if (choice === 'later' && later) return { ...goal, date: later };
    if (choice === 'shorter' && shorter) return { ...goal, dist: shorter };
    if (built.fit === 'short' && choice === 'walk') return { ...goal, walk: true };
    if (built.fit === 'short' && choice === 'keep') return goal;
    return null;
  };
  const save = (): void => {
    const missing = [
      !dist ? 'what you’re training for' : '',
      !dated || (dated === 'date' && !date) ? 'the date' : '',
      from.trim() === '' ? 'your longest run' : '',
      newer == null ? 'how long you’ve been running' : '',
      !days.length ? 'the days you can run' : '',
      ld == null && days.length ? 'the long run’s day' : '',
    ].filter(Boolean);
    if (missing.length) {
      fail(`Choose ${missing.join(', ')}.`);
      return;
    }
    if (!fromOk) {
      fail(
        mins < MIN_FROM
          ? 'Start with the run/walk start first: add a run to your week and pick how long you can run.'
          : 'Enter your longest run in minutes, up to 240.',
      );
      return;
    }
    if (dist && days.length < MIN_RUNS[dist]) {
      fail(
        `A ${GOAL_WORDS[dist].toLowerCase()} plan needs ${MIN_RUNS[dist]} run days a week.${days.length >= MIN_RUNS['10k'] ? ` With ${days.length}, I can build a 10k plan.` : ''}`,
      );
      return;
    }
    const g = final();
    if (!g) {
      fail('Choose one of the options.');
      return;
    }
    const { lineUp: _l, ...rest } = g,
      pick = gymOpts.find((o) => o.n === gymN) ?? null;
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
    lined = chosen && curSplit ? easierWeekNos(chosen) : [];
  const weeks = (() => {
    const g = final() ?? goal;
    return g ? buildGoal(g).weeks : [];
  })();
  return (
    <SheetPage title="Train for something" cancel save={{ l: 'Save', on: save }}>
      <div className="f">
        <span aria-hidden="true">What for</span>
        <RadioGrid
          label="What for"
          items={GOAL_DISTS.map((d) => ({ v: d, l: GOAL_WORDS[d] }))}
          value={dist}
          onPick={setDist}
          wrap
        />
      </div>
      <div className="f">
        <span aria-hidden="true">Race day</span>
        <RadioGrid
          label="Race day"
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
      <Input
        type="number"
        label="Your longest run in the last 30 days, in minutes"
        value={from}
        onChange={setFrom}
        mode="numeric"
        step="5"
      />
      {logged && !cur ? <small className="fhint">From your runs.</small> : null}
      <div className="f">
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
      <DayPicker label="Days you can run" value={days} onChange={setDays} />
      {days.length ? (
        <div className="f">
          <span aria-hidden="true">Long run on</span>
          <RadioGrid
            label="Long run on"
            items={[...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => ({ v: d, l: DN[d] ?? '' }))}
            value={ld}
            onPick={setLongDay}
            wrap
          />
        </div>
      ) : null}
      {dist === 'marathon' ? (
        <div className="f">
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
          {runsLine ? <small>{`Runs: ${runsLine}.`}</small> : null}
          <ChoiceRows label="Gym days during this plan">
            {gymOpts.map((o) => (
              <RowBtn
                key={o.n}
                title={o.n ? `${o.n} ${o.n === 1 ? 'day' : 'days'}` : `Keep my split (${o.days.length} days)`}
                meta={
                  <>
                    <span className="gymdays">{o.meta}</span>
                    <span className="gymline">{o.line}</span>
                  </>
                }
                label={`${o.n ? `${o.n} ${o.n === 1 ? 'day' : 'days'}` : 'Keep my split'}: ${o.meta}. ${o.line}`}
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
                  <RowBtn
                    title="Finish with planned walk breaks"
                    meta="Long runs as run 9 minutes, walk 1"
                    checked={choice === 'walk'}
                    onClick={() => setChoice('walk')}
                  />
                  <RowBtn
                    title="Keep the date and the distance"
                    meta={`Your longest run reaches ${hm(built.reach)}`}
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
              <small>{`Gym easier weeks would fall in ${lined.length === 1 ? 'week' : 'weeks'} ${andList(lined.map(String))}, the same as the runs.`}</small>
              <RadioGrid
                label="Line up your gym easier weeks with the plan’s?"
                items={[
                  { v: 'yes' as const, l: 'Yes' },
                  { v: 'no' as const, l: 'No' },
                ]}
                value={lineUp}
                onPick={setLineUp}
              />
            </div>
          ) : null}
          <small className="foot">
            Long runs step up by about a tenth at most, with an easier week after every four. Runs on{' '}
            {days.map((d) => dayFull(d)).join(', ')}.
          </small>
        </section>
      ) : null}
    </SheetPage>
  );
}

/**
 * Race plans 6b, F3 (mockup 6, Recommended): "Add a recent time", from a 10k or half plan's page. The distance, the
 * time in minutes, when, and the course against the race's; it reads back one "about" line for the plan's distance,
 * never compared with anything. Nothing is set until Save.
 */
export function RecentSheet(): ReactNode {
  const t = today(),
    p = exercisePlan().plan?.cardio,
    g = p?.goal,
    cur = g?.recent,
    [d, setD] = useState<RecentTime['d']>(cur?.d ?? (g?.dist === 'half' ? '10k' : '5k')),
    [mins, setMins] = useState(cur ? String(cur.mins) : ''),
    [on, setOn] = useState(cur?.on ?? t),
    [course, setCourse] = useState<RecentTime['course']>(cur?.course ?? 'same');
  if (!p || !g || !recentOk(g)) return null;
  const m = Number(mins),
    ok = mins.trim() !== '' && Number.isInteger(m) && m >= 10 && m <= 300,
    r: RecentTime | null = ok ? { d, mins: m, on, course } : null;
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
      <div className="f">
        <span aria-hidden="true">Course</span>
        <RadioGrid
          label="Course"
          items={[
            { v: 'same' as const, l: 'Similar' },
            { v: 'hilly' as const, l: 'Hillier' },
            { v: 'flat' as const, l: 'Flatter' },
          ]}
          value={course}
          onPick={setCourse}
        />
      </div>
      {r ? <p className="callout m0 recentline">{recentWords(r, g.dist)}</p> : null}
    </SheetPage>
  );
}
