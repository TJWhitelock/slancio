// Today's daily habits: ticks, a box for minutes or a count, and the weigh-in. Untimed habits have a section of their
// own under the schedule; a weigh-in placed after waking up sits in the schedule (Timeline.tsx uses HabitRow there).
import { numbersHidden } from '../../lib/hidenumbers.ts';
import { fmtWeight } from '../../lib/units.ts';
import type { ReactNode } from 'react';
import { num } from '../../../shared/model/dates.ts';
import type { Day } from '../../../shared/model/types.ts';
import * as A from '../../lib/actions.ts';
import { habitLabel, planOn } from '../../lib/dated.ts';
import { readDay } from '../../lib/docs.ts';
import { durWords } from '../../lib/durwords.ts';
import { drinkFrom, WATER_LINE } from '../../lib/habitstarts.ts';
import { goalText, habitDone, habitWeek, routineOf } from '../../lib/habits.ts';
import type { Item } from '../../lib/today.ts';
import { go, openSheet } from '../../lib/ui.ts';
import { At, SaveOnLeave, TickBox, TickRow } from '../../components/ui.tsx';
import { Minus, Plus } from '../../components/icons.tsx';

/** A daily habit's name, for a row that can't change: as the day had it (kept in the ledger for a day saved as it was),
 *  and as its own row says it. */
export const habitName = (d: string, k: string): string =>
  k === 'weigh' ? 'Morning weigh-in' : k === 'brisk' ? 'Brisk walking or cardio' : (habitLabel(d, k) ?? 'Habit');

/** What a read-only habit row says under its name (a day before the plan's start): a weigh-in logged from Body, as its
 *  own row says it on any other day; nothing else. */
export const habitSub = (d: string, k: string): string => {
  const w = k === 'weigh' ? readDay(d).w : undefined;
  return w != null ? fmtWeight(w) : '';
};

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
  const found = planOn(d).habits.find((x) => x.k === k);
  if (!found) return null;
  const h = found,
    hide = numbersHidden(),
    // A times-a-week habit says how its week is going (Fable's review): "1 of 3 this week". Not while numbers are hidden.
    wk = h.when && 'times' in h.when && !hide ? habitWeek(h, d) : null,
    week = wk ? `${wk.done} of ${wk.of} this week` : '',
    goal = hide ? '' : goalText(h);
  if (!h.t) {
    // Water (Tom, 28 Dec): the recommended amount under its name, a guide for the yes-or-no tick; not while numbers are
    // hidden.
    const what = h.size ? durWords(h.size) : h.start === 'water' && !hide ? WATER_LINE : '';
    return (
      <TickRow
        on={!!rec.hab?.[k]}
        onTap={() => A.tapHabit(k, d)}
        label={h.label}
        sub={[what, week].filter(Boolean).join('. ')}
        at={at}
        // Yoga batch A: a Yoga or Stretch habit's routines, from its menu; batch B: Meditate's techniques. A tap still
        // ticks it.
        // Meditate's menu holds its techniques and "Not for me right now" (Q8, review).
        {...(routineOf(h) === 'meditate'
          ? { onMenu: () => openSheet({ k: 'habitMenu', habit: k }) }
          : routineOf(h)
            ? { onMenu: () => openSheet({ k: 'routines', habit: k }), menuLabel: `Routines for ${h.label}` }
            : {})}
      />
    );
  }
  // Counted or timed: a number box, done once the day's goal is reached.
  const on = habitDone(h, rec),
    id = `hab-${k}-${d}`;
  if (h.ml) {
    // Water counted in the person's own containers (30 Dec): "1 of 2" with − and +, what it's drunk from and the NHS
    // line under its name. Never a number suggested; with Hide numbers, the count alone.
    const n = rec.habn?.[k] ?? 0;
    return (
      <li className={`row${on ? ' done' : ''}`}>
        <At at={at} />
        <span className="tickl">
          <TickBox on={on} />
        </span>
        <span className="lbl">
          <span className="what">{h.label}</span>
          <small>{[hide ? '' : `${drinkFrom(h.ml)}. ${WATER_LINE}`, week].filter(Boolean).join('. ')}</small>
        </span>
        <span className="hbcount" role="group" aria-label={hide ? h.label : `${h.label}, ${drinkFrom(h.ml)}`}>
          <button
            type="button"
            className="iconbtn fill"
            aria-label={`One fewer, ${h.label}`}
            disabled={n <= 0}
            onClick={() => A.countHabit(k, n - 1, d)}
          >
            <Minus />
          </button>
          <output className="num" aria-live="polite">
            {hide ? n : `${n} of ${h.goal ?? 1}`}
          </output>
          <button
            type="button"
            className="iconbtn fill"
            aria-label={`One more, ${h.label}`}
            onClick={() => A.countHabit(k, n + 1, d)}
          >
            <Plus />
          </button>
        </span>
      </li>
    );
  }
  return (
    <li className={`row${on ? ' done' : ''}`}>
      <At at={at} />
      <label className="tickl" htmlFor={id}>
        <TickBox on={on} />
      </label>
      <label className="lbl" htmlFor={id}>
        <span className="what">{h.label}</span>
        <small>{[goal, week].filter(Boolean).join('. ')}</small>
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

/** The habits with no time of their own, under the schedule, with how many are done. `readOnly` (a day before the
 *  plan's start, Tom, 30 Dec): their names to read, with no tick, box or count. */
export function Habits({
  d,
  rec,
  items,
  readOnly = false,
}: {
  d: string;
  rec: Day;
  items: Item[];
  readOnly?: boolean;
}): ReactNode {
  if (!items.length) return null;
  const done = items.filter((x) => 'done' in x && x.done).length;
  return (
    <section className="tsec" aria-labelledby="hb-h">
      <div className="secth">
        <h2 id="hb-h">Habits</h2>
        {readOnly ? null : (
          <span className="cnt num">
            {done} of {items.length}
          </span>
        )}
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
        {items.map((x) =>
          x.k !== 'habit' ? null : readOnly ? (
            <li key={x.key} className="row">
              <span className="dot" aria-hidden="true" />
              <span className="lbl">
                <span className="what">{habitName(d, x.key)}</span>
                {habitSub(d, x.key) ? <small className="num">{habitSub(d, x.key)}</small> : null}
              </span>
            </li>
          ) : (
            <HabitRow key={x.key} k={x.key} d={d} rec={rec} />
          ),
        )}
      </ul>
    </section>
  );
}
