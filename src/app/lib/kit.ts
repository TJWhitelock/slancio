// The home kit's list as a person taps it (home-kit plan, 20 Dec): Nothing clears the others and any other clears
// Nothing; the heaviest dumbbell as typed.
import { HOME_KITS, type HomeKit } from '../../shared/model/library.ts';

/** The kit after a tap on a row ('none' is Nothing): null when nothing is left picked. */
export function flipKit(kit: readonly HomeKit[] | null, k: HomeKit | 'none'): HomeKit[] | null {
  if (k === 'none') return kit && !kit.length ? null : [];
  const now = kit ?? [],
    next = now.includes(k) ? now.filter((x) => x !== k) : HOME_KITS.filter((x) => x === k || now.includes(x));
  return next.length ? next : null;
}
/** The heaviest dumbbell as typed: a whole or half kg from 1 to 100, else none. */
export function dbFrom(v: string): number | null {
  const n = Number(v.replace(',', '.'));
  return v.trim() && Number.isFinite(n) && n >= 1 && n <= 100 ? Math.round(n * 2) / 2 : null;
}
