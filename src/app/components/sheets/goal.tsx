// Running batch 2, #14–#16 (owner 18 Dec, recommended answers): "Train for something". What for, a date or none, your
// longest run in the last 30 days, how long you've been running, which days you can run (never "how many") and the
// long run's day; then the plan shown before it's saved, with the date check (§2.13): when it's short, what it
// reaches and four equal choices, nothing picked; far too short, the plan isn't built for that distance and date.
import { type ReactNode, useState } from 'react';
import { type CardioPlan, defaultCardio } from '../../../shared/model/cardio.ts';
import { DN, dayFull, fmtD, today, wkStart } from '../../../shared/model/dates.ts';
import {
  buildGoal,
  earliestDate,
  fitWords,
  GOAL_DISTS,
  GOAL_WORDS,
  type Goal,
  type GoalDist,
  type GoalWeek,
  MIN_FROM,
  MIN_RUNS,
  shorterFit,
} from '../../../shared/model/goalplan.ts';
import * as A from '../../lib/actions.ts';
import { exercisePlan, runsNow } from '../../lib/exercise.ts';
import { fail } from '../../lib/ui.ts';
import { DateField } from '../pickers.tsx';
import { ChoiceRows, Input, RadioGrid, RowBtn } from '../ui.tsx';
import { DayPicker } from '../../views/onboarding/fields.tsx';
import { SheetPage } from './frame.tsx';

type Choice = 'later' | 'shorter' | 'walk' | 'keep';
const hm = (m: number): string =>
  m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`;

/** A week of the plan in a few words: "Long run 70 min", "Easier week · long run 45 min", "Race day". */
export function weekWords(w: GoalWeek): string {
  if (w.kind === 'race') return 'Race week';
  if (w.kind === 'after') return 'Easy runs after the race';
  const long = w.long != null ? `long run ${hm(w.long)}` : '';
  const lead =
    w.kind === 'easier' ? 'Easier week' : w.kind === 'taper' ? 'Easing off' : w.kind === 'base' ? 'Easy week' : '';
  const s = [lead, long].filter(Boolean).join(' · ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function GoalSheet(): ReactNode {
  const t = today(),
    base: CardioPlan = exercisePlan().plan?.cardio ?? { ...defaultCardio(t), own: true },
    cur = base.goal,
    logged = runsNow(t).longest,
    [dist, setDist] = useState<GoalDist | null>(cur?.dist ?? null),
    [dated, setDated] = useState<'date' | 'none' | null>(cur ? (cur.date ? 'date' : 'none') : null),
    [date, setDate] = useState(cur?.date ?? ''),
    [from, setFrom] = useState(cur ? String(cur.from) : logged ? String(logged) : ''),
    [newer, setNewer] = useState<'newer' | 'longer' | null>(cur ? (cur.newer ? 'newer' : 'longer') : null),
    [days, setDays] = useState<number[]>(cur?.days ?? []),
    [longDay, setLongDay] = useState<number | null>(cur?.longDay ?? null),
    [taper2, setTaper2] = useState<'three' | 'two'>(cur?.taper2 ? 'two' : 'three'),
    [choice, setChoice] = useState<Choice | null>(cur?.walk ? 'walk' : null);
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
          ...(choice === 'walk' ? { walk: true as const } : {}),
          ...(dist === 'marathon' && taper2 === 'two' ? { taper2: true as const } : {}),
          ...(cur?.pickups ? { pickups: true as const } : {}),
        }
      : null,
    built = goal ? buildGoal(goal) : null,
    short = built?.fit === 'short' || built?.fit === 'far',
    later = goal && short ? earliestDate(goal) : null,
    shorter = goal && short ? shorterFit(goal) : null;
  // What saving builds: the goal with the choice made.
  const final = (): Goal | null => {
    if (!goal || !built) return null;
    if (!short) return goal;
    if (choice === 'later' && later) return { ...goal, date: later };
    if (choice === 'shorter' && shorter) return { ...goal, dist: shorter };
    if (built.fit === 'short' && (choice === 'walk' || choice === 'keep')) return goal;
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
        `A ${GOAL_WORDS[dist].toLowerCase()} plan needs ${MIN_RUNS[dist]} runs a week. With ${days.length}, I can build a 10k plan.`,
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
      {dated === 'date' ? <DateField label="The date" value={date} onChange={setDate} min={t} /> : null}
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
          <small className="foot">
            Long runs step up by about a tenth at most, with an easier week after every four. Runs on{' '}
            {days.map((d) => dayFull(d)).join(', ')}.
          </small>
        </section>
      ) : null}
    </SheetPage>
  );
}
