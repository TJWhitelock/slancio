// A tab's subtabs (Layout D, 13 Dec, and You's views): Home's Today | Feed, Health's Exercise | Nutrition with both
// on, and You's Progress | History. A quick sideways swipe on the page moves between them (the owner, 15 Dec), as the
// tabs and the arrow keys do; a swipe that starts on something with a swipe or a scroll of its own (a schedule row, a
// strip that scrolls sideways, a box being typed in) is that thing's, never the page's.
import { areaOfTab, needsSetup } from './areas.ts';
import { go, groupOf, healthOn, setYouView, type TabName, ui, type YouView } from './ui.ts';

/** You's views, in their order on screen (You.tsx draws them). */
export const YOU_VIEWS: readonly YouView[] = ['progress', 'activity'];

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

/** The subtabs on show and which is open, or null with none (Study; Settings, a workout or a sheet over the tabs; an
 *  area's set-up on show, whose answers a stray swipe would lose: review 5). */
export function subtabsNow(): { list: string[]; at: number } | null {
  if (ui.settings || ui.workout || ui.sheet) return null;
  const area = areaOfTab(ui.tab);
  if (area && needsSetup(area)) return null;
  if (ui.tab === 'you') return { list: [...YOU_VIEWS], at: Math.max(0, YOU_VIEWS.indexOf(ui.you)) };
  const list = segmentsOf(ui.tab);
  return list.length ? { list, at: Math.max(0, list.indexOf(ui.tab)) } : null;
}

/** A swipe: 1 goes to the next subtab (a swipe to the left), -1 to the one before. It stops at the ends rather than
 *  going round. Whether it moved. */
export function swipeSubtab(dir: 1 | -1): boolean {
  const s = subtabsNow(),
    to = s?.list[s.at + dir];
  if (!s || !to) return false;
  if (ui.tab === 'you') youViewThen(to as YouView);
  else go(to as TabName);
  return true;
}
/** Set by You.tsx: opens one of You's views as its tabs do (at its start when the tabs are stuck under the bar). */
let youViewThen: (v: YouView) => void = setYouView;
export function setYouChooser(f: (v: YouView) => void): void {
  youViewThen = f;
}

/** Whether a touch that starts on `el` may swipe the page (`root` is the page): not on a row of Today's schedule or
 *  habits (rows win, the owner, 15 Dec: swiping one is that row's, even one with no swipe of its own), a box to type
 *  in, anything that handles its own touches (a touch-action other than the default, as a grabber has)
 *  or scrolls sideways (a strip of chips). `style` is for the tests. */
export function pageSwipeFrom(
  el: Element | null,
  root: Element,
  style: (e: Element) => Pick<CSSStyleDeclaration, 'touchAction' | 'overflowX'> = getComputedStyle,
): boolean {
  for (let at = el; at && at !== root; at = at.parentElement) {
    if (at.matches('ul.timeline > li, ul.habits > li, input, textarea, select')) return false;
    if ((at as HTMLElement).isContentEditable) return false;
    const st = style(at);
    if (st.touchAction !== 'auto' && st.touchAction !== 'manipulation') return false;
    if ((st.overflowX === 'auto' || st.overflowX === 'scroll') && at.scrollWidth > at.clientWidth) return false;
  }
  return true;
}

/** Whether a touch starting at (x, y) may begin a page swipe at all: not near either edge of the screen, where the
 *  phone's own back gesture starts (review 3), and not while zoomed in, where a sideways drag pans (review 2). */
export function swipeStartOk(x: number, width: number, scale: number): boolean {
  return !zoomedIn(scale) && x >= EDGE && x <= width - EDGE;
}
/** Zoomed in (pinched past 1:1), where a sideways drag pans the screen: no page swipe, and no week swipe on Today's
 *  strip either (TopBar.tsx). */
export const zoomedIn = (scale: number): boolean => scale > 1.01;
const EDGE = 24;
