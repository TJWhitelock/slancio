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
  t: { title: 'Reminders are working', body: 'This is how Slancio will remind you.' },
  // Meals: only which meal it is.
  b: { title: 'Breakfast', body: 'Time for breakfast.' },
  l: { title: 'Lunch', body: 'Time for lunch.' },
  s: { title: 'Snack', body: 'Time for a snack.' },
  d: { title: 'Dinner', body: 'Time for dinner.' },
  // Friends (stage 4): which kind only, never who (the lock screen can be seen by anyone). No body (F6): "Open
  // Slancio to see who" reads as a teaser.
  fr: { title: 'New follow request', body: '' },
  fk: { title: 'New kudos', body: '' },
  fc: { title: 'New comment', body: '' },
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
