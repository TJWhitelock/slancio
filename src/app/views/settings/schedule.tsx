// Settings → Your day ("Your week" until batch D, Tom's review item 28: the name was also Exercise's week preview's;
// Phase I, "Plan your week"): work, then seven weekday rows, each with what is on it; tapping one opens that
// weekday's editor (Edit a day). "Add a workout day" adds one, and offers one more workout a week when the week had no
// spare gym day. Every change applies from today: days gone by keep the plan they had.
import type { ReactNode } from 'react';
import { addD, DN, dayFull, hm } from '../../../shared/model/dates.ts';
import { gymOverlaps } from '../../../shared/model/gymdays.ts';
import { workNow } from '../../lib/workplan.ts';
import { wakeBed } from '../../lib/setup.ts';
import { KINDS } from '../../../shared/model/defaults.ts';
import { cfg } from '../../lib/docs.ts';
import { classesNoun, classNoun, timeOf } from '../../lib/plan.ts';
import { go, openSheet, setUi, ui } from '../../lib/ui.ts';
import { setDayTimes, usualTime } from '../../lib/actions.ts';
import { lookMonday } from '../../lib/lastlook.ts';
import { TimeField } from '../../components/pickers.tsx';
import { weekRows } from '../../lib/weekplan.ts';
import { words } from '../../lib/words.ts';
import { EditRow, RadioGrid, RowBtn } from '../../components/ui.tsx';
import { workValue } from './work.tsx';
import { NavBar } from '../../components/NavBar.tsx';
import { ChevronRight, Copy, Dumbbell, Plus } from '../../components/icons.tsx';
import { isWorkBlock, readWork, workOn } from '../../../shared/model/work.ts';
import { shiftText } from '../../components/WorkEditor.tsx';
import { WEEK } from './parts.tsx';
import { cardioSessionsOn } from '../../lib/dated.ts';
import { type Planned, sessionName } from '../../../shared/model/cardio.ts';
import { exerciseOf } from '../../../shared/model/exerciseplan.ts';
import { DAYS_OFF_LINE, offDaysNow } from '../../lib/flow.ts';

const MON_FIRST = [1, 2, 3, 4, 5, 6, 0];
/** The time most days have ("HH:MM"), Monday first on a tie; '' when no day has one. */
function mostOften(times: readonly string[]): string {
  const n = new Map<string, number>();
  for (const t of times) n.set(t, (n.get(t) ?? 0) + 1);
  let best = '';
  for (const t of times) if ((n.get(t) ?? 0) > (n.get(best) ?? 0)) best = t;
  return best;
}
/** Weekdays as words, Monday first: "Mon to Fri" for three or more in a row, else "Mon, Wed, Fri". */
function daysText(ds: readonly number[]): string {
  const at = MON_FIRST.filter((d) => ds.includes(d)).map((d) => MON_FIRST.indexOf(d)),
    run = at.length >= 3 && at.every((x, i) => i === 0 || x === (at[i - 1] as number) + 1);
  const name = (i: number): string => DN[MON_FIRST[i] as number] ?? '';
  return run ? `${name(at[0] as number)} to ${name(at.at(-1) as number)}` : at.map(name).join(', ');
}
/**
 * The Settings row's value (batch D, Tom's review item 28: "None" counted work days only): what's set, kept short.
 * With work, its days and the wake time ("Work Mon to Fri · up 07:00", "Rota · up 07:00"); without, the wake and bed
 * times ("Up 07:00 · bed 22:30"), each the time most days have. "Not set" when nothing is.
 */
export function dayValue(): string {
  const c = cfg(),
    // The planner's own wake and bed markers (setup.ts wakeBed), never a block that only mentions bed.
    marks = MON_FIRST.map((d) => wakeBed(c.schedule[d] ?? [])),
    wake = mostOften(marks.flatMap((x) => (x.wake ? [x.wake] : []))),
    bed = mostOften(marks.flatMap((x) => (x.bed ? [x.bed] : []))),
    w = workNow(c),
    days = w.week.flatMap((x, d) => (x ? [d] : [])),
    work =
      w.mode === 'rota'
        ? 'Rota'
        : w.mode === 'weekly'
          ? 'Work changes weekly'
          : days.length
            ? `Work ${daysText(days)}`
            : '';
  if (work) return wake ? `${work} · up ${wake}` : work;
  return (
    [wake ? `Up ${wake}` : '', bed ? `${wake ? 'bed' : 'Bed'} ${bed}` : ''].filter(Boolean).join(' · ') || 'Not set'
  );
}

