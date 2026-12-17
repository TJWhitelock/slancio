// Festive mode (owner, 15 Dec; Fable's review): a December-only look, on by default, gone by itself on 1 January.
// Everything festive lives in this folder (this module, festive.css, Festive.tsx and the pictures). To remove it, grep
// for "festive": the hooks are in theme.ts, appearance.tsx, Hero.tsx, main.tsx, rewards.ts (festiveChosen) and
// Advent.tsx (festiveMonth), plus setFestive in actions.ts and changes/plan.ts. Keep `settings.festive` in types.ts,
// validate.ts and carry.ts even then, so saves from versions that had it load as before. Dates are the phone's.
import type { Settings } from '../../shared/model/types.ts';
import { cfg } from '../lib/docs.ts';
import { today } from '../../shared/model/dates.ts';

/** December, by the date's month alone: no clock arithmetic, so no zone or leap-year cases. */
export const festiveMonth = (day: string): boolean => day.slice(5, 7) === '12';
/** The switch, whatever the month: on unless switched off; someone who had switched Seasonal fun off starts off
 *  (Fable S1). */
export const festiveChosen = (s: Settings = cfg().settings): boolean => s.festive ?? s.show.seasonal !== false;
/** On in December unless switched off. */
export function festiveOn(day: string = today(), s: Settings = cfg().settings): boolean {
  return festiveMonth(day) && festiveChosen(s);
}
/** Today's top card line: the days to Christmas, Christmas Eve, Merry Christmas, then nothing. */
export function festiveLine(day: string): string | null {
  if (!festiveMonth(day)) return null;
  const n = 25 - Number(day.slice(8, 10));
  return n > 1 ? `${n} days to Christmas` : n === 1 ? 'Christmas Eve' : n === 0 ? 'Merry Christmas' : null;
}
