// The reminders shown at the top of Today: getting started, measurements and photos when due,
// and the plan's own check-in cards for the weeks they cover. Pure reads; the screen draws them.
import { diffD, today as now } from '../../shared/model/dates.ts';
import type { Card } from '../../shared/model/types.ts';
import { allDays, body, cfg, readDay } from './docs.ts';
import { trackingOn } from './dated.ts';
import { hasGymPlan } from './areas.ts';
import { lastMeasure, lastPhoto, totalsIn, weekNo } from './plan.ts';
import { measureDue } from './weighins.ts';

/** Days between measurements (16 Dec: every 4 weeks, on the weigh-in day; weighins.ts), and between progress photos. */
export { MEASURE_EVERY } from './weighins.ts';
export const PHOTO_EVERY = 28;
/** The getting-started list shows in the first weeks of the plan only. */
export const STARTER_WEEKS = 2;

export interface StarterItem {
  l: string;
  on: boolean;
}
export type Reminder =
  | { k: 'start'; items: StarterItem[] }
  | { k: 'meas'; first: boolean }
  | { k: 'photo'; first: boolean }
  | { k: 'card'; card: Card };

/** The getting-started list, asking only for what is tracked today (the plan in effect today, as Today's other figures
 *  read their day's). */
export function starterItems(): StarterItem[] {
  const days = allDays(),
    t = trackingOn(now());
  const out: StarterItem[] = [
    {
      l: 'Tick something on your schedule',
      on: days.some((d) => Object.keys(readDay(d).t ?? {}).length > 0 || (readDay(d).extra ?? []).some((x) => x.done)),
    },
  ];
  if (t.food === 'meals')
    out.push({
      l: 'Log a meal',
      on: days.some((d) => Object.values(readDay(d).meals ?? {}).some((m) => m?.done)),
    });
  if (t.food === 'mfp') out.push({ l: 'Enter a day’s totals', on: days.some((d) => totalsIn(readDay(d).mfp)) });
  if (t.train && hasGymPlan())
    out.push({
      l: 'Start a workout from the Exercise tab',
      on: days.some((d) => !!readDay(d).gym?.choice && readDay(d).gym?.choice !== 'none'),
    });
  if (t.weight) out.push({ l: 'Add your first weigh-in', on: days.some((d) => !!readDay(d).w) });
  return out;
}

/** What to remind about on `today`. showStarter is false once the person has hidden the getting-started list. */
export function reminders(today: string, showStarter: boolean): Reminder[] {
  const w = weekNo(today),
    out: Reminder[] = [];
  if (w <= STARTER_WEEKS && showStarter) {
    const items = starterItems();
    if (items.some((x) => !x.on)) out.push({ k: 'start', items });
  }
  const lastM = lastMeasure(),
    lastP = lastPhoto();
  // Measurements and photos only for someone who chose to track their body that way.
  if (trackingOn(today).body) {
    const s = cfg().settings,
      weighDays = trackingOn(today).weight && s.show.weigh !== false ? s.weighDays : [];
    if (w >= 1 && measureDue(today, lastM, weighDays)) out.push({ k: 'meas', first: !lastM });
    if (w >= 1 && (!lastP || diffD(today, lastP) >= PHOTO_EVERY)) out.push({ k: 'photo', first: !lastP });
  }
  const dismissed = body().checks;
  for (const card of cfg().cards)
    if (w >= card.from && w <= card.to && !dismissed[card.k]) out.push({ k: 'card', card });
  return out;
}
