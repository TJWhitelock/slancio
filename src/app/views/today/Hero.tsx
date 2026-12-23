// The top of Today: one hero card about the next thing to do, with the one button for it, and under it a strip of the
// day's key figures (protein, study, brisk walking). Design review 3.3 and mockup 1.
import { briskDaily } from '../../lib/activemins.ts';
import { FestiveLine } from '../../festive/Festive.tsx';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { dayFull, dow, hm, mins, today } from '../../../shared/model/dates.ts';
import { CLASS_ID } from '../../../shared/model/defaults.ts';
import type { Day, Kind } from '../../../shared/model/types.ts';
import * as A from '../../lib/actions.ts';
import { cfg } from '../../lib/docs.ts';
import {
  activeGym,
  cap,
  classNoun,
  dayCounts,
  foodTotals,
  nowItem,
  PROTEIN_OK,
  setsIn,
  suggestion,
} from '../../lib/plan.ts';
import { hasAnyData } from '../../lib/progress.ts';
import { needsSetup } from '../../lib/areas.ts';
import { starterItems } from '../../lib/reminders.ts';
import { lastSubject, running, studyOn } from '../../lib/study.ts';
import { countable, stillOpen, timeline } from '../../lib/today.ts';
import { go, openSheet } from '../../lib/ui.ts';
import { RUN_MAX } from '../../lib/changes/day.ts';
import { figureTargets, studyPlanned, trackingOn } from '../../lib/dated.ts';
import { DayRing, RingKey, StepRing } from '../../components/Rings.tsx';
import { runText, startedAt, useTick } from '../../components/StudyTimer.tsx';
import { HeroActions, TickBox } from '../../components/ui.tsx';
import { NumberTiles } from '../../components/Charts.tsx';
import { shortHm } from '../../lib/words.ts';

/** One timed thing of the day: from the weekly plan (`base`) or added to the day (`extra`). */
interface Thing {
  kind: 'base' | 'extra';
  id: string;
  label: string;
  s: string;
  e?: string;
  blockKind: Kind;
}
/** The name set-up gives a workout block: the workout's own name says more. */
const GYM_LABEL = 'Gym session';

/** Whether a coming item starts within 15 minutes, so its button can show before it begins. */
const nextIsSoon = (s: string, now: string): boolean => {
  const m = (x: string): number => Number(x.slice(0, 2)) * 60 + Number(x.slice(3, 5));
  return /^\d\d:\d\d$/.test(s) && m(s) - m(now) <= 15 && m(s) >= m(now);
};

/**
 * What the hero is about: what is happening now; else what starts within 15 minutes; else the first thing whose time
 * has passed and is still open; else the next thing to come. `rest` is what else is still open from earlier. Only for today, and never on a day off.
 */
export interface Subject {
  x: Thing;
  state: 'now' | 'open' | 'next';
  rest: string[];
}
export function subjectOf(d: string, rec: Day, hhmm: string): Subject | null {
  if (d !== today() || rec.off) return null;
  // An area not set up yet has no made-up workout or study to start (first-run review, 14 Dec).
  const real = (x: { blockKind?: string }): boolean =>
      !((x.blockKind === 'gym' && needsSetup('exercise')) || (x.blockKind === 'study' && needsSetup('study'))),
    now = nowItem(d, hhmm),
    it = now && real(now) ? now : null,
    open = stillOpen(d, hhmm).filter(real);
  if (it?.current) return { x: it, state: 'now', rest: open.map((o) => o.label) };
  // Something about to start (within 15 minutes) comes before what was left from earlier.
  if (it && nextIsSoon(it.s, hhmm)) return { x: it, state: 'next', rest: open.map((o) => o.label) };
  const [first, ...more] = open;
  if (first) return { x: first, state: 'open', rest: more.map((o) => o.label) };
  return it ? { x: it, state: 'next', rest: [] } : null;
}
/** The schedule row the hero is about (see keyOf in Timeline.tsx), so the row can be marked. */
export const subjectKey = (s: Subject | null): string | null =>
  s ? `${s.x.kind === 'base' ? 'b' : 'x'}${s.x.id}` : null;

