// Layout D (the owner, 13 Dec): the segments under the top bar. Home: Today | Feed, as words only. Health: Exercise |
// Nutrition with icons, when both are on (no bar with one; Study has none). Real tabs: the arrow keys, Home and End move
// between them and choose, as tabs do. They stay under the top bar when the page scrolls, as one block with it (as
// You's do). Each segment is a tab of its own in ui.ts (its address, its top bar's shortcuts), so choosing one is going
// to it.
import type { KeyboardEvent, ReactNode } from 'react';
import { SegDiet, SegExercise } from './icons.tsx';
import { friendsDot, newWords } from '../lib/social.ts';
import { go, healthOn, groupOf, GROUP_TITLES, TAB_TITLES, type TabName, ui } from '../lib/ui.ts';

const segId = (t: TabName): string => `seg-${t}`;
/** Health's segments' icons, above their names (as You's tabs). Today and Feed have none (the owner, 13 Dec). */
const ICON: Partial<Record<TabName, () => ReactNode>> = {
  gym: SegExercise,
  food: SegDiet,
};

/** The segments of the tab on show: Home's two, Health's with both its areas on, and none for Study or You. */
export function segmentsOf(tab: TabName): TabName[] {
  const g = groupOf(tab);
  if (g === 'home') return ['today', 'feed'];
  if (g === 'health') {
    const on = healthOn();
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
    <div
      className={list.some((t) => ICON[t]) ? 'segtabs' : 'segtabs plain'}
      role="tablist"
      aria-label={GROUP_TITLES[groupOf(tab)]}
      onKeyDown={onKey}
    >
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
            {ICON[t] ? (
              <>
                <span className="segi">{ICON[t]()}</span>
                {TAB_TITLES[t]}
              </>
            ) : (
              <span className="segi">
                {TAB_TITLES[t]}
                {withDot ? <span className="segdot" aria-hidden="true" /> : null}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
