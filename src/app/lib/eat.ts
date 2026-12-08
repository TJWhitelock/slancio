// Eat: protein through the week, today's bars, and one tip a day. Pure reads of the store.
import { addD, diffD, today, wkStart } from '../../shared/model/dates.ts';
import { MAC, type MacKey } from '../../shared/model/defaults.ts';
import { cfg, readDay } from './docs.ts';
import { PROTEIN_OK, foodTotals } from './plan.ts';

const r1 = (v: number): number => Math.round(v * 10) / 10;

/** Protein on a day, or null when none was logged (MyFitnessPal totals without protein count as none). */
function proteinOn(d: string): number | null {
  const m = readDay(d).mfp;
  if (m) return m.p == null ? null : r1(m.p);
  const f = foodTotals(d);
  return f.any ? r1(f.p) : null;
}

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
/** Protein for each day of the week that holds `d`. Past and future are judged against the real today (`now`), not
 *  the day picked on screen. Days before today with food count either way; today counts only once it is on target, so
 *  the number never drops just because the day isn't over. With no target, nothing is on target and nothing counts. */
export function proteinWeek(d: string, now: string = today()): ProteinWeek {
  const target = cfg().settings.protein;
  let on = 0,
    of = 0;
  const days = Array.from({ length: 7 }, (_, i): ProteinDay => {
    const x = addD(wkStart(d), i),
      state = x < now ? 'past' : x === now ? 'today' : 'future';
    const v = state === 'future' ? null : proteinOn(x),
      ok = v != null && target > 0 && v >= target * PROTEIN_OK;
    if (target > 0 && v != null && (state === 'past' || ok)) of++;
    if (ok) on++;
    return { d: x, v, ok, state };
  });
  return { target, on, of, days };
}

/** The one line under "Protein this week". */
export function weekLine(w: ProteinWeek): string {
  if (w.target <= 0) return 'No protein target set';
  if (w.of) return `On target ${w.on} of ${w.of} ${w.of === 1 ? 'day' : 'days'}`;
  const now = w.days.find((x) => x.state === 'today');
  if (now) return now.v != null ? `${now.v} g so far today` : 'Nothing logged yet this week';
  return w.days.every((x) => x.state === 'future') ? 'This week hasn’t started yet' : 'Nothing logged that week';
}

const TARGET: Record<MacKey, 'protein' | 'kcal' | 'carbs' | 'fat' | 'fibre'> = {
  p: 'protein',
  kcal: 'kcal',
  c: 'carbs',
  f: 'fat',
  fi: 'fibre',
};
/** Today's five bars. A value is null when it wasn't entered (MyFitnessPal totals can leave any of them out); a
 *  target is null when none is set. */
export function macroRows(d: string): { k: MacKey; label: string; v: number | null; t: number | null; unit: string }[] {
  const m = readDay(d).mfp,
    f = foodTotals(d),
    s = cfg().settings;
  return (['p', 'kcal', 'c', 'f', 'fi'] as const).map((k) => {
    const raw = m ? m[k] : !f.any ? null : k === 'p' ? f.p : k === 'kcal' ? f.kcal : f[k],
      t = s[TARGET[k]];
    return { k, label: MAC[k][0], v: raw == null ? null : r1(raw), t: t > 0 ? t : null, unit: MAC[k][2] };
  });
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
