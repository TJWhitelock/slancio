// Today's schedule as a timeline: a time column, a tick (or a dot for notes), the title with a line under it, and the
// row's "···" menu. Done rows stay where they are, ticked and dimmed. On today, a line marks now. Row is also used by
// the Study tab.
import { macroBy } from '../../lib/macroby.ts';
import { inDist } from '../../lib/units.ts';
import { actName, logDist } from '../../lib/cardiowords.ts';
import {
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  useEffect,
  useRef,
} from 'react';
import { fmtD, hm, today } from '../../../shared/model/dates.ts';
import { LEAVE_ID, shiftMins, WORK_ID } from '../../../shared/model/work.ts';
import { CLASS_ID } from '../../../shared/model/defaults.ts';
import type { Block, Day, DaySlot } from '../../../shared/model/types.ts';
import * as A from '../../lib/actions.ts';
import { cfg, readDay } from '../../lib/docs.ts';
import { logRoute } from '../../lib/logfood.ts';
import { skipNote } from '../../lib/weekplan.ts';
import { movableOn } from '../../lib/exercise.ts';
import {
  activeGym,
  blockMinutes,
  cap,
  classNoun,
  foodTotals,
  isReminder,
  isWorkout,
  suggestion,
  weekStats,
} from '../../lib/plan.ts';
import { type Item, nowAt } from '../../lib/today.ts';
import { isWork, WORK_END, withFinishWork } from '../../lib/dayplan.ts';
import { go, openDay, openSheet } from '../../lib/ui.ts';
import { needsSetup } from '../../lib/areas.ts';
import { At, InfoRow, Meta, TickBox, TickRow } from '../../components/ui.tsx';
import { ChevronRight } from '../../components/icons.tsx';
import { type SwipeAct, type SwipeSpec, useSwipe } from '../../components/swipe.tsx';
import { HabitRow, habitName, habitSub } from './Habits.tsx';
import { words } from '../../lib/words.ts';
import { spareGym, trackingOn, waitingOn } from '../../lib/dated.ts';
import { blockStudied } from '../../lib/studyplans.ts';
import { range } from '../../lib/studylog.ts';
import { mealWhen } from '../../lib/mealtimes.ts';
import { slotNameOn } from '../../lib/eats.ts';

/** "Until 17:30", or the block's own words for when it is ("After work") when it has no start time. */
const until = (b: { s?: string; e?: string; txt?: string }): string =>
  !b.s && b.txt ? b.txt : b.e ? `Until ${b.e}` : '';
const line = (...parts: (string | false | undefined)[]): string => parts.filter(Boolean).join(' · ');

/**
 * Press and hold (or the context-menu key, or a right click) to open a row's menu, for rows whose tap does something
 * else. A hold opens it once and the tap that ends the hold does nothing more.
 */
