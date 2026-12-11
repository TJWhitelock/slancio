// Phase I: how the new meal preferences (quick on weekdays, protein-focused, breakfast style and pinned favourites)
// are stored, and checked when loaded. Kept apart from the meal ideas (app/lib/mealweek.ts) so validate.ts, which the
// Worker shares, can keep them without the whole list of meals.
import { SLOTS } from './defaults.ts';
import type { Slot } from './types.ts';
import { cleanId } from './validate.ts';

/** The most pins kept. */
export const MAX_PINS = 28;
export type Taste = 'sweet' | 'savoury';
/** A favourite pinned to a meal on chosen weekdays (0 = Sunday): that meal's idea on those days. `id` is one of the
 *  person's meal options, a meal from the ideas library, or 'out' (eating out). */
export interface Pin {
  slot: Slot;
  id: string;
  days: number[];
  /** Made from an old planned meal (Cfg.picks), not pinned by the person: its avoid-list note is "Has rice in it". */
  old?: true;
}
/** How the new preferences are stored, beside the existing answers in settings.mealPrefs (validate.ts keeps them
 *  through cleanIdeas). */
export interface StoredIdeas {
  v: 1;
  quickWeekdays: boolean;
  protein: boolean;
  breakfast: 'any' | Taste;
  pins: Pin[];
}
export const isSlot = (v: unknown): v is Slot => typeof v === 'string' && (SLOTS as readonly string[]).includes(v);
/** Pins from anywhere: junk goes; each slot and weekday has at most one pin (the first wins); a pin with no days left
 *  goes. */
export function cleanPins(raw: unknown): Pin[] {
  const out: Pin[] = [],
    taken = new Set<string>();
  for (const x of Array.isArray(raw) ? raw.slice(0, MAX_PINS * 2) : []) {
    if (!x || typeof x !== 'object') continue;
    const o = x as { slot?: unknown; id?: unknown; days?: unknown };
    const id = o.id === 'out' ? 'out' : cleanId(o.id);
    if (!isSlot(o.slot) || !id) continue;
    const slot = o.slot,
      days = [...new Set(Array.isArray(o.days) ? o.days : [])]
        .filter((d): d is number => Number.isInteger(d) && (d as number) >= 0 && (d as number) <= 6)
        .filter((d) => !taken.has(`${slot}:${d}`))
        .sort((a, b) => a - b);
    for (const d of days) taken.add(`${slot}:${d}`);
    if (days.length)
      out.push({ slot, id, days, ...((x as { old?: unknown }).old === true ? { old: true as const } : {}) });
    if (out.length >= MAX_PINS) break;
  }
  return out;
}
/** The most a newer version's stored preferences may take, kept as they are: well above what pins and a few switches
 *  need (this version's take under 4 KB). */
export const MAX_IDEAS_BYTES = 20_000;
/** The stored new preferences, for validate.ts: junk gives undefined (the defaults, and the old picks turned into
 *  pins); a newer version is kept as it is. */
export function cleanIdeas(raw: unknown): StoredIdeas | { v: number } | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const o = raw as Record<string, unknown>;
  // A newer version is kept as it is, if it is no bigger than preferences can sensibly be (I-int r1b #8).
  if (typeof o.v === 'number' && o.v > 1)
    return JSON.stringify(o).length <= MAX_IDEAS_BYTES ? (o as { v: number }) : undefined;
  if (o.v !== 1) return undefined;
  return {
    v: 1,
    quickWeekdays: o.quickWeekdays === true,
    protein: o.protein === true,
    breakfast: o.breakfast === 'sweet' || o.breakfast === 'savoury' ? o.breakfast : 'any',
    pins: cleanPins(o.pins),
  };
}
