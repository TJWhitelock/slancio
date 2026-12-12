// Phase I, "Plan your week": copying a weekday to other days, adding a workout day, moving a workout or a study block
// (just this week or every week, then the day), and pinning a favourite meal. Every change applies from today, the
// past keeps the plan it had, and each comes with Undo.
import { type ReactNode, useState } from 'react';
import { dayFull, dow, fmtD, today } from '../../../shared/model/dates.ts';
import { CLASS_ID, SLOTN, SLOTS } from '../../../shared/model/defaults.ts';
import type { Slot } from '../../../shared/model/types.ts';
import * as A from '../../lib/actions.ts';
import { words } from '../../lib/words.ts';
import { cfg, readDay } from '../../lib/docs.ts';
import { templateOn } from '../../lib/history.ts';
import { ideaPool, type IdeaPrefs, pinFavourite } from '../../lib/mealweek.ts';
import { ideaPrefs } from '../../lib/ideas.ts';
import { studyChoices } from '../../lib/moves.ts';
import { cap, classLabel, classNoun, suggestion } from '../../lib/plan.ts';
import { closeSheet, fail } from '../../lib/ui.ts';
import * as wp from '../../lib/weekplan.ts';
import { ChoiceField, TimeField } from '../pickers.tsx';
import { RowBtn } from '../ui.tsx';
import { SheetPage, Step } from './frame.tsx';
import { Gone } from './parts.tsx';

const WEEK = wp.WEEK_ORDER;

/** Ticks for weekdays, as real checkboxes (one row each). */
function DayTicks({ days, on, set }: { days: readonly number[]; on: number[]; set: (v: number[]) => void }): ReactNode {
  return (
    <div className="list">
      {days.map((w) => (
        <label key={w} className="row cbx">
          <span className="lbl">
            <span className="what">{dayFull(w)}</span>
          </span>
          <input
            type="checkbox"
            checked={on.includes(w)}
            onChange={(e) => set(e.target.checked ? [...on, w] : on.filter((x) => x !== w))}
          />
        </label>
      ))}
    </div>
  );
}

/** "Copy to other days…": a weekday's blocks onto the days ticked, from today on. */
export function CopyDaysSheet({ weekday }: { weekday: number }): ReactNode {
  const [to, setTo] = useState<number[]>([]);
  return (
    <SheetPage
      title={`Copy ${dayFull(weekday)}`}
      size="full"
      save={{ l: 'Copy', on: () => A.copyDays(weekday, to), off: !to.length }}
    >
      <p className="over">Copy to</p>
      <DayTicks days={WEEK.filter((w) => w !== weekday)} on={to} set={setTo} />
      <small>The days ticked get the same plan as {dayFull(weekday)}, from today. Days gone by keep theirs.</small>
    </SheetPage>
  );
}

/** "Add a workout day": a weekday with no workout yet, a time and which workout. Then, only when the logic suggests it,
 *  "Keep N" or "Raise to N+1" for the workouts a week. */
