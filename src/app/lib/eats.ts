// Eating times (owner, 22 Dec 2026): how many times a day the person eats, 3 to 6. A dated setting (settings.eats,
import { eatsOf, slotName, storedEats } from '../../shared/model/defaults.ts';
import type { DaySlot } from '../../shared/model/types.ts';
import type { EatingTimes } from '../../shared/recipes/rules.ts';
import { dated } from './changes/dated.ts';
import { daySlotsOf, planOn } from './dated.ts';
import { cfg, save } from './docs.ts';

/** How many times a day on day `d`, as that day's plan had it. */
export const eatsOn = (d: string): EatingTimes => eatsOf(planOn(d).settings.eats);
/** How many times a day now (today's). */
export const eatsNow = (): EatingTimes => eatsOf(cfg().settings.eats);
/** The day's meal rows, in the day's order: its eating times' slots, and any other slot logged that day. */
export const daySlots = (d: string): DaySlot[] => daySlotsOf(d);
/** A meal's name on day `d` ("Afternoon snack" beside another snack, plain "Snack" alone). */
export const slotNameOn = (s: DaySlot, d: string): string => slotName(s, daySlots(d));
/** Change it from today on. */
export function setEats(t: EatingTimes): void {
  if (eatsNow() === t) return;
  const s = { ...cfg().settings },
    v = storedEats(t);
  if (v) s.eats = v;
  else delete s.eats;
  dated(() => {
    cfg().settings = s;
  });
  save('cfg');
}
