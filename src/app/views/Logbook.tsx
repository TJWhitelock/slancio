// The good weeks (Phase J): a total that never drops, and "in a row" only from 2, gone quietly when a run ends. The
// Logbook view went on 14 Dec (combined review): You is Progress | History, and the rare milestones are on Progress.
// What is left here is shared by You: the good weeks, banking them, and the Advent calendar row's line.
import { useEffect } from 'react';
import { getVersion } from '../lib/events.ts';
import { type GoodWeeks, goodWeeks } from '../lib/logbook.ts';
import { appSource } from '../lib/logsource.ts';
import { bankWeeks, openedDoors, savedWeeks } from '../lib/rewards.ts';
import { adventDoors, seasonOn } from '../lib/seasons.ts';
import { doorToday } from './Advent.tsx';
import { today } from '../../shared/model/dates.ts';

/** The good weeks now. Worked out once per change to the app (it walks every week since the plan began). */
let cached: { key: string; gw: GoodWeeks } | null = null;
export function goodWeeksNow(): GoodWeeks {
  const t = today(),
    key = `${getVersion()}|${t}`;
  if (cached?.key !== key) cached = { key, gw: goodWeeks(appSource(t), savedWeeks() ?? []) };
  return cached.gw;
}
/** Banks the good weeks shown, so the total never drops (rewards.ts saves only when the list grows). */
export function useBank(gw: GoodWeeks): void {
  const list = gw.weeks.join();
  // biome-ignore lint/correctness/useExhaustiveDependencies: the list's text stands for the list
  useEffect(() => bankWeeks(gw.weeks), [list]);
}

export const weeksText = (n: number): string => `${n} good ${n === 1 ? 'week' : 'weeks'}`;

/** The Advent row's line: today's door when it is still shut, then any left to open. */
export function adventMeta(now: Date): string {
  const opened = openedDoors(now) ?? [],
    ready = seasonOn(now) === 'advent' && !opened.includes(doorToday(now)) ? doorToday(now) : 0,
    left = (adventDoors(now, opened) ?? []).filter((d) => d.state === 'open').length;
  return ready ? `Door ${ready} is ready to open` : left ? `${left} still to open` : 'Every door opened';
}
