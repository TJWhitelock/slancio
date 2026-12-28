// Today's daily habits: ticks, a box for minutes or a count, and the weigh-in. Untimed habits have a section of their
// own under the schedule; a weigh-in placed after waking up sits in the schedule (Timeline.tsx uses HabitRow there).
import { numbersHidden, shownLabel } from '../../lib/hidenumbers.ts';
import { fmtWeight } from '../../lib/units.ts';
import type { ReactNode } from 'react';
import { num } from '../../../shared/model/dates.ts';
import type { Day } from '../../../shared/model/types.ts';
import * as A from '../../lib/actions.ts';
import { nightWeek, planOn, shownHabit, tickDayOf } from '../../lib/dated.ts';
import { readDay } from '../../lib/docs.ts';
import { WHERE } from '../../lib/habitstarts.ts';
import { durWords } from '../../lib/durwords.ts';
import { goalText, habitDone, routineOf } from '../../lib/habits.ts';
import type { Item } from '../../lib/today.ts';
import { go, openSheet } from '../../lib/ui.ts';
import { At, SaveOnLeave, TickBox, TickRow } from '../../components/ui.tsx';

/** A daily habit row: a tick, or a box for minutes or weight. `at` is the schedule's time column, when it is in one. */
export function HabitRow({ k, d, rec, at }: { k: string; d: string; rec: Day; at?: string }): ReactNode {
  if (k === 'brisk')
    return (
      <li className={`row${rec.brisk ? ' done' : ''}`}>
        <At at={at} />
        {/* The ring is part of the label, so tapping it goes to the box (it is not a tick of its own). */}
        <label className="tickl" htmlFor={`brisk-${d}`}>
          <TickBox on={!!rec.brisk} />
        </label>
        <label className="lbl" htmlFor={`brisk-${d}`}>
          <span className="what">Brisk walking or cardio</span>
        </label>
        <span className="numin">
          <SaveOnLeave
            hideLabel
            type="number"
            id={`brisk-${d}`}
            key={`b${d}`}
            value={rec.brisk}
            onCommit={(v) => A.setBrisk(num(v), d)}
            label="Brisk walking minutes"
            placeholder="min"
            mode="numeric"
          />
        </span>
      </li>
    );
  if (k === 'weigh')
    return (
      <li className={`row${rec.w ? ' done' : ''}`}>
        <button type="button" className="rowbtn" aria-haspopup="dialog" onClick={() => openSheet({ k: 'weigh', d })}>
          <At at={at} />
          <TickBox on={rec.w != null} />
          <span className="lbl">
            <span className="what">Morning weigh-in</span>
            <small className="num">
              {/* A meta line, not instructions: the row is a button that opens the weigh-in. */}
              {rec.w != null ? fmtWeight(rec.w) : 'Before eating'}
            </small>
          </span>
        </button>
      </li>
    );
  // The habit as the day had it (its plan then), so a past day keeps a habit renamed or removed since (I-int r3).
  // Steps say their target (combined review, 14 Dec): "8,000 steps", not "Daily steps".
  const found = planOn(d).habits.find((x) => x.k === k);
  if (!found) return null;
  const h = shownHabit(d, found),
    hide = numbersHidden(),
    // A times-a-week habit says how its week is going (Fable's review): "1 of 3 this week". Not while numbers are hidden.
    // The week of the night it ticks, for Phone on charge until midday (review, 28 Dec).
    wk = h.when && 'times' in h.when && !hide ? nightWeek(h, d) : null,
    week = wk ? `${wk.done} of ${wk.of} this week` : '',
    goal = hide ? '' : goalText(h);
  if (!h.t) {
    // Phone on charge (28 Dec): last night's, until midday on today.
    const on = tickDayOf(h, d),
      what = h.size ? durWords(h.size) : (WHERE.find((x) => x.v === h.where)?.l ?? '');
    return (
      <TickRow
        on={!!(on === d ? rec : readDay(on)).hab?.[k]}
        onTap={() => A.tapHabit(k, d)}
        label={shownLabel(h.label)}
        sub={[what, h.sub, week].filter(Boolean).join('. ')}
        at={at}
        // Yoga batch A: a Yoga or Stretch habit's routines, from its menu; batch B: Meditate's techniques. A tap still
        // ticks it.
        // Meditate's menu holds its techniques and "Not for me right now" (Q8, review).
        {...(routineOf(h) === 'meditate'
          ? { onMenu: () => openSheet({ k: 'habitMenu', habit: k }) }
          : routineOf(h)
            ? { onMenu: () => openSheet({ k: 'routines', habit: k }), menuLabel: `Routines for ${shownLabel(h.label)}` }
            : {})}
      />
    );
  }
  // Counted or timed: a number box, done once the day's goal is reached.
  const on = habitDone(h, rec),
    id = `hab-${k}-${d}`;
  return (
    <li className={`row${on ? ' done' : ''}`}>
      <At at={at} />
      <label className="tickl" htmlFor={id}>
        <TickBox on={on} />
      </label>
      <label className="lbl" htmlFor={id}>
        <span className="what">{h.label}</span>
        <small>{[h.sub, goal, week].filter(Boolean).join('. ')}</small>
      </label>
      <span className="numin">
        <SaveOnLeave
          hideLabel
          type="number"
          id={id}
          key={`h${k}${d}`}
          value={rec.habn?.[k]}
          onCommit={(v) => A.setHabitNum(k, num(v), d)}
          label={`${h.label}, ${h.t === 'mins' ? 'minutes' : 'how many'}${goal ? `. ${goal}` : ''}`}
          placeholder={h.t === 'mins' ? 'min' : '0'}
          mode="numeric"
        />
      </span>
    </li>
  );
}

/** The habits with no time of their own, under the schedule, with how many are done. */
export function Habits({ d, rec, items }: { d: string; rec: Day; items: Item[] }): ReactNode {
  if (!items.length) return null;
  const done = items.filter((x) => 'done' in x && x.done).length;
  return (
    <section className="tsec" aria-labelledby="hb-h">
      <div className="secth">
        <h2 id="hb-h">Habits</h2>
        <span className="cnt num">
          {done} of {items.length}
        </span>
        {/* Editing the habits starts here too, not only in Settings (review N1). */}
        <button
          type="button"
          className="textbtn"
          aria-label="Edit habits"
          data-opener="edit-habits"
          onClick={() => go('more', 'habits')}
        >
          Edit
        </button>
      </div>
      {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
      <ul className="rows group habits" role="list">
        {items.map((x) => (x.k === 'habit' ? <HabitRow key={x.key} k={x.key} d={d} rec={rec} /> : null))}
      </ul>
    </section>
  );
}
