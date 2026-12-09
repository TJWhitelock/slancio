// Today's schedule as a timeline: a time column, a tick (or a dot for notes), the title with a line under it, and the
// row's "···" menu. Done rows stay where they are, ticked and dimmed. On today, a line marks now. Row is also used by
// the Study tab.
import {
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  useEffect,
  useRef,
} from 'react';
import { fmtD, hm, today } from '../../../shared/model/dates.ts';
import { CLASS_ID, SLOTN } from '../../../shared/model/defaults.ts';
import type { Block, Day } from '../../../shared/model/types.ts';
import * as A from '../../lib/actions.ts';
import { cfg } from '../../lib/docs.ts';
import {
  activeGym,
  blockMinutes,
  cap,
  classNoun,
  foodTotals,
  isReminder,
  mealFor,
  suggestion,
  weekStats,
} from '../../lib/plan.ts';
import { type Item, nowAt } from '../../lib/today.ts';
import { openSheet } from '../../lib/ui.ts';
import { At, InfoRow, Meta, TickBox, TickRow } from '../../components/ui.tsx';
import { ChevronRight } from '../../components/icons.tsx';
import { type SwipeAct, type SwipeSpec, useSwipe } from '../../components/swipe.tsx';
import { HabitRow } from './Habits.tsx';
import { words } from '../../lib/words.ts';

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
function blockSwipe(b: Block, done: boolean): SwipeSpec {
  const tickable = b.kind !== 'gym' && !isReminder(b.kind);
  return {
    ...(tickable ? { tick: { on: done, act: () => A.tick(b.id) } } : {}),
    acts: [
      ...(tickable ? [{ l: 'Skip today', tone: 'plain' as const, on: () => A.skipToday(b.id) }] : []),
      ...(tickable && b.kind === 'study'
        ? [{ l: 'Move…', tone: 'mid' as const, on: () => openSheet({ k: 'moveStudy', id: b.id }) }]
        : []),
      deleteAct(b.id),
    ],
  };
}

/**
 * The workout row, titled with the workout. Today, a tap opens Train (where it starts) and a hold opens the row's menu
 * (skip, move, edit every week); the hero's "Skip or change" opens the same menu. Not training: done, with Undo in place.
 * A workout starts only on today, so on another day a workout not chosen is information ("Planned: Lower A"), and a tap
 * opens the menu; one logged on that day still opens, to see its sets.
 */
function GymRow({ b, d, cls, swipe }: { b: Block; d: string; cls: string; swipe: boolean }): ReactNode {
  const a = activeGym(d),
    g = a?.choice ? a : undefined,
    on = d === today(),
    W = cfg().workouts,
    lifts = weekStats(d).liftTarget,
    menu = (): void => openSheet({ k: 'blockMenu', id: b.id }),
    hold = useHold(menu),
    own = b.label !== GYM_LABEL && b.label,
    rest = on ? 'Not training today' : 'No workout this day';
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
            deleteAct(b.id),
          ],
        }
      : undefined,
  );
  if (g?.choice === 'none')
    return (
      <li className={`row gym done${cls}`}>
        <At at={b.s} />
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
          <At at={b.s} />
          <TickBox on={false} variant="dashed" />
          <span className="lbl">
            <span className="what">{b.label}</span>
            <Meta
              area="train"
              sub={line(until(b), d > today() ? `Planned: ${nm}` : `Planned: ${nm}, no sets logged`)}
            />
          </span>
        </button>
        {sw.trays}
      </li>
    );
  return (
    <li className={`row gym${g?.done ? ' done' : ''}${cls}${sw.cls}`} {...sw.li}>
      <button
        type="button"
        className="rowbtn"
        // A workout under way opens full screen; anything else (done, the class, not started) opens Train.
        onClick={() => A.resumeWorkout(d)}
        // Only a workout not yet chosen has a menu (as before): skip it, move it, edit every week.
        {...(g ? {} : { ...hold, 'aria-description': 'Press and hold for more' })}
      >
        <At at={b.s} />
        <TickBox on={!!g?.done} variant={g ? undefined : 'dashed'} />
        <span className="lbl">
          <span className="what">{nm}</span>
          <Meta
            area="train"
            sub={
              g
                ? line(own, until(b), g.done ? 'Done' : on ? 'Under way' : 'Not finished')
                : line(own, until(b), w ? `${w.items.length} exercises` : '', sg?.warn)
            }
          />
        </span>
        <ChevronRight />
      </button>
      {sw.trays}
    </li>
  );
}