function useHold(open: () => void) {
  const t = useRef<ReturnType<typeof setTimeout> | undefined>(undefined),
    fired = useRef(false),
    at = useRef({ x: 0, y: 0 });
  const stop = (): void => clearTimeout(t.current);
  // A hold still timing when the row goes (a new day drawn) must not open a menu afterwards.
  useEffect(() => () => clearTimeout(t.current), []);
  return {
    onPointerDown: (e: ReactPointerEvent): void => {
      // Any new press starts afresh (a hold whose release landed on the menu that opened never got its click).
      fired.current = false;
      if (e.button !== 0) return;
      at.current = { x: e.clientX, y: e.clientY };
      stop();
      t.current = setTimeout(() => {
        fired.current = true;
        open();
      }, 500);
    },
    // A finger that moves is scrolling, not holding.
    onPointerMove: (e: ReactPointerEvent): void => {
      if (Math.hypot(e.clientX - at.current.x, e.clientY - at.current.y) > 10) stop();
    },
    // A key press is never the end of a hold: after a hold whose release landed on the menu (so no click came), Enter
    // and the context-menu key work again.
    onKeyDown: (): void => {
      fired.current = false;
    },
    onPointerUp: stop,
    onPointerLeave: stop,
    onPointerCancel: stop,
    onContextMenu: (e: ReactMouseEvent): void => {
      e.preventDefault();
      stop();
      if (!fired.current) open();
    },
    onClickCapture: (e: ReactMouseEvent): void => {
      if (!fired.current) return;
      fired.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
  };
}

/** The name set-up gives a workout block: the workout's own name says more, so this one is not repeated. */
const GYM_LABEL = 'Gym session';

/** Delete, from a swipe: it asks first, in a sheet of its own, as the row menu's Delete does. */
const deleteAct = (id: string): SwipeAct => ({
  l: 'Delete',
  tone: 'bad',
  on: () => openSheet({ k: 'deleteBlock', id }),
});
/**
 * A schedule block's swipe, mirroring its row menu (BlockMenuSheet): right ticks it; left offers Skip today, Move…
 * (study, to another day this week) and Delete. A reminder or a spare slot can't be ticked or skipped: Delete only.
 */
function blockSwipe(b: Block, done: boolean, d: string): SwipeSpec {
  const tickable = b.kind !== 'gym' && !isReminder(b.kind);
  return {
    ...(tickable ? { tick: { on: done, act: () => A.tick(b.id) } } : {}),
    acts: [
      ...(tickable ? [{ l: 'Skip today', tone: 'plain' as const, on: () => A.skipToday(b.id) }] : []),
      ...(tickable && b.kind === 'study' ? [moveAct(b.id, d)] : []),
      deleteAct(b.id),
    ],
  };
}
/** Move…, from a swipe: just this week or every week, then the day (Phase I), as in the row menu. */
const moveAct = (id: string, d: string): SwipeAct => ({
  l: 'Move…',
  tone: 'mid',
  on: () => openSheet({ k: 'move', id, d }),
});

/**
 * The workout row, titled with the workout. Today, a tap opens Train (where it starts) and a hold opens the row's menu
 * (skip, move, edit every week); the hero's "Skip or change" opens the same menu. Not training: done, with Undo in place.
 * A workout starts only on today, so on another day a workout not chosen is information ("Planned: Lower A"), and a tap
 * opens the menu; one logged on that day still opens, to see its sets.
 */
function GymRow({
  b,
  d,
  t,
  cls,
  swipe,
  extra = false,
}: {
  b: Block;
  d: string;
  /** Where the row sits: when the workout really started (Phase L3), else its planned time. */
  t: string;
  cls: string;
  swipe: boolean;
  /** A workout moved here, or added for this day: the day's workout all the same (Phase I), with no weekly Delete. */
  extra?: boolean;
}): ReactNode {
  const a = activeGym(d),
    g = a?.choice ? a : undefined,
    on = d === today(),
    W = cfg().workouts,
    lifts = weekStats(d).liftTarget,
    menu = (): void => openSheet({ k: 'blockMenu', id: b.id }),
    hold = useHold(menu),
    own = b.label !== GYM_LABEL && b.label,
    rest = on ? 'Not training today' : 'No workout this day',
    // A Busy week's workout left over once its targets are met (M4, 30 Dec).
    opt = spareGym(d) && 'Nice to do';
  // A workout not chosen yet swipes open on its menu's options (no tick: a workout is ticked off by finishing it). A
  // different workout is offered only on today: a workout starts or changes only on the day.
  const sw = useSwipe(
    swipe && !a?.choice
      ? {
          acts: [
            {
              l: on ? 'Not training' : 'No workout',
              label: rest,
              tone: 'plain',
              // Sets already logged would go: the menu asks first, so it opens instead.
              on: () => (A.setsLogged() ? menu() : A.train('none')),
            },
            ...(on
              ? [
                  {
                    l: 'Different workout',
                    label: 'Different workout today',
                    tone: 'mid' as const,
                    on: () => openSheet({ k: 'changeSession' }),
                  },
                ]
              : []),
            moveAct(b.id, d),
            ...(extra ? [] : [deleteAct(b.id)]),
          ],
        }
      : undefined,
  );
  if (g?.choice === 'none')
    return (
      <li className={`row gym done${cls}`}>
        <At at={t} />
        <TickBox on />
        <span className="lbl">
          <span className="what">{rest}</span>
          <small>
            That is fine.
            {lifts === 1
              ? ' Any one day a week works.'
              : lifts > 1 && lifts < 7
                ? ` Any ${words(lifts)} days a week works.`
                : ''}
          </small>
        </span>
        <button type="button" className="btn tonal sm" onClick={() => A.train('')}>
          Undo
        </button>
      </li>
    );
  const sg = g ? null : suggestion(d),
    choice = g?.choice ?? sg?.choice ?? '',
    w = W[choice],
    nm = choice === CLASS_ID ? cap(classNoun()) : (w?.name ?? 'Workout');
  if (!g && !on)
    return (
      <li className={`row gym${cls}${sw.cls}`} {...sw.li}>
        <button type="button" className="rowbtn" aria-haspopup="dialog" onClick={menu}>
          <At at={t} />
          <TickBox on={false} />
          <span className="lbl">
            <span className="what">{b.label}</span>
            <Meta
              area="train"
              sub={line(until(b), d > today() ? `Planned: ${nm}` : `Planned: ${nm}, no sets logged`, opt)}
            />
          </span>
        </button>
        {sw.trays}
      </li>
    );
  // Phase L3: a workout timed in the app says when it really happened; one ticked off without the timer (the class,
  // or a workout finished another way) keeps its planned time until "When did you go?" gives it one, in its menu.
  const real = g?.s
      ? g.done && g.e && g.e !== g.s
        ? `${range(g.s, g.e)} · ${hm(shiftMins({ s: g.s, e: g.e }))}`
        : g.done
          ? `At ${g.s}`
          : `Started ${g.s}`
      : '',
    when = !!g?.done && (g.choice === CLASS_ID || !(g.s && g.e));
  return (
    <li className={`row gym${g?.done ? ' done' : ''}${cls}${sw.cls}`} {...sw.li}>
      <button
        type="button"
        className="rowbtn"
        // A workout under way opens full screen; anything else (done, the class, not started) opens Train.
        onClick={() => A.resumeWorkout(d)}
        // Only a workout not yet chosen has a menu (as before): skip it, move it, edit every week. So does one chosen
        // for a day to come by an older version, to clear it before its day (L1 r1b #5), and (Phase L3) one ticked off
        // without the timer, for "When did you go?".
        {...(g && !(d > today() && isWorkout(g.choice)) && !when
          ? {}
          : { ...hold, 'aria-description': 'Press and hold for more' })}
      >
        <At at={t} />
        <TickBox on={!!g?.done} />
        <span className="lbl">
          <span className="what">{nm}</span>
          <Meta
            area="train"
            sub={
              g
                ? // A workout chosen ahead (by an older version) is planned, as the day's row under it says (L1 r2 #5).
                  line(
                    own,
                    real || until(b),
                    g.done
                      ? real && g.e
                        ? ''
                        : 'Done'
                      : on
                        ? real
                          ? ''
                          : 'Under way'
                        : d > today()
                          ? 'Planned'
                          : 'Not finished',
                  )
                : line(own, until(b), w ? `${w.items.length} exercises` : '', sg?.warn, opt)
            }
          />
        </span>
        <ChevronRight />
      </button>
      {sw.trays}
    </li>
  );
}

const NONE: ReadonlySet<string> = new Set();
/** One item of the day as a row. `next` marks the row the hero is about. Also used by the Study tab (without `plan`,
 *  so its rows keep their ticks and menus). */
export function Row({
  x,
  d,
  rec,
  next = false,
  swipe = false,
  readOnly = false,
  plain = false,
  firstOfKind = false,
  plan = false,
  movable = NONE,
}: {
  /** Today as a day plan to read (owner, 16 Dec, option A): meals, study and cardio open their own tab, where they are
   *  chosen and ticked, and say "Logged" or "Done" here; work is Start work and Finish work; markers open nothing.
   *  What lives only on Today (habits, other blocks, things added for the day) keeps its tick. */
  plan?: boolean;
  /** The day's first row of its kind (meal, workout or study): an area not set up yet says so once, there. */
  firstOfKind?: boolean;
  x: Item;
  d: string;
  rec: Day;
  next?: boolean;
  /** Rows on Today can be swiped (Study's copies of them can't). */
  swipe?: boolean;
  /** A day saved as it was (frozen in the plan's history): shown, never changed (Phase I). */
  readOnly?: boolean;
  /** O5: the cardio sessions on a day to come that Move… just this week can move (worked out once for the day). */
  movable?: ReadonlySet<string>;
  /** With readOnly, a day before the plan's start (Tom, 30 Dec): the plan's row to read (ReadRow). */
  plain?: boolean;
}): ReactNode {
  const cls = next ? ' next' : '';
  if (readOnly) return plain ? <ReadRow x={x} d={d} /> : <SavedRow x={x} d={d} />;
  if (plan) {
    const p = planRow(x, d, cls, movable);
    if (p !== undefined) return p;
  }
  // Phase L3: the day's work, from the work hours: its menu changes work on that day only.
  if (x.k === 'marker' && !x.extra && (x.b.id === WORK_ID || x.b.id === LEAVE_ID))
    return (
      <InfoRow
        kind="note"
        at={x.b.s}
        label={x.label}
        sub={until(x.b) || undefined}
        onMenu={() => openSheet({ k: 'workDay', d })}
        // Anchors of the day (combined review, 14 Dec): a thin line, as they can't be ticked.
        className={`anchor${cls}`}
      />
    );
  if (x.k === 'marker')
    return (
      <InfoRow
        kind={x.b.kind === 'free' ? 'free' : 'note'}
        at={x.b.s}
        label={x.label}
        sub={line(until(x.b), x.b.kind === 'free' && !/free/i.test(x.label) && 'Free time') || undefined}
        onMenu={() => openSheet(x.extra ? { k: 'extra', id: x.b.id } : { k: 'blockMenu', id: x.b.id })}
        className={`anchor${cls}`}
        swipe={
          !swipe
            ? undefined
            : x.extra
              ? { acts: [{ l: 'Remove', label: 'Remove from today', tone: 'bad', on: () => A.removeExtra(x.b.id) }] }
              : blockSwipe(x.b, false, d)
        }
      />
    );
  // A first run (combined review, 14 Dec): an area not set up yet is one quiet line where its first row would be,
  // with no made-up time or plan to tick (first-run review, 14 Dec); its other rows aren't shown. A day before it was
  // set up keeps its rows hidden, as they weren't counted (follow-ups, 14 Dec); the line only while still to set up.
  if (x.k === 'block' && !x.skip && (x.b.kind === 'gym' || x.b.kind === 'study')) {
    const area = x.b.kind === 'gym' ? 'exercise' : 'study';
    if (waitingOn(area, d)) return firstOfKind && needsSetup(area) ? <SetupLine area={area} /> : null;
  }
  if (x.k === 'block') {
    const b = x.b;
    if (x.skip) {
      // A workout's note and Undo come from the week's logic (Phase I): "Starts next week" (the plan's own, no Undo),
      // hidden when set aside for one moved in, and Undo only when it can really go back; Undo puts both halves of a
      // swap back. Other blocks keep the simple skip.
      const note = b.kind === 'gym' ? skipNote(rec, b.id, { d, today: today(), cfg: cfg(), dayOf: readDay }) : null;
      if (note && !note.show) return null;
      const text = note?.text ?? (x.skip.to ? `Moved to ${fmtD(x.skip.to)}` : 'Skipped today'),
        undo = note ? note.undo : true;
      return (
        <li className="row moved">
          <At at={b.s} />
          <TickBox on={false} variant="dotted" />
          <span className="lbl">
            <span className="what">{b.label}</span>
            <small>{text}</small>
          </span>
          {undo && !readOnly ? (
            <button
              type="button"
              className="btn tonal sm"
              onClick={() => (b.kind === 'gym' ? A.unmoveWorkout(d, b.id) : A.unskip(b.id))}
              aria-label={`Undo ${x.skip.to ? 'moving' : 'skipping'} ${b.label}`}
            >
              Undo
            </button>
          ) : null}
        </li>
      );
    }
    if (b.kind === 'gym') return <GymRow b={b} d={d} t={x.t} cls={cls} swipe={swipe} />;
    // A ticked study block shows the time actually logged (it can be corrected from its menu). Phase L5/L3: a block is
    // a window, not an amount: "Studied 2 h · 18:00–20:00" when the timer (or Log time) gave real times, never "1 h
    // left"; the row sits at the time study really began.
    const tk = x.done ? rec.t?.[b.id] : undefined,
      m = tk && b.kind === 'study' ? (tk.m ?? blockMinutes(b)) : blockMinutes(b),
      studied = tk && b.kind === 'study' && tk.s ? blockStudied(d, b.id) : null;
    return (
      <TickRow
        on={x.done}
        onTap={() => A.tick(b.id)}
        onMenu={() => openSheet({ k: 'blockMenu', id: b.id })}
        label={b.label}
        at={x.t}
        // A length never splits across lines ("1 / h").
        sub={
          (studied
            ? studied.text
            : line(
                // "When did you go?" gave it a time (Phase L3): that, in place of the planned one.
                tk?.s && tk.e && b.kind !== 'study' ? range(tk.s, tk.e) : until(b),
                b.kind === 'study' && m > 0 && hm(m).replace(/ /g, '\u00a0'),
                b.kind === 'optional' && 'Nice to do',
              )) || undefined
        }
        area={b.kind === 'study' ? 'study' : undefined}
        className={cls.trim() || undefined}
        swipe={swipe ? blockSwipe(b, x.done, d) : undefined}
      />
    );
  }
  if (x.k === 'extra') {
    const e = x.x;
    // A workout moved here (or added for the day) is the day's workout: the workout row, finished on Train.
    if (e.kind === 'gym' && !readOnly)
      return (
        <GymRow
          b={{ id: e.id, s: e.s, e: e.e, label: e.label, kind: 'gym' }}
          d={d}
          t={x.t}
          cls={cls}
          swipe={swipe}
          extra
        />
      );
    // Study done outside any block (Phase L5): its own row at the times it really happened, "21:10–21:55 · 45 min".
    const session = e.kind === 'study' && !!e.done && !!e.s && !!e.e;
    return (
      <TickRow
        on={x.done}
        onTap={() => A.tickExtra(e.id)}
        onMenu={() => openSheet({ k: 'extra', id: e.id })}
        at={e.s}
        label={e.label}
        sub={
          session
            ? line(range(e.s, e.e), e.mins > 0 && hm(e.mins))
            : line(
                until(e),
                e.kind === 'study' && e.mins > 0 && hm(e.mins),
                e.kind === 'optional' && 'Nice to do',
                e.from ? `Moved from ${fmtD(e.from)}` : 'Just today',
              )
        }
        area={e.kind === 'study' ? 'study' : undefined}
        className={cls.trim() || undefined}
        // Something added to this day only: removed from its menu ("Remove from today", with Undo), so here too.
        swipe={
          swipe
            ? {
                tick: { on: x.done, act: () => A.tickExtra(e.id) },
                acts: [{ l: 'Remove', label: 'Remove from today', tone: 'bad', on: () => A.removeExtra(e.id) }],
              }
            : undefined
        }
      />
    );
  }
  // Meals have no clock time (Phase L3): they sit by part of the day, and show a time only once had.
  // A Nutrition not set up yet (review r1 M4): each meal a placeholder.
  // Said once, on the day's first meal (polish review: not four times).
  if (x.k === 'meal' && waitingOn('diet', d))
    return firstOfKind && needsSetup('diet') ? <SetupLine area="diet" /> : null;
  if (x.k === 'meal') return <MealRow slot={x.slot} d={d} part readOnly={readOnly} />;
  if (x.k === 'cardio') return <CardioRow x={x} d={d} cls={cls} />;
  if (x.k === 'mfp') {
    const ft = foodTotals(d);
    return (
      <li className={`row${x.done ? ' done' : ''}`}>
        <button type="button" className="rowbtn" aria-haspopup="dialog" onClick={() => openSheet({ k: 'mfp' })}>
          <At at="" />
          <TickBox on={x.done} />
          <span className="lbl">
            <span className="what">The day’s totals</span>
            <Meta
              area="eat"
              sub={
                x.done
                  ? `${ft.kcal && trackingOn(d).kcal ? `${Math.round(ft.kcal).toLocaleString('en-GB')} kcal · ` : ''}${Math.round(ft.p)} g protein`
                  : 'Not entered yet'
              }
            />
          </span>
        </button>
      </li>
    );
  }
  return <HabitRow k={x.key} d={d} rec={rec} at={x.t} />;
}

/** A key for each item, unique within the day. */
export const keyOf = (x: Item): string =>
  x.k === 'block' || x.k === 'marker'
    ? `b${x.b.id}`
    : x.k === 'extra'
      ? `x${x.x.id}`
      : x.k === 'meal'
        ? `m${x.slot}`
        : x.k === 'habit'
          ? `h${x.key}`
          : x.k === 'cardio'
            ? `c${x.id}`
            : 'mfp';

/** What an area not set up yet will add to the day, once (first-run review, 14 Dec). Not a button: Today's set-up card
 *  is the way in. */
function SetupLine({ area }: { area: 'exercise' | 'study' | 'diet' }): ReactNode {
  return (
    <li className="row setupline">
      <span className="lbl">
        {area === 'exercise'
          ? 'Workouts appear once Exercise is set up'
          : area === 'study'
            ? 'Study appears once Study is set up'
            : 'Meals appear once Nutrition is set up'}
      </span>
    </li>
  );
}

/**
 * The day's schedule in time order, done rows in place. `now` (today only, "15:10") draws the now line between what has
 * started and what is to come; `next` is the key of the row the hero is about.
 */
export function Timeline(p: {
  d: string;
  rec: Day;
  items: Item[];
  now: string | null;
  next: string | null;
  /** A day saved as it was: its rows from the record, read-only. Also a day before the plan's start (with `plain`). */
  readOnly?: boolean;
  /** A day before the plan's start (Tom, 30 Dec): read-only rows with a dot in place of the tick. */
  plain?: boolean;
  /** Today as a day plan to read (option A, 16 Dec): see Row. */
  plan?: boolean;
}): ReactNode {
  const plan = !!p.plan && !p.readOnly,
    // A day before the start (plain) reads as the day plan does: Start work and Finish work.
    items = plan || p.plain ? withFinishWork(p.items) : p.items,
    movable = plan ? movableOn(p.d) : NONE,
    at = p.now && items.length ? nowAt(items, p.now) : -1,
    nowLine = (
      <li className="nowline" key="now">
        <span className="nl" aria-hidden="true">
          <b>{p.now}</b>
        </span>
        <span className="sr">Now, {p.now}</span>
      </li>
    );
  return (
    // biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role when list-style is none
    <ul className="rows timeline group" role="list">
      {items.length ? (
        items.map((x, i) => [
          i === at ? nowLine : null,
          <Row
            key={keyOf(x)}
            x={x}
            d={p.d}
            rec={p.rec}
            next={keyOf(x) === p.next}
            swipe={!p.readOnly}
            readOnly={!!p.readOnly}
            plain={!!p.plain}
            plan={plan}
            movable={movable}
            // The first row of its kind (an area not set up yet says so there, once).
            firstOfKind={i === items.findIndex((y) => sameKind(y, x))}
          />,
        ])
      ) : (
        <li className="empty">{p.rec.off ? 'Nothing planned on a day off.' : 'Nothing planned for this day.'}</li>
      )}
      {at === items.length ? nowLine : null}
    </ul>
  );
}

/** A row of the day plan that opens its own tab (or nothing): its time, the area's dot, the title, and "Logged" or
 *  "Done" once done there. */
function PlanRow(p: {
  at: string;
  label: string;
  sub?: string;
  area: string;
  done: boolean;
  doneWord: string;
  cls: string;
  onOpen?: () => void;
}): ReactNode {
  const body = (
    <>
      <At at={p.at} />
      <span className={`dot s-${p.area}`} aria-hidden="true" />
      <span className="lbl">
        <span className="what">{p.label}</span>
        <Meta sub={p.sub} />
      </span>
      {p.done ? (
        <span className="okmark">
          <span className="sr">, </span>
          {p.doneWord}
        </span>
      ) : null}
    </>
  );
  return (
    <li className={`row plan${p.done ? ' done' : ''}${p.cls}`}>
      {p.onOpen ? (
        <button type="button" className="rowbtn" onClick={p.onOpen}>
          {body}
          <ChevronRight />
        </button>
      ) : (
        body
      )}
    </li>
  );
}

/** Today as a day plan (option A): the row for `x`, or undefined to draw it as before (a tick that lives only here). */
function planRow(x: Item, d: string, cls: string, movable: ReadonlySet<string>): ReactNode | undefined {
  const on = d === today();
  if (x.k === 'marker' && (isWork(x) || (!x.extra && x.b.id === WORK_END)))
    return (
      <InfoRow
        kind="note"
        at={x.b.s}
        label={x.b.id === WORK_END ? 'Finish work' : 'Start work'}
        sub={x.b.id === WORK_END && x.label === 'next day' ? 'Next day' : undefined}
        className={`anchor${cls}`}
      />
    );
  // The plan's own notes (Wake up, Go to bed, free time) are read here and changed in Your week. A note added to
  // this day only lives here, so it keeps its menu and Remove.
  if (x.k === 'marker' && !x.extra)
    return (
      <InfoRow
        kind={x.b.kind === 'free' ? 'free' : 'note'}
        at={x.b.s}
        label={x.label}
        sub={
          x.b.id === LEAVE_ID
            ? undefined
            : line(until(x.b), x.b.kind === 'free' && !/free/i.test(x.label) && 'Free time') || undefined
        }
        className={`anchor${cls}`}
      />
    );
  // Study: today's is timed and ticked on the Study tab. The Study tab shows today only, so another day's study keeps
  // its tick and menu here, to log or correct it (the row as before).
  const study = (label: string, at: string, sub: string, done: boolean): ReactNode => (
    <PlanRow
      at={at}
      label={label}
      sub={sub}
      area="study"
      done={done}
      doneWord="Done"
      cls={cls}
      onOpen={() => go('study')}
    />
  );
  if (on && x.k === 'block' && !x.skip && x.b.kind === 'study' && !waitingOn('study', d)) {
    const m = blockMinutes(x.b),
      studied = x.done ? blockStudied(d, x.b.id) : null;
    return study(
      x.b.label,
      x.t,
      studied ? studied.text : line(until(x.b), m > 0 && hm(m).replace(/ /g, '\u00a0')),
      x.done,
    );
  }
  if (on && x.k === 'extra' && x.x.kind === 'study') {
    const e = x.x;
    return study(
      e.label,
      e.s,
      line(e.s && e.e ? range(e.s, e.e) : until(e), e.mins > 0 && hm(e.mins), e.from && `Moved from ${fmtD(e.from)}`),
      x.done,
    );
  }
  // Meals: chosen and logged on the Diet tab (or the day's own Diet page); a day to come opens nothing. With Tick
  // meals, today's opens its own sheet here, where Had it ticks it (fine comb 30 Dec, M2).
  if (x.k === 'meal' && !waitingOn('diet', d)) {
    const when = mealWhen(x.slot, readDay(d).meals?.[x.slot]),
      slot = x.slot,
      tick = on && trackingOn(d).food === 'meals';
    return (
      <PlanRow
        at={when.at ?? ''}
        label={slotNameOn(x.slot, d)}
        {...(!x.done && d < today() ? { sub: 'Not logged' } : {})}
        area="eat"
        done={x.done}
        doneWord="Logged"
        cls={cls}
        {...(tick
          ? { onOpen: () => openSheet({ k: 'meal', slot }) }
          : d <= today()
            ? { onOpen: () => openDay('food', d) }
            : {})}
      />
    );
  }
  // Cardio: ticked on the Exercise tab (or the day's own Exercise page).
  if (x.k === 'cardio')
    return (
      <PlanRow
        at={x.t}
        label={cardioName(x)}
        sub={
          x.done
            ? cardioDone(x)
            : // F4, L2: a run/walk session says its run and walk minutes, so its time reads as the whole session's.
              line(x.session?.rw && !x.session.walkStage ? x.session.desc : '', x.t && x.e ? `${x.t}–${x.e}` : '') ||
              undefined
        }
        area="train"
        done={x.done}
        doneWord="Done"
        cls={cls}
        {...(d <= today()
          ? { onOpen: () => openDay('gym', d) }
          : // O5: a set session or class on a day to come opens its sheet, for Move… just this week.
            movable.has(x.id)
            ? { onOpen: () => openSheet({ k: 'cardioLog', d, id: x.id }) }
            : {})}
      />
    );
  return undefined;
}

/** Rows of one kind, for "the first of its kind": meals, workouts, study. */
const kindOf = (x: Item): string =>
  x.k === 'meal'
    ? 'meal'
    : x.k === 'block' && !x.skip && (x.b.kind === 'gym' || x.b.kind === 'study')
      ? x.b.kind
      : keyOf(x);
const sameKind = (a: Item, b: Item): boolean => kindOf(a) === kindOf(b);

/** A ticked meal with no macros shown (18 Dec, "Tick meals"): what it was, or that it was eaten out. */
const macrosFree = (m: { n: string; out?: boolean }): string => (m.out ? 'Eating out' : m.n);

/**
 * A meal: what was logged, or (not logged) its name, with its aim on the Nutrition tab. Tapping it opens its sheet, to
 * log what you had (with the day’s totals, the day's totals); nothing is ever logged by the row itself. Also used on
 * Nutrition. Meal ideas are gone (food rework PR 4, 22 Dec): an unlogged meal shows only its name and aim. A meal
 * ticked with no name (Tick meals' Had it, 30 Dec) shows the meal's own name, ticked.
 */
export function MealRow(p: {
  slot: DaySlot;
  d: string;
  at?: string;
  /** Today's timeline (Phase L3): the part of the day ("Breakfast · morning") and, once had, the time it was had. */
  part?: boolean;
  readOnly?: boolean;
  /** The Nutrition tab (food rework, 22 Dec): an unlogged meal says its aim ("Aim 600 kcal · 36 g protein"), or null
   *  for none (Tick meals, a day gone by, a meal with no aim). Left out (the timeline): no line under it. */
  aim?: string | null;
}): ReactNode {
  const done = readDay(p.d).meals?.[p.slot],
    logged = done?.done ? { ...done } : null,
    name = slotNameOn(p.slot, p.d),
    past = p.d < today(),
    // Calories as the day tracked them, not as the plan is now (I-int r3).
    kcal = trackingOn(p.d).kcal,
    // With "Tick meals" (18 Dec) a meal is its name and a tick: no macros.
    macros = trackingOn(p.d).food === 'mfp',
    // Tracking macros (18 Dec): the day's totals, unless today is logged meal by meal.
    open = (): void =>
      openSheet(logRoute(cfg()) === 'mfp' && macroBy(p.d) === 'day' ? { k: 'mfp' } : { k: 'meal', slot: p.slot });
  const when = p.part ? mealWhen(p.slot, logged ?? undefined, name) : null,
    at = when ? (when.at ?? '') : p.at;
  const sub = logged
    ? line(
        // Ticked with no name: the row is the meal's name already, so only the time it was had.
        logged.n ? (when ? when.label : name) : (when?.at ?? false),
        !macros
          ? macrosFree(logged)
          : logged.out || logged.nomac
            ? 'no macros entered'
            : logged.nokcal
              ? `${logged.p} g protein${kcal ? ' · kcal not known' : ''}`
              : `${kcal ? `${logged.kcal.toLocaleString('en-GB')} kcal · ` : ''}${logged.p} g protein`,
      )
    : past
      ? when
        ? 'Not logged'
        : undefined
      : (p.aim ?? undefined);
  return (
    <li className={`row meal${logged ? ' done' : ''}`}>
      {p.readOnly ? (
        <span className="rowbtn">
          <At at={at} />
          <TickBox on={!!logged} />
          <span className="lbl">
            <span className="what">{logged ? logged.n || name : when ? name : `${name} · not logged`}</span>
            <Meta area="eat" sub={logged ? sub : undefined} />
          </span>
        </span>
      ) : (
        <button type="button" className="rowbtn" aria-haspopup="dialog" onClick={open}>
          <At at={at} />
          <TickBox on={!!logged} />
          <span className="lbl">
            <span className="what">
              {/* The meal's name (combined review, 14 Dec): no "· morning", no "not logged yet" on a row that is a tick;
                  the empty tick says it, and screen readers hear it (readiness P21). */}
              {logged ? (
                logged.n || name
              ) : when || p.aim ? (
                name
              ) : (
                <>
                  {name}
                  <span className="sr"> · not logged{past ? '' : ' yet'}</span>
                </>
              )}
            </span>
            <Meta area="eat" sub={sub} />
          </span>
        </button>
      )}
    </li>
  );
}

/**
 * A row of a day before the plan's start (Tom, 30 Dec): the plan's row as Today's day plan says it (Start and Finish
 * work, the workout's name, until when, how long), with a dot in place of the tick and nothing to tap, swipe or open.
 */
function ReadRow({ x, d }: { x: Item; d: string }): ReactNode {
  let at = x.t,
    label = '',
    sub = '',
    area: string | undefined;
  if (x.k === 'marker') {
    label = x.b.id === WORK_END ? 'Finish work' : isWork(x) ? 'Start work' : x.label;
    sub =
      x.b.id === WORK_END
        ? x.label === 'next day'
          ? 'Next day'
          : ''
        : isWork(x) || x.b.id === LEAVE_ID
          ? ''
          : line(until(x.b), x.b.kind === 'free' && !/free/i.test(x.label) && 'Free time');
    at = x.b.s;
  } else if (x.k === 'block' || (x.k === 'extra' && x.x.kind === 'gym')) {
    const b = x.k === 'block' ? x.b : { ...x.x, id: x.x.id };
    if (b.kind === 'gym') {
      const sg = suggestion(d),
        w = cfg().workouts[sg.choice];
      label = sg.choice === CLASS_ID ? cap(classNoun()) : (w?.name ?? b.label);
      sub = line(
        b.label !== GYM_LABEL && b.label,
        until(b),
        sg.choice !== CLASS_ID && w ? `${w.items.length} exercises` : '',
      );
      area = 'train';
    } else {
      const m = x.k === 'block' ? blockMinutes(x.b) : 0;
      label = b.label;
      sub = line(
        until(b),
        b.kind === 'study' && m > 0 && hm(m).replace(/ /g, '\u00a0'),
        b.kind === 'optional' && 'Nice to do',
      );
      area = b.kind === 'study' ? 'study' : undefined;
    }
  } else if (x.k === 'extra') {
    const e = x.x;
    label = e.label;
    sub = line(until(e), e.kind === 'study' && e.mins > 0 && hm(e.mins), e.kind === 'optional' && 'Nice to do');
    at = e.s;
    area = e.kind === 'study' ? 'study' : undefined;
  } else if (x.k === 'meal') {
    label = slotNameOn(x.slot, d);
    at = '';
    area = 'eat';
  } else if (x.k === 'cardio') {
    label = cardioName(x);
    sub = line(x.session?.desc ? inDist(x.session.desc) : '', x.t && x.e ? `${x.t}–${x.e}` : '');
    area = 'train';
  } else if (x.k === 'mfp') {
    label = 'The day’s totals';
    area = 'eat';
  } else {
    label = habitName(d, x.key);
    sub = habitSub(d, x.key);
  }
  return (
    // A day-plan row (the class gives the dot its area's colour), with nothing to tap.
    <li className="row plan">
      <At at={at} />
      <span className={`dot${area ? ` s-${area}` : ''}`} aria-hidden="true" />
      <span className="lbl">
        <span className="what">{label}</span>
        <Meta sub={sub || undefined} />
      </span>
    </li>
  );
}

/** A row of a day saved as it was (frozen): what its record holds, ticked, with nothing to change. */
function SavedRow({ x, d }: { x: Item; d: string }): ReactNode {
  const label =
    x.k === 'block' || x.k === 'marker'
      ? x.k === 'block'
        ? x.b.label
        : x.label
      : x.k === 'extra'
        ? x.x.label
        : x.k === 'meal'
          ? slotNameOn(x.slot, d)
          : x.k === 'mfp'
            ? 'The day’s totals'
            : x.k === 'cardio'
              ? cardioName(x)
              : habitName(d, x.key);
  // A meal shows a time only once had (Phase L3); its place in the list is its part of the day.
  const at = x.k === 'meal' ? (readDay(d).meals?.[x.slot]?.at ?? '') : x.t;
  return (
    <li className={`row${'done' in x && x.done ? ' done' : ''}`}>
      <At at={at} />
      <TickBox on={'done' in x && x.done} />
      <span className="lbl">
        <span className="what">{label}</span>
      </span>
    </li>
  );
}

/** A cardio session's name: the plan's, or (one done without being planned) the name given (F4, L4) or its activity. */
function cardioName(x: Extract<Item, { k: 'cardio' }>): string {
  return x.label || x.log?.name || actName(x.log?.act ?? 'run');
}
/** What a cardio tick logged: "32 min · 5 km" (a row in metres, review of cardio extras). */
const cardioDone = (x: Extract<Item, { k: 'cardio' }>): string =>
  line(x.log?.mins ? `${x.log.mins} min` : '', x.log ? logDist(x.log) : '');

/**
 * A cardio session (Phase L3, from the L4 cardio plan): a tick, as the owner decided (runs live in Strava), at its
 * planned time (or the Planner's) until "When did you go?" gives it one; untick with Undo. Its menu is the cardio
 * sheet (sheets/cardio.tsx), as on the Exercise tab.
 */
function CardioRow({ x, d, cls }: { x: Extract<Item, { k: 'cardio' }>; d: string; cls: string }): ReactNode {
  const s = x.session,
    what = s ?? x.log,
    tap = (): void => {
      if (what) A.toggleCardio(d, { id: x.id, act: what.act, ...(what.type ? { type: what.type } : {}) });
    };
  return (
    <TickRow
      on={x.done}
      onTap={tap}
      onMenu={() => openSheet({ k: 'cardioLog', d, id: x.id })}
      label={cardioName(x)}
      at={x.t}
      sub={
        (x.done ? cardioDone(x) : line(s?.desc ? inDist(s.desc) : '', x.t && x.e ? `${x.t}–${x.e}` : '')) || undefined
      }
      area="train"
      className={cls.trim() || undefined}
      swipe={{ tick: { on: x.done, act: tap }, acts: [] }}
    />
  );
}