/** The workout a gym block stands for on day `d`: the one chosen, or the one up next. */
function workoutOf(d: string): { name: string; sub: string } {
  const g = activeGym(d),
    choice = g?.choice || suggestion(d).choice,
    w = cfg().workouts[choice];
  if (choice === CLASS_ID) return { name: cap(classNoun()), sub: '' };
  return w
    ? {
        name: w.name,
        sub: [`${w.items.length} exercises`, w.mins ? `about ${w.mins} min` : ''].filter(Boolean).join(' · '),
      }
    : { name: 'Workout', sub: '' };
}

/** A timed thing's "···" menu: the row's. A workout moved to the day is the day's workout: its menu is the workout's
 *  (Phase I). */
const menuOf = (x: Thing): { k: 'blockMenu'; id: string } | { k: 'extra'; id: string } =>
  x.kind === 'base' || x.blockKind === 'gym' ? { k: 'blockMenu', id: x.id } : { k: 'extra', id: x.id };

/** The one button for a gym block: start the workout (or log the class), or go back to the one under way. */
function GymButton({ d, small = false }: { d: string; small?: boolean }): ReactNode {
  const cls = small ? 'btn sm' : 'btn',
    ag = activeGym(d);
  if (!ag) {
    const sg = suggestion(d);
    return (
      <button type="button" className={cls} onClick={() => A.train(sg.choice)}>
        {sg.choice === CLASS_ID ? `Log ${classNoun()}` : 'Start workout'}
      </button>
    );
  }
  return (
    <button type="button" className={cls} onClick={() => (ag.choice === CLASS_ID ? go('gym') : A.resumeWorkout(d))}>
      {ag.choice === CLASS_ID ? 'Open Exercise' : setsIn(ag) ? 'Carry on with the workout' : 'Open the workout'}
    </button>
  );
}

/** How many getting-started steps show before "2 more" (L1 r1a #9: the whole list pushed the schedule off the
 *  screen). */
const STARTER_SHOWN = 2;
/** Day one: the getting-started list, each item ticked off as it is done. The steps still to do come first, two of
 *  them, then "2 more" to see the rest. */
function StarterList({ few = STARTER_SHOWN }: { few?: number }): ReactNode {
  const all = starterItems(),
    items = [...all.filter((x) => !x.on), ...all.filter((x) => x.on)],
    [more, setMore] = useState(false),
    shown = more ? items : items.slice(0, few),
    left = items.length - shown.length;
  return (
    <>
      {/* biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none */}
      <ul className="starter" role="list" id="starter-list">
        {shown.map((x) => (
          <li key={x.l} className={x.on ? 'on' : ''}>
            <TickBox on={x.on} />
            <span>
              {x.l}
              <span className="sr">{x.on ? ', done' : ', not done yet'}</span>
            </span>
          </li>
        ))}
      </ul>
      {left > 0 || more ? (
        <button
          type="button"
          className="btn text sm self-start"
          aria-expanded={more}
          aria-controls="starter-list"
          onClick={() => setMore(!more)}
        >
          {more ? 'Show fewer' : `${left} more`}
        </button>
      ) : null}
    </>
  );
}

/**
 * The hero: an overline (Now, Next, Still open, Day off), the title, a line under it, the day ring (tap it for its key),
 * and the one button for it. A running study timer takes the card over. On day one, before anything is logged, the
 * title is "Start here" with the getting-started list, and the next thing sits under it. Other days say how the day
 * went or what is planned.
 */
