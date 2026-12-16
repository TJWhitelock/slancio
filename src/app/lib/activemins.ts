// Activity minutes (owner, 16 Dec, the recommended option; research: 150 minutes a week is a weekly NHS target, not a
// daily tick). From the week of 14 December brisk minutes leave Today's habits and the day's figures, and the week
// counts its activity minutes: brisk walking typed in plus the minutes of cardio sessions logged, so nothing is entered
// twice. Days before then count as they always did, so no past day or week changes.
import type { Day } from '../../shared/model/types.ts';

/** The Monday activity minutes start: days before it keep brisk minutes as a daily habit. */
export const ACTIVITY_FROM = '2026-12-14';
/** Whether a day still has brisk minutes as one of Today's habits (days before ACTIVITY_FROM). */
export const briskDaily = (d: string): boolean => d < ACTIVITY_FROM;
/** A day's minutes of cardio logged (sessions given in km only add nothing). */
export const cardioMins = (rec: Day): number =>
  (rec.cardio ?? []).reduce((n, l) => n + (l.mins && l.mins > 0 ? l.mins : 0), 0);
/** A day's activity minutes: brisk walking, plus cardio from ACTIVITY_FROM on (before it, brisk minutes only). */
export const activityMins = (rec: Day, d: string): number => (rec.brisk || 0) + (briskDaily(d) ? 0 : cardioMins(rec));