/** One item of the day as a row. `next` marks the row the hero is about. Also used by the Study tab. */
export function Row({
  x,
  d,
  rec,
  next = false,
  swipe = false,
}: {
  x: Item;
  d: string;
  rec: Day;
  next?: boolean;
  /** Rows on Today can be swiped (Study's copies of them can't). */
  swipe?: boolean;
}): ReactNode {
  const cls = next ? ' next' : '';
  if (x.k === 'marker')
    return (
      <InfoRow
        kind={x.b.kind === 'free' ? 'free' : 'note'}
        at={x.b.s}
        label={x.label}
        sub={line(until(x.b), x.b.kind === 'free' && !/free/i.test(x.label) && 'Free time') || undefined}
        onMenu={() => openSheet(x.extra ? { k: 'extra', id: x.b.id } : { k: 'blockMenu', id: x.b.id })}
        className={cls.trim() || undefined}
        swipe={
          !swipe
            ? undefined
            : x.extra
              ? { acts: [{ l: 'Remove', label: 'Remove from today', tone: 'bad', on: () => A.removeExtra(x.b.id) }] }
              : blockSwipe(x.b, false)
        }
      />
    );
  if (x.k === 'block') {
    const b = x.b;
    if (x.skip)
      return (
        <li className="row moved">
          <At at={b.s} />
          <TickBox on={false} variant="dotted" />
          <span className="lbl">
            <span className="what">{b.label}</span>
            <small>{x.skip.to ? `Moved to ${fmtD(x.skip.to)}` : 'Skipped today'}</small>
          </span>
          <button
            type="button"
            className="btn tonal sm"
            onClick={() => A.unskip(b.id)}
            aria-label={`Undo skipping ${b.label}`}
          >
            Undo
          </button>
        </li>
      );
    if (b.kind === 'gym') return <GymRow b={b} d={d} cls={cls} swipe={swipe} />;
    // A ticked study block shows the time actually logged (it can be corrected from its menu).
    const m = x.done && b.kind === 'study' ? (rec.t?.[b.id]?.m ?? blockMinutes(b)) : blockMinutes(b);
    return (
      <TickRow
        on={x.done}
        onTap={() => A.tick(b.id)}
        onMenu={() => openSheet({ k: 'blockMenu', id: b.id })}
        label={b.label}
        at={b.s}
        // A length never splits across lines ("1 / h").
        sub={
          line(
            until(b),
            b.kind === 'study' && m > 0 && hm(m).replace(/ /g, '\u00a0'),
            b.kind === 'optional' && 'Nice to do',
          ) || undefined
        }
        area={b.kind === 'study' ? 'study' : undefined}
        className={cls.trim() || undefined}
        swipe={swipe ? blockSwipe(b, x.done) : undefined}
      />
    );
  }
  if (x.k === 'extra') {
    const e = x.x;
    return (
      <TickRow
        on={x.done}
        onTap={() => A.tickExtra(e.id)}
        onMenu={() => openSheet({ k: 'extra', id: e.id })}
        at={e.s}
        label={e.label}
        sub={line(
          until(e),
          e.kind === 'study' && e.mins > 0 && hm(e.mins),
          e.kind === 'optional' && 'Nice to do',
          e.from ? `Moved from ${fmtD(e.from)}` : 'Just today',
        )}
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
  if (x.k === 'meal') {
    const m = mealFor(d, x.slot);
    return (
      <TickRow
        on={x.done}
        onTap={() => A.toggleMeal(x.slot)}
        onMenu={() => openSheet({ k: 'meal', slot: x.slot })}
        menuLabel={`Change ${SLOTN[x.slot]}`}
        at={x.t}
        sub={line(SLOTN[x.slot], !m.out && (m.nomac ? 'no macros entered' : `${m.p} g protein`))}
        area="eat"
        label={m.n}
        // A meal's menu changes what it is, not whether it happens: a swipe only ticks it.
        swipe={swipe ? { tick: { on: x.done, act: () => A.toggleMeal(x.slot) }, acts: [] } : undefined}
      />
    );
  }
  if (x.k === 'mfp') {
    const ft = foodTotals(d);
    return (
      <li className={`row${x.done ? ' done' : ''}`}>
        <button type="button" className="rowbtn" aria-haspopup="dialog" onClick={() => openSheet({ k: 'mfp' })}>
          <At at="" />
          <TickBox on={x.done} />
          <span className="lbl">
            <span className="what">MyFitnessPal totals</span>
            <Meta
              area="eat"
              sub={
                x.done
                  ? `${ft.kcal && cfg().settings.track.kcal ? `${Math.round(ft.kcal)} kcal · ` : ''}${Math.round(ft.p)} g protein`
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
          : 'mfp';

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
}): ReactNode {
  const at = p.now && p.items.length ? nowAt(p.items, p.now) : -1,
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
      {p.items.length ? (
        p.items.map((x, i) => [
          i === at ? nowLine : null,
          <Row key={keyOf(x)} x={x} d={p.d} rec={p.rec} next={keyOf(x) === p.next} swipe />,
        ])
      ) : (
        <li className="empty">{p.rec.off ? 'Nothing planned on a day off.' : 'Nothing planned for this day.'}</li>
      )}
      {at === p.items.length ? nowLine : null}
    </ul>
  );
}
