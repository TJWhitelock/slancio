// Layout D (the owner, 13 Dec): the segments under the top bar. Home: Today | Feed. Track: the areas switched on
// (Exercise | Study | Diet), with no bar at all when only one is on. Real tabs: the arrow keys, Home and End move
// between them and choose, as tabs do. They stay under the top bar when the page scrolls, as one block with it (as
// You's do). Each segment is a tab of its own in ui.ts (its address, its top bar's shortcuts), so choosing one is going
// to it.
import type { KeyboardEvent, ReactNode } from 'react';
import { SegDiet, SegExercise, SegFeed, SegStudy, SegToday } from './icons.tsx';
import { friendsDot, newWords } from '../lib/social.ts';
import { areasOn, go, groupOf, GROUP_TITLES, TAB_TITLES, type TabName, ui } from '../lib/ui.ts';

const segId = (t: TabName): string => `seg-${t}`;
/** Each segment's icon, above its name (as You's tabs). */
const ICON: Partial<Record<TabName, () => ReactNode>> = {
  today: SegToday,
  feed: SegFeed,
  gym: SegExercise,
  study: SegStudy,
  food: SegDiet,
};

/** The segments of the tab on show: none for You, or for Track with one area on. */
export function segmentsOf(tab: TabName): TabName[] {
  const g = groupOf(tab);
  if (g === 'home') return ['today', 'feed'];
  if (g === 'track') {
    const on = areasOn();
    return on.length > 1 ? on : [];
  }
  return [];
}

export function Segments(): ReactNode {
  const tab = ui.tab,
    list = segmentsOf(tab);
  if (!list.length) return null;
  const at = Math.max(0, list.indexOf(tab));
  const choose = (t: TabName): void => {
    if (t === ui.tab) return;
    go(t);
    // The screen is drawn again: the focus goes to the segment chosen, without scrolling the page.
    requestAnimationFrame(() => document.getElementById(segId(t))?.focus({ preventScroll: true }));
  };
  const onKey = (e: KeyboardEvent): void => {
    const n = list.length,
      i =
        e.key === 'ArrowRight'
          ? (at + 1) % n
          : e.key === 'ArrowLeft'
            ? (at + n - 1) % n
            : e.key === 'Home'
              ? 0
              : e.key === 'End'
                ? n - 1
                : -1;
    if (i < 0) return;
    e.preventDefault();
    const t = list[i];
    if (t) choose(t);
  };
  const dot = friendsDot();
  return (
    <div className="segtabs" role="tablist" aria-label={GROUP_TITLES[groupOf(tab)]} onKeyDown={onKey}>
      {list.map((t) => {
        const on = t === tab,
          // Feed says when something is new (as the Home tab does), until you are on it: there the bell says it
          // (the owner, 13 Dec: one dot is enough).
          withDot = t === 'feed' && dot && !on;
        return (
          <button
            type="button"
            key={t}
            id={segId(t)}
            role="tab"
            aria-selected={on}
            tabIndex={on ? 0 : -1}
            className={on ? 'on' : undefined}
            aria-label={withDot ? `${TAB_TITLES[t]}, ${newWords()}` : undefined}
            onClick={() => choose(t)}
          >
            <span className="segi">
              {ICON[t]?.()}
              {withDot ? <span className="segdot" aria-hidden="true" /> : null}
            </span>
            {TAB_TITLES[t]}
          </button>
        );
      })}
    </div>
  );
}