export function Hero({ d, rec, hhmm, subj }: { d: string; rec: Day; hhmm: string; subj: Subject | null }): ReactNode {
  const c = dayCounts(d),
    isToday = d === today(),
    [key, setKey] = useState(false),
    // A day off leads even on day one: nothing is asked of it, not even getting started.
    fresh = isToday && !rec.off && !hasAnyData(),
    run = isToday ? running(d) : null,
    stopRef = useRef<HTMLButtonElement>(null),
    hadRun = useRef(!!run),
    want = useRef(false);
  useTick(!!run);
  // Starting or stopping the timer here swaps buttons: keep the focus in the card. Only after a tap here (not when the
  // other phone starts or stops it), and without scrolling the page.
  const mine = (f: () => void) => (): void => {
    want.current = true;
    f();
  };
  useEffect(() => {
    if (want.current) {
      want.current = false;
      if (hadRun.current !== !!run && (document.activeElement === document.body || !document.activeElement)) {
        if (run) stopRef.current?.focus({ preventScroll: true });
        else {
          const h = document.getElementById('day-h');
          if (h) {
            if (!h.hasAttribute('tabindex')) h.tabIndex = -1;
            h.focus({ preventScroll: true });
          }
        }
      }
    }
    hadRun.current = !!run;
  });
  const x = subj?.x,
    tick = (t: Thing) => (): void => (t.kind === 'base' ? A.tick(t.id) : A.tickExtra(t.id)),
    gym = x?.blockKind === 'gym' ? workoutOf(d) : null;
  // What the card says: an overline, the title and a line under it.
  let over = '',
    title = '',
    sub = '';
  if (rec.off) {
    over = 'Day off';
    title = rec.off;
    sub = isToday ? 'Nothing needs doing today' : 'Nothing needs doing';
  } else if (x && subj) {
    over =
      subj.state === 'now'
        ? `Now · ${x.s}${x.e ? `–${x.e}` : ''}`
        : subj.state === 'open'
          ? `Still open · ${x.s}`
          : `Next · ${x.s}`;
    title = gym ? gym.name : x.label;
    const long = x.blockKind === 'study' ? mins(x.s, x.e) : 0;
    sub = (
      gym
        ? // The block's own name only when someone gave it one: "Gym session" says nothing the title doesn't.
          [gym.name === x.label || x.label === GYM_LABEL ? '' : x.label, gym.sub]
        : [subj.state !== 'now' && x.e ? `Until ${x.e}` : '', long ? hm(long) : '']
    )
      .filter(Boolean)
      .join(' · ');
  } else if (!isToday) {
    // Another day: its name, and how it went (kindly: it can still be ticked) or what is planned.
    title = dayFull(dow(d));
    sub = !c.total
      ? 'Nothing planned'
      : d > today()
        ? `${c.total} planned`
        : c.done
          ? `${c.done} of ${c.total} ticked off`
          : 'Nothing ticked off. You can still tick things here.';
  } else {
    const left = timeline(d).filter((t) => countable(t) && 'done' in t && !t.done);
    title =
      c.total && c.done === c.total
        ? 'Everything is done'
        : left.length && left.every((t) => t.k === 'habit')
          ? 'Just your habits left'
          : c.total
            ? 'Nothing else is timed today'
            : 'Nothing planned today';
  }
  // The one button. A coming item has none, except a workout (start it any time) and study about to start (the timer).
  let action: ReactNode = null;
  if (x && subj && !run) {
    if (x.blockKind === 'gym') action = <GymButton d={d} small={subj.state === 'open'} />;
    else if (x.blockKind === 'study' && subj.state !== 'open' && (subj.state === 'now' || nextIsSoon(x.s, hhmm)))
      // One main button (L1 r1a #3): the timer. "Mark as done", skipping and moving are in the row's menu, behind "···".
      action = (
        <HeroActions menuLabel="Skip or change" onMenu={() => openSheet(menuOf(x))}>
          <button type="button" className="btn" onClick={mine(() => A.startStudy(x.id, lastSubject(d)))}>
            Start timer
          </button>
        </HeroActions>
      );
    else if (subj.state !== 'next')
      action = (
        <button type="button" className={subj.state === 'open' ? 'btn sm' : 'btn wide'} onClick={tick(x)}>
          Mark as done
        </button>
      );
    // Something left from earlier, or a workout (whose row has no "···"): its button, and a way to skip or change it
    // (the row's menu), behind "···" beside the one main button (Phase L1).
    if (subj.state === 'open' || x.blockKind === 'gym')
      action = (
        <HeroActions
          menuLabel="Skip or change"
          small={subj.state === 'open'}
          // A workout moved to the day is the day's workout: its menu is the workout's (Phase I).
          onMenu={() => openSheet(menuOf(x))}
        >
          {action}
        </HeroActions>
      );
  }
  const when = isToday ? 'today' : 'on this day',
    keyId = `ringkey-${d}`,
    rest = subj?.rest ?? [];
  return (
    <section className="card hero todayhero" aria-labelledby="day-h">
      <div className="herohead">
        <div className="herotext">
          {run ? (
            <>
              <p className="over hl">Study timer</p>
              <h2 id="day-h" className="daytitle">
                {run.sub || 'Studying'}
              </h2>
            </>
          ) : fresh ? (
            <h2 id="day-h" className="daytitle">
              Start here
            </h2>
          ) : (
            <>
              {over ? <p className="over hl num">{over}</p> : null}
              <h2 id="day-h" className="daytitle">
                {title}
              </h2>
              {sub ? <p className="hsub num">{sub}</p> : null}
            </>
          )}
          {/* Not on a first day's Start here (readiness P11): the steps come first. */}
          {fresh && !run ? null : <FestiveLine d={d} />}
        </div>
        {fresh && !run ? (
          // Day one counts the getting-started steps, as the list under it does (L1 r1a #9).
          <StepRing done={starterItems().filter((x) => x.on).length} total={starterItems().length} />
        ) : rec.off ? null : (
          <button
            type="button"
            className="ringbtn"
            aria-expanded={key}
            aria-controls={key ? keyId : undefined}
            aria-label={`${c.done} of ${c.total} done ${when}`}
            onClick={() => setKey(!key)}
          >
            <DayRing c={c} t={trackingOn(d)} count when={when} />
          </button>
        )}
      </div>
      {key && !rec.off && !(fresh && !run) ? <RingKey c={c} t={trackingOn(d)} id={keyId} spoken /> : null}
      {/* Something on now keeps its button in view (L1 r2 #7: at 320px it fell below the fold): one step, then "3 more". */}
      {fresh && !run ? <StarterList few={subj?.state === 'now' ? 1 : STARTER_SHOWN} /> : null}
      {run ? (
        <div className="studying">
          <span className="sr">Studying</span>
          <b className="bigtime num" role="timer" aria-live="off">
            <span className="sr">Time so far: </span>
            {runText(Date.now() - run.at)}
          </b>
          {run.day !== d || Date.now() - run.at > RUN_MAX * 60000 ? (
            <small>
              Started {startedAt(run)}.
              {Date.now() - run.at > RUN_MAX * 60000 ? ' Stopping logs 12 hours, the most a session counts for.' : ''}
            </small>
          ) : null}
          <div className="btns fill">
            <button type="button" className="btn" ref={stopRef} onClick={mine(() => A.stopStudy())}>
              Stop and log
            </button>
            <button type="button" className="btn tonal" onClick={() => go('study')}>
              Open Study
            </button>
          </div>
        </div>
      ) : null}
      {/* On day one the next thing comes under the list, so the list leads. */}
      {fresh && !run && x ? (
        <div className="next">
          <span className="over hl num">{over}</span>
          <b>{title}</b>
        </div>
      ) : null}
      {rest.length ? (
        <p className="hsub also">
          {subj?.state === 'open' ? 'Also open: ' : 'Still open: '}
          {rest.join(', ')}
        </p>
      ) : null}
      {run ? null : action}
    </section>
  );
}

