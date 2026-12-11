// Eat: protein through the week, today's bars, and one tip a day. Pure reads of the store.
import { addD, diffD } from '../../shared/model/dates.ts';
import { readDay } from './docs.ts';

export interface ProteinDay {
  d: string;
  /** Grams, or null when nothing was logged (or the day is still to come). */
  v: number | null;
  ok: boolean;
  state: 'past' | 'today' | 'future';
}
export interface ProteinWeek {
  target: number;
  on: number;
  of: number;
  days: ProteinDay[];
}
/** Protein for each day of the week that holds `d`, and the week's macros: dated.ts's, each day against the targets
 *  in effect that day (Phase I). */
export { macroRows, proteinWeek } from './dated.ts';

/** The one line under "Protein this week". */
export function weekLine(w: ProteinWeek): string {
  if (w.target <= 0) return 'No protein target set';
  if (w.of) return `On target ${w.on} of ${w.of} ${w.of === 1 ? 'day' : 'days'}`;
  const now = w.days.find((x) => x.state === 'today');
  if (now) return now.v != null ? `${now.v} g so far today` : 'Nothing logged yet this week';
  return w.days.every((x) => x.state === 'future') ? 'This week hasn’t started yet' : 'Nothing logged that week';
}

/** One of the plan's food tips, the same all day and a different one the next day. */
export function tipOfDay(d: string, tips: readonly string[]): string | null {
  if (!tips.length) return null;
  const n = tips.length,
    i = ((diffD(d, '2026-01-05') % n) + n) % n;
  return tips[i] ?? null;
}

/** The quick protein adds' names: they have their own buttons, so they are never offered again as recent foods. */
export const QUICK = /^Protein \+\d+ g$/;
/** The latest different foods logged under "Anything else" in the two weeks before `d`, newest first, at most five:
 *  for adding again with one tap. Names match whatever their case or spaces. */
export function recentFoods(d: string): { n: string; kcal: number; p: number }[] {
  const out: { n: string; kcal: number; p: number }[] = [],
    seen = new Set<string>();
  for (let i = 1; i <= 14 && out.length < 5; i++) {
    const food = readDay(addD(d, -i)).food ?? [];
    for (let j = food.length - 1; j >= 0 && out.length < 5; j--) {
      const f = food[j],
        n = f?.n.trim() ?? '',
        key = n.toLowerCase();
      if (!f || !n || QUICK.test(n) || seen.has(key)) continue;
      seen.add(key);
      out.push({ n, kcal: f.kcal || 0, p: f.p || 0 });
    }
  }
  return out;
}
