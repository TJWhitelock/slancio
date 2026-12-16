// The offer of a reminder before workouts (16 Dec, owner's decision 3): one card on Today after the first tick. "No
// thanks" hides it for good (kept with the plan, so every phone). Not shown when this phone already has one on, when
// notifications are blocked, when the browser can't show them, or with no workout with a time coming up.
import { today } from '../../shared/model/dates.ts';
import * as goalsCh from './changes/goals.ts';
import { storedCoach } from './coaching.ts';
import { dayCounts } from './dated.ts';
import { allDays } from './docs.ts';
import { getVersion } from './events.ts';
import { savedReminders, saveReminders, support } from './notify.ts';
import { planSchedule } from './remind.ts';

export const OFFER_KEY = 'remind-offer';

/** Something has been ticked: today, or any day before. */
function ticked(): boolean {
  const t = today(),
    c = dayCounts(t);
  return (
    allDays().some((d) => d < t) ||
    Object.values(c).some((x) => typeof x === 'object' && !!x && 'done' in x && (x as { done: number }).done > 0)
  );
}
/** Worked out once per change (events.ts) and day: it reads two weeks of days, and Today draws often (review). */
let memo: { v: number; t: string; out: boolean } | null = null;
export function showRemindOffer(): boolean {
  if (storedCoach().store.dismissed[OFFER_KEY]) return false;
  // An iPhone not yet on the Home Screen gets the card too, with "Show me how" (phase 2, owner's choice 16 Dec).
  const s = support();
  if (
    s === 'unsupported' ||
    (s === 'ok' && (typeof Notification === 'undefined' || Notification.permission === 'denied'))
  )
    return false;
  if (savedReminders().work) return false;
  const v = getVersion(),
    t = today();
  if (memo?.v === v && memo.t === t) return memo.out;
  const out = ticked() && planSchedule().some(([, k]) => k === 'w');
  memo = { v, t, out };
  return out;
}
/** "Turn on": from the tap itself, so the permission prompt is allowed; what this phone has stays as it is. */
export async function turnOn(): Promise<'on' | 'blocked' | 'not'> {
  const r = await saveReminders({ ...savedReminders(), work: 15 });
  if (r.k === 'ready') {
    goalsCh.dismissKey(OFFER_KEY, 'on');
    return 'on';
  }
  return r.k === 'blocked' ? 'blocked' : 'not';
}
