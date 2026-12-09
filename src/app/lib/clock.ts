// The workout clock: when today's workout started and finished, kept on this phone only. It is not part of the
// person's saved data (it isn't synced or backed up), and it is cleared with everything else on sign-out. The rest
// countdown and the exercise on screen are kept beside it, so a reload in the middle of a workout carries on there.
import { pad } from '../../shared/model/dates.ts';
import { CLOCK, lsPut, readJson } from './storage.ts';

type Times = { s?: number; e?: number };
/** A day's entry: its times, and (today's workout only) the rest under way and the exercise on screen. */
type Entry = Times & { rest?: { end: number; total: number }; at?: number };
const KEEP = 14; // the most recent workout days
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

function all(): Record<string, Entry> {
  const out: Record<string, Entry> = {};
  for (const [d, v] of Object.entries(readJson(CLOCK))) {
    if (!DAY.test(d) || !v || typeof v !== 'object') continue;
    const x = v as Record<string, unknown>,
      o: Entry = {};
    if (ok(x.s)) {
      o.s = x.s;
      if (ok(x.e) && x.e >= x.s) o.e = x.e;
    }
    const r = x.rest as Record<string, unknown> | undefined;
    if (r && typeof r === 'object' && ok(r.end) && ok(r.total)) o.rest = { end: r.end, total: r.total };
    if (ok(x.at) && Number.isInteger(x.at) && x.at < 100) o.at = x.at;
    if (o.s != null || o.rest || o.at != null) out[d] = o;
  }
  return out;
}
function save(c: Record<string, Entry>): void {
  const keep = Object.keys(c).sort().reverse().slice(0, KEEP);
  lsPut(CLOCK, JSON.stringify(Object.fromEntries(keep.map((d) => [d, c[d]]))));
}

export const clockOf = (d: string): Times => {
  const t = all()[d];
  return t?.s == null ? {} : t.e == null ? { s: t.s } : { s: t.s, e: t.e };
};
/** Starts the clock for a day, unless it is already running or has run. */
export function startClock(d: string, now = Date.now()): void {
  const c = all();
  if (c[d]?.s != null) return;
  c[d] = { ...c[d], s: now };
  save(c);
}
export function stopClock(d: string, now = Date.now()): void {
  const c = all(),
    t = c[d];
  if (t?.s == null) return;
  c[d] = { s: t.s, e: Math.max(t.s, now) };
  save(c);
}
/** Puts a day's times back as they were (for Undo); empty times forget them. */
export function setClock(d: string, t: Times): void {
  const c = all();
  if (t.s == null) delete c[d];
  else {
    // The rest and the exercise on screen stay as they are.
    const n: Entry = { ...c[d], s: t.s };
    if (t.e == null) delete n.e;
    else n.e = t.e;
    c[d] = n;
  }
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
  const n: Entry = { ...t };
  delete n.e;
  c[d] = n;
  save(c);
}
/** The rest under way in a day's workout (when it ends and how long it is), or none. */
export const restOf = (d: string): { end: number; total: number } | undefined => all()[d]?.rest;
/** Notes the rest under way (or, with null, that there is none). */
export function keepRest(d: string, r: { end: number; total: number } | null): void {
  const c = all(),
    t: Entry = { ...c[d] };
  if (r) t.rest = { end: r.end, total: r.total };
  else if (!t.rest) return;
  else delete t.rest;
  c[d] = t;
  save(c);
}
/** Which exercise of a day's workout was on screen. */
export const stepOf = (d: string): number | undefined => all()[d]?.at;
export function keepStep(d: string, i: number): void {
  const c = all();
  if ((c[d]?.at ?? 0) === i) return;
  c[d] = { ...c[d], at: i };
  save(c);
}
/** Seconds so far (or the time it took, once finished); null when this phone has no start time. */
export function elapsed(d: string, now = Date.now()): number | null {
  const t = clockOf(d);
  return t.s == null ? null : Math.max(0, Math.round(((t.e ?? now) - t.s) / 1000));
}
/** A duration as a clock shows it: "4:05", or "1:02:30" past the hour. */
export function clockText(s: number): string {
  const h = Math.floor(s / 3600),
    m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}
