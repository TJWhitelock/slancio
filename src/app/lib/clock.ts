// The workout clock: when today's workout started and finished, kept on this phone only. It is not part of the
// person's saved data (it isn't synced or backed up), and it is cleared with everything else on sign-out.
import { CLOCK, lsPut, readJson } from './storage.ts';

type Times = { s?: number; e?: number };
const KEEP = 14; // the most recent workout days
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

function all(): Record<string, Times> {
  const out: Record<string, Times> = {};
  for (const [d, v] of Object.entries(readJson(CLOCK))) {
    if (!DAY.test(d) || !v || typeof v !== 'object') continue;
    const x = v as Record<string, unknown>;
    if (!ok(x.s)) continue;
    out[d] = ok(x.e) && x.e >= x.s ? { s: x.s, e: x.e } : { s: x.s };
  }
  return out;
}
function save(c: Record<string, Times>): void {
  const keep = Object.keys(c).sort().reverse().slice(0, KEEP);
  lsPut(CLOCK, JSON.stringify(Object.fromEntries(keep.map((d) => [d, c[d]]))));
}

export const clockOf = (d: string): Times => all()[d] ?? {};
/** Starts the clock for a day, unless it is already running or has run. */
export function startClock(d: string, now = Date.now()): void {
  const c = all();
  if (c[d]?.s != null) return;
  c[d] = { s: now };
  save(c);
}
export function stopClock(d: string, now = Date.now()): void {
  const c = all(),
    t = c[d];
  if (t?.s == null) return;
  c[d] = { s: t.s, e: Math.max(t.s, now) };
  save(c);
}
/** Forgets a day's times: the workout was changed or cancelled, so a new one starts fresh. */
export function resetClock(d: string): void {
  const c = all();
  if (!c[d]) return;
  delete c[d];
  save(c);
}
/** The workout was marked not finished after all: keep counting. */
export function unstopClock(d: string): void {
  const c = all(),
    t = c[d];
  if (t?.s == null) return;
  c[d] = { s: t.s };
  save(c);
}
/** Seconds so far (or the time it took, once finished); null when this phone has no start time. */
export function elapsed(d: string, now = Date.now()): number | null {
  const t = clockOf(d);
  return t.s == null ? null : Math.max(0, Math.round(((t.e ?? now) - t.s) / 1000));
}