export function AddWorkoutDaySheet(): ReactNode {
  const c = cfg(),
    free = WEEK.filter((w) => !templateOn(c, w).some((b) => b.kind === 'gym')),
    [w, setW] = useState(String(free[0] ?? '')),
    [s, setS] = useState('18:00'),
    [which, setWhich] = useState(''),
    [ask, setAsk] = useState<wp.TargetSuggestion | null>(null);
  const items = [
    { v: '', l: 'Next in rotation' },
    ...c.order.filter((k) => c.workouts[k]).map((k) => ({ v: k, l: c.workouts[k]?.name ?? k })),
    ...(c.settings.pilates > 0 ? [{ v: CLASS_ID, l: classLabel() }] : []),
  ];
  const input = (): wp.AddWorkoutDay => ({ weekday: Number(w), s, ...(which ? { workout: which } : {}) });
  const add = (): void => {
    // A dry run first: when the week had no spare gym day, ask whether to raise the target too.
    const r = wp.addWorkoutDay(cfg(), input(), { today: today(), dayOf: readDay });
    if (!r.ok) {
      fail(r.problem);
      return;
    }
    if (r.target.choices) setAsk(r.target);
    else A.addWorkoutDay(input(), null);
  };
  if (!free.length)
    return (
      <SheetPage title="Add a workout day" done>
        <p className="m0">Every day already has a workout. Move one, or take one off a day, to make room.</p>
      </SheetPage>
    );
  return (
    <SheetPage title="Add a workout day" size="full" save={{ l: 'Add', on: add }}>
      <ChoiceField label="Day" value={w} items={free.map((x) => ({ v: String(x), l: dayFull(x) }))} onChange={setW} />
      <TimeField label="Start" value={s} onChange={setS} />
      <ChoiceField label="Workout" value={which} items={items} onChange={setWhich} />
      <small>From today on. The workout is picked on the day when it's next in rotation.</small>
      <Step open={!!ask} title="Workouts a week" onBack={() => setAsk(null)}>
        {ask ? (
          <>
            <p className="m0">
              That makes {words(ask.gymDaysAfter)} workout days. Keep {words(ask.now)}{' '}
              {ask.key === 'lifts' ? 'workouts' : 'classes'} a week, or one more?
            </p>
            <div className="list">
              {(ask.choices ?? []).map((x) => (
                <RowBtn
                  key={x.n}
                  title={x.label}
                  onClick={() => A.addWorkoutDay(input(), x.n === ask.now ? null : x.n)}
                />
              ))}
            </div>
          </>
        ) : null}
      </Step>
    </SheetPage>
  );
}

/** Why a day can't be picked, kindly, by the logic's reason (weekplan.ts MoveRefusal and moves.ts StudyRefusal). */
const WHY: Record<string, string> = {
  'same-day': "It's on this day now",
  past: 'This day has gone',
  'too-far': 'Too far ahead',
  'other-week': 'Too far back to move',
  'day-off': 'A day off',
  'has-workout': 'Has a workout: you can swap',
  done: 'Already done here',
  started: 'Already started here',
  'day-full': 'This day is full',
  'not-in-template': 'Only on this day, so just this week',
  'not-found': 'Not on this day any more',
  'not-a-workout': 'Not a workout',
  'bad-date': 'Not a day',
  'bad-time': 'Check the time',
};
/** What the whole move says when it can't happen at all (the workout is done or started). */
const STAYS: Record<string, string> = {
  done: "You've already done this one, so it stays where it is.",
  started: "You've already started this one, so it stays where it is.",
  'other-week': 'This one is too far back to move.',
};

/** The name of the workout planned for a day (as Train shows it), or '' when none is. */
function workoutName(d: string): string {
  const ch = suggestion(d).choice;
  return ch === CLASS_ID ? cap(classNoun()) : (cfg().workouts[ch]?.name ?? '');
}
/** What another day's workout is called in a clash: today's by its name; a day to come only when its own block names a
 *  workout, as the rotation only moves on once a workout is done (I-int r2 #2); otherwise "a workout". */
function clashName(d: string): string {
  if (d <= today()) return workoutName(d) || 'a workout';
  const c = cfg(),
    b = templateOn(c, d).find((x) => x.kind === 'gym'),
    k = b ? wp.workoutOfBlock(c, b) : null;
  return k === CLASS_ID ? cap(classNoun()) : (k && c.workouts[k]?.name) || 'a workout';
}

/**
 * "Move…" for a workout or a study block on day `d`. First: just this week, or every week. Then a day from today to
 * six days on, each graded by the logic: a day taken by another workout offers a swap; any other "no" says why. Every
 * week, if this week would lose its workout (or have it twice), it asks once more.
 */
