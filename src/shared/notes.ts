// Every word a notification can show (F7, 16 Dec), in one place, so a test can hold them to the owner's rules and the
// reminders research: no guilt or pressure ("missed", "don't forget", "you haven't", "last chance", "we miss you"),
// no "!", no scores, weights, calories or counts of days, and nothing about anyone else. The push itself only says
// which note it is (and a workout's time); the words are here.
// The service worker (src/sw.ts) is a classic script: it must not share a chunk with the app, so the app never imports
// this file (a test checks). The Worker uses it too (the bell's list of reminders sent), in its own bundle.

export interface Note {
  title: string;
  body: string;
}
/** By the push's kind. */
export const NOTES: Readonly<Record<string, Note>> = {
  m: { title: 'Good morning', body: 'Your plan for today is ready.' },
  // Phase 3.3: the morning reminder on a weigh-in day, if this phone asked for it. Never a weight or a trend.
  mg: { title: 'Good morning', body: 'Weigh-in today.' },
  e: { title: 'Evening check-in', body: 'A minute to tick off today?' },
  // Meals: only which meal it is.
  b: { title: 'Breakfast', body: 'Time for breakfast.' },
  l: { title: 'Lunch', body: 'Time for lunch.' },
  s: { title: 'Snack', body: 'Time for a snack.' },
  // The morning and evening snacks (eating 5 or 6 times a day, 22 Dec): the same words as the snack's.
  ma: { title: 'Snack', body: 'Time for a snack.' },
  me: { title: 'Snack', body: 'Time for a snack.' },
  d: { title: 'Dinner', body: 'Time for dinner.' },
  // Friends (stage 4): which kind only, never who (the lock screen can be seen by anyone). No body (F6): "Open
  // Slancio to see who" reads as a teaser. At most one an hour for kudos and comments (Tom, 28 Dec).
  // Habits at the time chosen, ticked or not (Tom, 28 Dec): "Habits" only, no body, never which habit.
  h: { title: 'Habits', body: '' },
  fr: { title: 'New follow request', body: '' },
  fp: { title: 'New on your posts', body: '' },
  // Shared shopping lists (31 Dec): someone else added items. Never which list, who, or how many.
  fl: { title: 'Shared list updated', body: '' },
};
/** If the message can't be read (browsers need something shown for every push). */
export const PLAIN: Note = { title: 'Slancio', body: 'Time to look at your plan.' };
/** Before a study block (phase 3.2): "Study at 19:00", no body; "Study soon" without a time that reads as one. */
export const studyNote = (at: unknown): Note => {
  const a = typeof at === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(at) ? at : null;
  return { title: a ? `Study at ${a}` : 'Study soon', body: '' };
};
/** Before a workout: "Workout at 18:00", no body (Fable's review); "Workout soon" without a time that reads as one. */
export const workoutNote = (at: unknown): Note => {
  const a = typeof at === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(at) ? at : null;
  return { title: a ? `Workout at ${a}` : 'Workout soon', body: '' };
};
/** The words for one reminder by its kind (and start, for a workout or study block); null for anything else. */
export function reminderNote(k: unknown, a: unknown): Note | null {
  if (k === 'w') return workoutNote(a);
  if (k === 'y') return studyNote(a);
  // With others, the weigh-in morning keeps its point ("Weigh-in today · Breakfast"): titles only are shown.
  if (k === 'mg') return { title: 'Weigh-in today', body: '' };
  return typeof k === 'string' && Object.hasOwn(NOTES, k) && !FRIEND_KINDS.has(k) ? (NOTES[k] ?? null) : null;
}
/** Where a tapped reminder opens (Tom, 28 Dec): a workout's Exercise, a study block's Study, a meal's Nutrition, the
 *  rest Today. The app's list of reminders sent opens the same (lib/notify.ts sentTab; a test holds them together). */
export function reminderHome(k: unknown): '/#exercise' | '/#study' | '/#diet' | '/#today' {
  if (k === 'w') return '/#exercise';
  if (k === 'y') return '/#study';
  return typeof k === 'string' && ['b', 'ma', 'l', 's', 'd', 'me'].includes(k) ? '/#diet' : '/#today';
}
/** Friends notifications are never merged with reminders. */
const FRIEND_KINDS: ReadonlySet<string> = new Set(['fr', 'fp', 'fl']);
/** Two or more reminders due at once (phase 3.5), as one notification: their titles joined ("Workout at 18:00 ·
 *  Dinner"), no body. Null if none of them can be read. */
export function mergedNote(x: unknown): Note | null {
  if (!Array.isArray(x)) return null;
  const notes = x
    .slice(0, 8)
    .map((i) => (i && typeof i === 'object' ? reminderNote((i as { k?: unknown }).k, (i as { a?: unknown }).a) : null))
    .filter((v): v is Note => v !== null);
  return notes.length ? { title: notes.map((v) => v.title).join(' · '), body: '' } : null;
}