/** A row's time: a workout or study at no time shows its length (any time that day), else its time. */
function rowTime(b: Parameters<typeof timeOf>[0] & { kind: string; m?: number }): string {
  if (b.s || (b.kind !== 'gym' && b.kind !== 'study')) return timeOf(b);
  return b.m ? hm(b.m) : 'Any time';
}

/** "Workout 18:00 · Study 1 h 30 min · Easy run 07:00 · 5 more", for a weekday's row. `cardio`: the cardio and set
 *  sessions the usual week has on that weekday (set-up audit W12: the week Your week shows, not this week's left-overs;
 *  they come from the cardio plan, not the day's blocks). */
function summary(
  row: ReturnType<typeof weekRows>['rows'][number],
  cardio: readonly Planned[],
  daysOff = false,
): string {
  // "My days off" with a rota (walkthrough N4): the workouts move with the shifts, so no weekday claims one.
  const shown = row.blocks.filter(
    (b) => !row.hidden.includes(b.id) && b.kind !== 'note' && b.kind !== 'free' && !(daysOff && b.kind === 'gym'),
  );
  if (!shown.length && !cardio.length) return 'Nothing planned';
  const parts: string[] = [];
  if (!daysOff && row.workout && !row.hidden.includes(row.workout.id))
    parts.push(`Workout ${row.workout.s || ''}`.trim());
  if (row.studyMins && !row.blocks.some((b) => b.kind === 'study' && row.hidden.includes(b.id))) {
    // Its time, as the workout's (walkthrough, 31 Dec: Saturday's 10:00 was left out).
    const at = row.blocks.find((b) => b.kind === 'study' && !!b.s)?.s;
    parts.push(`Study ${at ? `${at}, ` : ''}${hm(row.studyMins)}`);
  }
  for (const x of cardio) parts.push(`${sessionName(x)} ${x.at ?? ''}`.trim());
  const rest = shown.filter((b) => b.kind !== 'gym' && b.kind !== 'study').length;
  if (rest) parts.push(`${rest} more`);
  return parts.join(' · ');
}

/** How the workout days sit against the targets, kindly: room to spare, or how many more the targets need. */
function checkLine(c: ReturnType<typeof weekRows>['check']): string {
  // Numbers in a sentence are words (I-int r1a #6).
  const n = words(c.gymDays),
    days = `${c.gymDays === 1 ? 'One workout day' : `${n.charAt(0).toUpperCase()}${n.slice(1)} workout days`}`,
    want = [
      `${words(c.lifts)} ${c.lifts === 1 ? 'workout' : 'workouts'}`,
      c.classes ? `${words(c.classes)} ${c.classes === 1 ? classNoun() : classesNoun()}` : '',
    ]
      .filter(Boolean)
      .join(' and ');
  if (c.short) return `${days} for ${want} a week: ${words(c.short)} more would fit them all.`;
  if (c.spare) return `${days} for ${want} a week, with room to spare.`;
  return `${days} for ${want} a week.`;
}