export function MoveSheet({ id, d }: { id: string; d: string }): ReactNode {
  const c = cfg(),
    rec = readDay(d),
    block = templateOn(c, d).find((b) => b.id === id),
    extra = (rec.extra ?? []).find((x) => x.id === id),
    kind = block?.kind ?? extra?.kind,
    // A workout is named by the workout planned for its day ("Lower B"), not its block ("Gym session") (I-int r1a #3).
    label = (kind === 'gym' ? workoutName(d) : '') || block?.label || extra?.label || '',
    [mode, setMode] = useState<'' | 'week' | 'every'>(''),
    [then, setThen] = useState<{ to: string; swap: boolean; r: Extract<wp.MoveResult, { kind: 'every' }> } | null>(
      null,
    );
  if (!kind || (kind !== 'gym' && kind !== 'study')) return <Gone />;
  const t = today(),
    gym = kind === 'gym';
  const grades: { date: string; week: true | string; every: true | string }[] = gym
    ? wp.moveChoices(c, readDay, d, id, t)
    : studyChoices(c, readDay, d, id, t);
  // Done or started: no day can take it.
  const stuck = gym ? grades.find((g) => g.week === 'done' || g.week === 'started' || g.week === 'other-week') : null;
  const pick = (to: string, swap: boolean): void => {
    if (!gym) {
      A.moveStudyBlock({ from: d, id, to }, mode === 'every' ? 'every' : 'week');
      return;
    }
    const o: wp.MoveWorkout = { from: d, id, to, mode: mode === 'every' ? 'every' : 'week', today: t, swap };
    if (mode === 'every') {
      // Every week: look first, in case this week would lose its workout or show it twice.
      const dry = wp.moveWorkout(cfg(), readDay, o);
      if (dry.ok && dry.kind === 'every' && (dry.thisWeek.lost || dry.thisWeek.doubled)) {
        setThen({ to, swap, r: dry });
        return;
      }
    }
    const r = A.moveWorkout(o);
    if (!r.ok) fail(r.problem);
  };
  const dayRow = (g: (typeof grades)[number]): ReactNode => {
    const v = mode === 'every' ? g.every : g.week,
      name = g.date === t ? `Today, ${fmtD(g.date)}` : fmtD(g.date),
      every = mode === 'every' ? `Every ${dayFull(dow(g.date))}` : name;
    if (v === true)
      return (
        <RowBtn
          key={g.date}
          title={every}
          meta={mode === 'every' ? `From ${name}` : undefined}
          onClick={() => pick(g.date, false)}
        />
      );
    if (v === 'has-workout' && gym) {
      const r = wp.moveWorkout(c, readDay, {
        from: d,
        id,
        to: g.date,
        mode: mode === 'every' ? 'every' : 'week',
        today: t,
      });
      const clash = !r.ok ? r.clash : undefined;
      if (clash?.swappable)
        return (
          <RowBtn
            key={g.date}
            title={every}
            meta={`Has ${gym ? clashName(g.date) : clash.label}: swap them`}
            onClick={() => pick(g.date, true)}
          />
        );
      return (
        <RowBtn
          key={g.date}
          title={every}
          meta={`Has ${gym ? clashName(g.date) : clash?.label || 'a workout'}`}
          disabled
          onClick={() => {}}
        />
      );
    }
    return <RowBtn key={g.date} title={every} meta={WHY[v] ?? 'Not this day'} disabled onClick={() => {}} />;
  };
  return (
    <SheetPage title={`Move ${label}`} size="full">
      {stuck ? (
        <p className="m0">{STAYS[String(stuck.week)]}</p>
      ) : (
        <>
          <p className="m0">Now on {d === t ? `${dayFull(dow(d))}, today` : dayFull(dow(d))}.</p>
          <div className="list">
            <RowBtn title="Just this once" meta="A day in the next seven" chevron onClick={() => setMode('week')} />
            <RowBtn
              title="Every week"
              meta={`From today, instead of every ${dayFull(dow(d))}`}
              chevron
              onClick={() => setMode('every')}
            />
          </div>
        </>
      )}
      <Step
        open={!!mode && !then}
        title={mode === 'every' ? 'Every week, to' : 'Just this once, to'}
        onBack={() => setMode('')}
      >
        <div className="list">{grades.map(dayRow)}</div>
        {mode === 'every' ? <small>Days gone by keep the plan they had.</small> : null}
      </Step>
      <Step open={!!then} title="This week" onBack={() => setThen(null)}>
        {then ? (
          <>
            <p className="m0">
              {then.r.thisWeek.lost
                ? `${dayFull(dow(then.r.thisWeek.weekDate))} has gone this week, so this week would miss ${label}.`
                : `You've done ${label} this week already, so it would show again on ${dayFull(dow(then.r.thisWeek.weekDate))}.`}
            </p>
            <div className="list">
              {then.r.thisWeek.lost ? (
                <RowBtn
                  title={`Keep this week's on ${dayFull(dow(d))}`}
                  onClick={() => {
                    const r = A.moveWorkout({
                      from: d,
                      id,
                      to: then.to,
                      mode: 'every',
                      today: t,
                      swap: then.swap,
                      keepThisWeek: true,
                    });
                    if (!r.ok) fail(r.problem);
                  }}
                />
              ) : (
                <RowBtn
                  title={`Skip ${dayFull(dow(then.r.thisWeek.weekDate))}'s this week`}
                  onClick={() => {
                    const r = A.moveWorkout(
                      { from: d, id, to: then.to, mode: 'every', today: t, swap: then.swap },
                      (done) => {
                        const b = templateOn(done.cfg, then.r.thisWeek.weekDate).find((x) => x.kind === 'gym');
                        return b ? A.skipAlso(then.r.thisWeek.weekDate, b.id)(done) : null;
                      },
                    );
                    if (!r.ok) fail(r.problem);
                  }}
                />
              )}
              <RowBtn
                title="Move it anyway"
                onClick={() => {
                  const r = A.moveWorkout({ from: d, id, to: then.to, mode: 'every', today: t, swap: then.swap });
                  if (!r.ok) fail(r.problem);
                }}
              />
            </div>
          </>
        ) : null}
      </Step>
    </SheetPage>
  );
}

