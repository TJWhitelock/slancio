// Running batch 2, #14–#16 (owner 18 Dec, recommended answers): "Train for something". What for, a date or none, your
// longest run in the last 30 days, how long you've been running, which days you can run (never "how many") and the
// long run's day; then the plan shown before it's saved, with the date check (§2.13): when it's short, what it
// reaches and four equal choices, nothing picked; far too short, the plan isn't built for that distance and date.
import { type ReactNode, useState } from 'react';
import { type CardioPlan, defaultCardio } from '../../../shared/model/cardio.ts';
import { addD, DN, dayFull, fmtD, today, wkStart } from '../../../shared/model/dates.ts';
import {
  buildGoal,
  fitWords,
  goalHm,
  laterFit,
  legsBefore,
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
import { exercisePlan, runsNow } from '../../lib/exercise.ts';
import { legsDays } from '../../../shared/model/exerciseplan.ts';
import { weekWords } from '../../lib/cardiowords.ts';
import { fail } from '../../lib/ui.ts';
import { DateField } from '../pickers.tsx';
import { ChoiceRows, Input, RadioGrid, RowBtn } from '../ui.tsx';
import { DayPicker } from '../../views/onboarding/fields.tsx';
import { SheetPage } from './frame.tsx';

type Choice = 'later' | 'shorter' | 'walk' | 'keep';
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
    [newer, setNewerRaw] = useState<'newer' | 'longer' | null>(cur ? (cur.newer ? 'newer' : 'longer') : null),
    [days, setDaysRaw] = useState<number[]>(cur?.days ?? []),
    [longDay, setLongDayRaw] = useState<number | null>(cur?.longDay ?? null),
    [taper2, setTaper2Raw] = useState<'three' | 'two'>(cur?.taper2 ? 'two' : 'three'),
    setDist = reset(setDistRaw),
    setDated = reset(setDatedRaw),
    setDate = reset(setDateRaw),
    setFrom = reset(setFromRaw),
    setNewer = reset(setNewerRaw),
    setDays = reset(setDaysRaw),
    setLongDay = reset(setLongDayRaw),
    setTaper2 = reset(setTaper2Raw);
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
          start: wkStart(t),
          ...(newer === 'newer' ? { newer: true as const } : {}),
          ...(dist === 'marathon' && taper2 === 'two' ? { taper2: true as const } : {}),
          ...(cur?.pickups ? { pickups: true as const } : {}),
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
    A.saveCardioPlan({ ...base, own: true, goal: g }, cur ? 'Plan changed' : 'Plan saved');
  };
  // #24 (lite): your gym days against the plan's key runs, before you save.
  const legs = legsDays(exercisePlan().plan).map((l) => l.day),
    chosen = final() ?? goal,
    keyWeek = weeks0(chosen),
    clash = chosen && keyWeek ? legsBefore(chosen, keyWeek, legs) : [];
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
                    <small>{weekWords(w)}</small>
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          {clash.length ? (
            <p className="m0">
              {`Heavy legs the day before ${clash.map((d) => `${dayFull(d)}’s ${d === chosen?.longDay ? 'long run' : 'hard run'}`).join(' and ')}. Move legs in Your split, or pick another long-run day.`}
            </p>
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
