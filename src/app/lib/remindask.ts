// The habits research's check on a reminder (Tom, 28 Dec): a prompt's pull fades in about a month, so at 4 weeks and
// again at 10, Notification settings asks once "On for 4 weeks. Still want it?" (Keep · Turn off · Don't ask again).
// Kept on this phone, as the reminders are: when each was switched on and what was answered. Switching one off
// forgets it, so on again starts the weeks afresh. Friends notifications are about people and are never asked about.
import { addD, diffD } from '../../shared/model/dates.ts';
import { cfg } from './docs.ts';
import { mealRows, type MealSlot, type Reminders } from './notify.ts';
import { lsPut, readJson, REMIND_ASK } from './storage.ts';
import { account } from './sync.ts';

/** The weeks at which it asks. */
export const ASK_WEEKS = [4, 10] as const;
export type AskWeeks = (typeof ASK_WEEKS)[number];
type Rec = { since: string; asked?: AskWeeks; never?: true };

/** Each reminder switched on, by a key of its own and the name Notification settings gives it. */
export function remindersOn(r: Reminders): { id: string; name: string }[] {
  const meals = new Map(mealRows().map((m) => [m.k, m.t])),
    habits = new Map(cfg().habits.map((h) => [h.k, h.label]));
  return [
    ...(r.morning ? [{ id: 'morning', name: 'Today’s plan' }] : []),
    ...(r.evening ? [{ id: 'evening', name: 'Anything left to tick' }] : []),
    ...(r.work ? [{ id: 'work', name: 'Before each workout' }] : []),
    ...Object.keys(r.meals)
      .filter((k) => meals.has(k as MealSlot))
      .map((k) => ({ id: `meal:${k}`, name: meals.get(k as MealSlot) ?? k })),
    ...Object.keys(r.habits)
      .filter((k) => habits.has(k))
      .map((k) => ({ id: `habit:${k}`, name: habits.get(k) ?? k })),
    ...(r.study !== null ? [{ id: 'study', name: 'Each study block' }] : []),
  ];
}
/** The choices with one reminder switched off (its "Turn off"). */
export function withoutReminder(r: Reminders, id: string): Reminders {
  if (id === 'morning') return { ...r, morning: null, weigh: false };
  if (id === 'evening') return { ...r, evening: null };
  if (id === 'work') return { ...r, work: null };
  if (id === 'study') return { ...r, study: null };
  if (id.startsWith('meal:')) {
    const meals = { ...r.meals };
    delete meals[id.slice(5) as MealSlot];
    return { ...r, meals };
  }
  if (id.startsWith('habit:')) {
    const habits = { ...r.habits };
    delete habits[id.slice(6)];
    return { ...r, habits };
  }
  return r;
}

const read = (): Record<string, Rec> => {
  const v = readJson(REMIND_ASK);
  return v.account === account && v.r && typeof v.r === 'object' ? (v.r as Record<string, Rec>) : {};
};
const write = (recs: Record<string, Rec>): void => {
  lsPut(REMIND_ASK, JSON.stringify({ account, r: recs }));
};
/** Notes what is on now (from `day`): a reminder newly on starts its weeks. `saved` (a change made on this page): one
 *  switched off is forgotten, so on again starts afresh. A check of where things stand only adds: one that reads as off
 *  for a moment (the phone's subscription being renewed, say) keeps its weeks. */
export function noteReminders(r: Reminders, day: string, saved: boolean): void {
  const was = read(),
    now: Record<string, Rec> = saved ? {} : { ...was };
  for (const { id } of remindersOn(r)) now[id] = was[id] ?? { since: day };
  if (JSON.stringify(now) !== JSON.stringify(was)) write(now);
}
/** The reminder to ask about on `day`, if any: on for 10 weeks and not asked at 10, else on for 4 and not asked yet. */
export function askDue(r: Reminders, day: string): { id: string; name: string; weeks: AskWeeks } | null {
  const recs = read();
  for (const weeks of [10, 4] as const)
    for (const x of remindersOn(r)) {
      const rec = recs[x.id];
      if (!rec || rec.never || (rec.asked ?? 0) >= weeks || diffD(day, rec.since) < weeks * 7) continue;
      return { ...x, weeks };
    }
  return null;
}
/** Keep: asked at these weeks. Don't ask again: never asked about again while it stays on. */
export function answerAsk(id: string, weeks: AskWeeks, never = false): void {
  const recs = read(),
    rec = recs[id];
  if (!rec) return;
  recs[id] = never ? { ...rec, never: true } : { ...rec, asked: weeks };
  write(recs);
}
/** For tests: a reminder switched on `days` ago. */
export function _onSinceForTest(id: string, day: string, days: number): void {
  write({ ...read(), [id]: { since: addD(day, -days) } });
}