/** Pin a favourite: a meal, which of its ideas (or eating out), and the weekdays. With `i`, that pin is changed
 *  (Phase L6: pins are shown and editable on Meal preferences). */
export function PinSheet({ i }: { i?: number }): ReactNode {
  const prefs: IdeaPrefs = ideaPrefs(),
    was = i == null ? undefined : prefs.pins[i];
  const [slot, setSlot] = useState<Slot>(was?.slot ?? 'breakfast'),
    [id, setId] = useState(was?.id ?? ''),
    [days, setDays] = useState<number[]>(was?.days ?? []);
  const // The person's own options and the ideas that fit, whatever day: a pin shows whatever the diet, budget and time say.
    pool = [
      ...new Map(
        WEEK.flatMap((w) =>
          ideaPool(cfg(), { ...prefs, quickWeekdays: false, protein: false, breakfast: 'any' }, slot, w),
        ).map((i) => [i.id, i]),
      ).values(),
    ],
    items = [{ v: '', l: 'Choose' }, ...pool.map((x) => ({ v: x.id, l: x.n })), { v: 'out', l: 'Eating out' }],
    // A pin whose meal is no longer among the choices (the diet leaves it out now) starts with none chosen.
    fav = items.some((x) => x.v === id) ? id : '',
    same = !!was && was.slot === slot && was.id === fav && [...was.days].sort().join() === [...days].sort().join();
  return (
    <SheetPage
      title={was ? 'Change pin' : 'Pin a favourite'}
      size="full"
      save={{
        l: was ? 'Save' : 'Pin',
        off: !fav || !days.length,
        on: () => {
          // Nothing changed: nothing is saved.
          if (!same) {
            const base = was ? { ...prefs, pins: prefs.pins.filter((x) => x !== was) } : prefs;
            A.saveIdeaPrefs(pinFavourite(base, { slot, id: fav, days }, cfg()), was ? 'Pin changed' : 'Pinned');
          }
          closeSheet();
        },
      }}
    >
      <ChoiceField
        label="Meal"
        value={slot}
        items={SLOTS.map((x) => ({ v: x, l: SLOTN[x] }))}
        onChange={(v) => {
          setSlot(v);
          setId('');
        }}
      />
      <ChoiceField label="Favourite" value={fav} items={items} onChange={setId} />
      <p className="over">On</p>
      <DayTicks days={WEEK} on={days} set={setDays} />
      <small>It's the idea for that meal on those days. Another pin on the same day gives way.</small>
    </SheetPage>
  );
}