/** "Gym on Thursday overlaps your work or another plan that day.", or null. */
export function overlapLine(days: readonly number[]): string | null {
  if (!days.length) return null;
  const names = days.map(dayFull),
    list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
  return `Gym on ${list} overlaps your work or another plan that day.`;
}
export function Schedule(): ReactNode {
  const { rows, check } = weekRows(cfg()),
    train = cfg().settings.track.train,
    // The usual week, as Your week shows it (set-up audit W12): from the coming Monday.
    mon = lookMonday(),
    daysOff = !!exerciseOf(cfg()).plan?.split?.daysOff && offDaysNow() === 'rota',
    work = workNow(cfg()),
    overlap = overlapLine(
      gymOverlaps(cfg().schedule, (d) => {
        const s = workOn(work, addD(mon, (d + 6) % 7)).shift;
        return s ? [s] : [];
      }),
    );
  return (
    <>
      <NavBar title="Your day" />
      {/* Only with workouts or classes to fit (review of F1: a runner read "Zero workout days for zero workouts"). */}
      {train && (check.lifts > 0 || check.classes > 0) ? <p className="m0 hsub">{checkLine(check)}</p> : null}
      {/* Wake-up and bedtime once for every day (set-up audit C14); a day with its own keeps it (Edit a day). */}
      <div className="group fgroup daytimes">
        <TimeField recall label="Wake up" value={usualTime('wake')} onChange={(v) => setDayTimes('wake', v)} />
        <TimeField recall label="Go to bed" value={usualTime('bed')} onChange={(v) => setDayTimes('bed', v)} />
      </div>
      <div className="list group">
        <RowBtn title="Work" value={workValue()} chevron opener="page-work" onClick={() => go('more', 'work')} />
      </div>
      <section className="sgroup" aria-labelledby="wk-h">
        <h2 className="over" id="wk-h">
          Every week
        </h2>
        {/* Review of C5–C7: a gym block moved with its time can meet work or another plan; one line, never a block. */}
        {overlap ? <small className="foot">{overlap}</small> : null}
        {daysOff ? <small className="foot">{DAYS_OFF_LINE}</small> : null}
        <div className="list group">
          {rows.map((r) => (
            <RowBtn
              key={r.weekday}
              title={r.name}
              meta={summary(r, cardioSessionsOn(addD(mon, (r.weekday + 6) % 7)), daysOff)}
              chevron
              opener={`wd-${r.weekday}`}
              onClick={() => {
                setUi({ editingWeekday: r.weekday });
                go('more', 'weekday');
              }}
            />
          ))}
        </div>
      </section>
      {train ? (
        <div className="list group">
          <RowBtn
            title="Add a workout day"
            lead={<Dumbbell />}
            chevron
            haspopup
            opener="add-workout-day"
            onClick={() => openSheet({ k: 'addWorkoutDay' })}
          />
        </div>
      ) : null}
    </>
  );
}

/** Edit a day: one weekday's blocks for every week (pick another day above), add one, or copy the day to others. */
export function Weekday(): ReactNode {
  const c = cfg(),
    day = ui.editingWeekday;
  // Phase L3: with work hours stored, work is set on its own page, not as a block of the week.
  const hours = readWork(c.settings.work),
    list = (c.schedule[day] ?? [])
      .filter((b) => !(hours && isWorkBlock(b)))
      .sort((p, q) => (p.s || 'zz').localeCompare(q.s || 'zz'));
  return (
    <>
      <NavBar title="Edit a day" />
      {/* Measured, so on a small phone or with large text the days go two rows of 44px buttons (styles.css). */}
      <div className="daysbox">
        <RadioGrid
          items={WEEK.map((v) => ({ v, l: DN[v] ?? '', aria: dayFull(v) }))}
          value={day}
          onPick={(v) => setUi({ editingWeekday: v })}
          label="Day"
          className="seg days"
        />
      </div>
      <section className="sgroup" aria-labelledby="sch-h">
        <h2 className="over" id="sch-h">
          Every {dayFull(day)}
        </h2>
        <ul className="rows group">
          {list.length ? (
            list.map((b) => (
              <EditRow key={b.id} onTap={() => openSheet({ k: 'block', id: b.id, weekday: day })}>
                <span className="time">
                  {rowTime(b)} · {KINDS[b.kind]}
                </span>
                <span>{b.label}</span>
              </EditRow>
            ))
          ) : (
            <li className="row empty">Nothing on this day yet.</li>
          )}
          {hours ? (
            <li className="row">
              <button type="button" className="rowbtn" onClick={() => go('more', 'work')}>
                <span className="lbl">
                  <span className="time">Work</span>
                  <span>{hours.mode === 'same' ? shiftText(hours.week[day]) : 'Set in Work hours'}</span>
                </span>
                <ChevronRight />
              </button>
            </li>
          ) : null}
          <li className="row">
            <button type="button" className="rowbtn" onClick={() => openSheet({ k: 'addItem', weekday: day })}>
              <span className="lead">
                <Plus />
              </span>
              <span className="lbl">
                <span className="what">Add a block to every {dayFull(day)}</span>
              </span>
            </button>
          </li>
        </ul>
      </section>
      <div className="list group">
        <RowBtn
          title="Copy to other days…"
          lead={<Copy />}
          chevron
          haspopup
          opener="copy-days"
          onClick={() => openSheet({ k: 'copyDays', weekday: day })}
        />
      </div>
    </>
  );
}
