// The reminders shown on Today: measurements when due. Pure reads; the screen draws them.
import { cfg } from './docs.ts';
import { trackingOn } from './dated.ts';
import { lastMeasure, weekNo } from './plan.ts';
import { measureDue } from './weighins.ts';

/** Days between measurements (16 Dec: every 4 weeks, on the weigh-in day; weighins.ts). */
export { MEASURE_EVERY } from './weighins.ts';
export type Reminder = { k: 'meas'; first: boolean };

/** What to remind about on `today`. */
export function reminders(today: string): Reminder[] {
  const w = weekNo(today),
    out: Reminder[] = [];
  const lastM = lastMeasure();
  // Measurements only for someone who chose to track them.
  if (trackingOn(today).body) {
    const s = cfg().settings,
      weighDays = trackingOn(today).weight && s.show.weigh !== false ? s.weighDays : [];
    if (w >= 1 && measureDue(today, lastM, weighDays)) out.push({ k: 'meas', first: !lastM });
  }
  return out;
}
