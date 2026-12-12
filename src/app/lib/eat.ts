// Eat: protein through the week, today's bars, and one tip a day. Pure reads of the store.
import { addD, diffD, today } from '../../shared/model/dates.ts';
import { readDay } from './docs.ts';
import { rolling7 } from './progress.ts';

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

/** An idea's numbers (Phase L6), as its meal sheet shows them before it is logged: "About 450 kcal · 30 g protein"
 *  (calories only when they are tracked); a protein-rich food whose calories aren't known shows its protein only,
 *  saying so where calories are tracked; one whose numbers are on the pack only says "Check the pack". */
export function ideaMacros(x: { kcal: number; p: number; noKcal?: true; label?: true }, kcalOn: boolean): string {
  if (x.label) return 'Check the pack';
  if (x.noKcal) return kcalOn ? `${x.p} g protein · kcal not known` : `${x.p} g protein`;
  return `About ${kcalOn ? `${x.kcal} kcal · ` : ''}${x.p} g protein`;
}

/** The weight to work protein out from (Phase L6): the latest 7-day average of the weigh-ins in the four weeks up to
 *  `d` (today), or null when there are none (then the person may type one in, which is never kept). */
export function weightNow(d: string = today()): number | null {
  return rolling7(addD(d, -27), d).at(-1)?.y ?? null;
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
