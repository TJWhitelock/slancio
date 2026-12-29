// The reminders shown on Today: measurements and photos when due, and the plan's own check-in cards for the weeks
// they cover. Pure reads; the screen draws them.
import { diffD } from '../../shared/model/dates.ts';
import type { Card } from '../../shared/model/types.ts';
import { body, cfg } from './docs.ts';
import { trackingOn } from './dated.ts';
import { lastMeasure, lastPhoto, weekNo } from './plan.ts';
import { measureDue } from './weighins.ts';

/** Days between measurements (16 Dec: every 4 weeks, on the weigh-in day; weighins.ts), and between progress photos. */
export { MEASURE_EVERY } from './weighins.ts';
export const PHOTO_EVERY = 28;
export type Reminder = { k: 'meas'; first: boolean } | { k: 'photo'; first: boolean } | { k: 'card'; card: Card };

/** What to remind about on `today`. */
export function reminders(today: string): Reminder[] {
  const w = weekNo(today),
    out: Reminder[] = [];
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