export { shortHm } from '../../lib/words.ts';

/**
 * The day's key figures as a strip of tiles: protein against the target, study done against what is planned, and brisk
 * walking against a day's share of the weekly goal. Each only while its area is tracked; none on a day off.
 */
export function Figures({ d, rec }: { d: string; rec: Day }): ReactNode {
  // A day gone by is measured against what it had then (Phase I): its areas, protein target and brisk goal.
  const ft = figureTargets(d),
    tr = ft.track;
  if (rec.off) return null;
  const tiles: { k: string; l: string; v: string; of: string; f: number; ok: boolean }[] = [];
  if (tr.food === 'mfp' && ft.protein > 0) {
    const p = Math.round(foodTotals(d).p);
    tiles.push({
      k: 'eat',
      l: 'Protein',
      v: String(p),
      of: `/ ${ft.protein} g`,
      f: p / ft.protein,
      ok: p >= ft.protein * PROTEIN_OK,
    });
  }
  if (tr.study) {
    // What was planned that day, kept in the ledger once the day is frozen (I-int r3 #1).
    const planned = studyPlanned(d),
      done = studyOn(d);
    tiles.push({
      k: 'study',
      l: 'Study',
      v: shortHm(done),
      of: planned ? `/ ${shortHm(planned)}` : done < 60 ? 'min' : '',
      f: planned ? done / planned : done ? 1 : 0,
      ok: planned > 0 && done >= planned,
    });
  }
  // Brisk minutes are a weekly figure from 14 Dec (activity.ts): no daily tile.
  if (tr.habits && ft.showBrisk && briskDaily(d)) {
    const goal = Math.max(5, Math.round(ft.brisk / 7 / 5) * 5),
      v = rec.brisk ?? 0;
    tiles.push({ k: 'move', l: 'Brisk', v: String(v), of: `/ ${goal} min`, f: v / goal, ok: v >= goal });
  }
  return <NumberTiles tiles={tiles.map((t) => ({ ...t, area: t.k }))} />;
}
