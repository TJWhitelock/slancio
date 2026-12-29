// A tab's subtabs (Layout D, 13 Dec, and You's views): Home's Today | Feed, Health's Exercise | Nutrition with both
// on, and You's Progress | History. They change by a tap or the arrow keys only (owner, 28 Dec: no page swipe).
import { groupOf, healthOn, type TabName, type YouView } from './ui.ts';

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
