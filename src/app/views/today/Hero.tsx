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
  later30,
  nowItem,
  PROTEIN_OK,
  setsIn,
  suggestion,
} from '../../lib/plan.ts';
import { needsSetup } from '../../lib/areas.ts';
import { lastSubject, running, studyOn } from '../../lib/study.ts';
import { countable, stillOpen, timeline } from '../../lib/today.ts';
import { go, openSheet } from '../../lib/ui.ts';
import { RUN_MAX } from '../../lib/changes/day.ts';
import { figureTargets, spareGym, studyPlanned, trackingOn } from '../../lib/dated.ts';
import type { Planned } from '../../../shared/model/cardio.ts';
import { DayRing, RingKey } from '../../components/Rings.tsx';
import { runText, startedAt, useTick } from '../../components/StudyTimer.tsx';
import { HeroActions } from '../../components/ui.tsx';
import { NumberTiles } from '../../components/Charts.tsx';
import { shortHm } from '../../lib/words.ts';

/** One timed thing of the day: from the weekly plan (`base`), added to the day (`extra`), or a cardio session with a
 *  time that day (`cardio`, M1, 30 Dec), whose tick is `session`. */
interface Thing {
  kind: 'base' | 'extra' | 'cardio';
  id: string;
  label: string;
  s: string;
  e?: string;
  blockKind: Kind | 'cardio';
  session?: Planned;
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
/** The cardio sessions with a time today, not ticked (M1, 30 Dec): the one under way, else the next to start; and
 *  those whose time is over, still open as a block's would be (review of F1). One at no time is any time that day (Any
 *  time today) and is never the hero's. */
function timedCardio(d: string, hhmm: string): { it: (Thing & { current: boolean }) | null; open: Thing[] } {
  const runs: Thing[] = timeline(d).flatMap((x) =>
    x.k === 'cardio' && !x.done && !x.any && x.t && x.session
      ? [
          {
            kind: 'cardio' as const,
            id: x.id,
            label: x.label,
            s: x.t,
            e: x.e,
            blockKind: 'cardio' as const,
            session: x.session,
          },
        ]
      : [],
  );
  const end = (x: Thing): string => (x.e ? (x.e > x.s ? x.e : '24:00') : later30(x.s)),
    cur = runs.find((x) => x.s <= hhmm && hhmm < end(x)),
    next = runs.filter((x) => x.s >= hhmm).sort((p, q) => p.s.localeCompare(q.s))[0],
    open = runs.filter((x) => end(x) <= hhmm);
  return { it: cur ? { ...cur, current: true } : next ? { ...next, current: false } : null, open };
}
export function subjectOf(d: string, rec: Day, hhmm: string): Subject | null {
  if (d !== today() || rec.off) return null;
  // An area not set up yet has no made-up workout or study to start (first-run review, 14 Dec); nor is a Busy week's
  // workout left over once its targets are met pushed (M4, 30 Dec).
  const spare = spareGym(d),
    real = (x: { blockKind?: string }): boolean =>
      !(
        (x.blockKind === 'gym' && (needsSetup('exercise') || spare)) ||
        (x.blockKind === 'study' && needsSetup('study'))
      ),
    now = nowItem(d, hhmm),
    block = now && real(now) ? now : null,
    { it: run, open: runsOpen } = timedCardio(d, hhmm),
    // A timed run can be what is on now or next (M1): the one under way, else the one that starts first.
    it: (Thing & { current: boolean }) | null =
      !run || block?.current ? block : !block || run.current || run.s < block.s ? run : block,
    // One whose time is over is still open, as a gym or study block is (review of F1), in time order.
    open: Thing[] = [...stillOpen(d, hhmm).filter(real), ...runsOpen].sort((p, q) => p.s.localeCompare(q.s));
  if (it?.current) return { x: it, state: 'now', rest: open.map((o) => o.label) };
  // Something about to start (within 15 minutes) comes before what was left from earlier.
  if (it && nextIsSoon(it.s, hhmm)) return { x: it, state: 'next', rest: open.map((o) => o.label) };
  const [first, ...more] = open;
  if (first) return { x: first, state: 'open', rest: more.map((o) => o.label) };
  return it ? { x: it, state: 'next', rest: [] } : null;
}
/** The schedule row the hero is about (see keyOf in Timeline.tsx), so the row can be marked. */
export const subjectKey = (s: Subject | null): string | null =>
  s ? `${s.x.kind === 'base' ? 'b' : s.x.kind === 'cardio' ? 'c' : 'x'}${s.x.id}` : null;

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
const menuOf = (
  x: Thing,
  d: string,
): { k: 'blockMenu'; id: string } | { k: 'extra'; id: string } | { k: 'cardioLog'; d: string; id: string } =>
  // A cardio session's menu is its sheet, as its row's on Exercise (review of F1: one still open has "···").
  x.kind === 'cardio'
    ? { k: 'cardioLog', d, id: x.id }
    : x.kind === 'base' || x.blockKind === 'gym'
      ? { k: 'blockMenu', id: x.id }
      : { k: 'extra', id: x.id };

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

/**
 * The hero: an overline (Now, Next, Still open, Day off), the title, a line under it, the day ring (tap it for its key),
 * and the one button for it. A running study timer takes the card over. Day one is like any other day (end-to-end
 * review #17, 28 Dec: no getting-started list). Other days say how the day went or what is planned.
 */
export function Hero({ d, rec, hhmm, subj }: { d: string; rec: Day; hhmm: string; subj: Subject | null }): ReactNode {
  const c = dayCounts(d),
    isToday = d === today(),
    [key, setKey] = useState(false),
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
    tick = (t: Thing) => (): void => {
      if (t.session) A.toggleCardio(d, { id: t.id, act: t.session.act, type: t.session.type });
      else if (t.kind === 'base') A.tick(t.id);
      else A.tickExtra(t.id);
    },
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
    const all = timeline(d).filter(countable),
      left = all.filter((t) => 'done' in t && !t.done),
      // "else" only when something on the day had a time (persona round 2, item 9).
      hadTimed = all.some((t) => (t.k === 'block' || t.k === 'extra' || t.k === 'cardio') && !!t.t && !t.any);
    title =
      c.total && c.done === c.total
        ? 'Everything is done'
        : left.length && left.every((t) => t.k === 'habit')
          ? 'Just your habits left'
          : c.total
            ? hadTimed
              ? 'Nothing else is timed today'
              : 'Nothing at a set time today'
            : 'Nothing planned today';
  }
  // The one button. A coming item has none, except a workout (start it any time) and study about to start (the timer).
  let action: ReactNode = null;
  if (x && subj && !run) {
    if (x.blockKind === 'gym') action = <GymButton d={d} small={subj.state === 'open'} />;
    else if (x.blockKind === 'study' && subj.state !== 'open' && (subj.state === 'now' || nextIsSoon(x.s, hhmm)))
      // One main button (L1 r1a #3): the timer. "Mark as done", skipping and moving are in the row's menu, behind "···".
      action = (
        <HeroActions menuLabel="Skip or change" onMenu={() => openSheet(menuOf(x, d))}>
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
          onMenu={() => openSheet(menuOf(x, d))}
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
          ) : (
            <>
              {over ? <p className="over hl num">{over}</p> : null}
              <h2 id="day-h" className="daytitle">
                {title}
              </h2>
              {sub ? <p className="hsub num">{sub}</p> : null}
            </>
          )}
          <FestiveLine d={d} />
        </div>
        {/* Nothing to count (persona round 2, item 10): no ring, rather than 0 of 0. */}
        {rec.off || !c.total ? null : (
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
      {key && !rec.off && c.total ? <RingKey c={c} t={trackingOn(d)} id={keyId} spoken /> : null}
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
 * The day's key figures as a strip of tiles: protein against the target (with Just show my targets, the aim alone),
 * study done against what is planned, and brisk walking against a day's share of the weekly goal. Each only while its
 * area is tracked; none on a day off.
 */
export function Figures({ d, rec }: { d: string; rec: Day }): ReactNode {
  // A day gone by is measured against what it had then (Phase I): its areas, protein target and brisk goal.
  const ft = figureTargets(d),
    tr = ft.track;
  if (rec.off) return null;
  const tiles: { k: string; l: string; v: string; of: string; f?: number; ok: boolean }[] = [];
  // Just show my targets (batch E): "Protein aim 125 g", with nothing logged against it (no "0 /" and no bar).
  if (tr.food === 'aims' && ft.protein > 0)
    tiles.push({ k: 'eat', l: 'Protein aim', v: String(ft.protein), of: 'g', ok: false });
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
      // With its unit under an hour (set-up audit M12: "0 / 30").
      of: planned ? `/ ${shortHm(planned)}${planned < 60 ? ' min' : ''}` : done < 60 ? 'min' : '',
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
