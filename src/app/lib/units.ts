// Settings → Units (owner, 16 Dec, the recommended option): one setting for the whole app. Body weight in kg, stone and
// pounds or pounds; height in cm or feet and inches; distance in km or miles; body measurements in cm or inches. Data is
// always kept in kg, cm and km, so switching never changes it. Lifting weights stay in kg (the gym's plates).
import type { Units } from '../../shared/model/types.ts';
import { cfg } from './docs.ts';

export const METRIC: Units = { w: 'kg', h: 'cm', d: 'km', m: 'cm' };
const KG_LB = 2.20462262,
  KM_MI = 0.621371192,
  IN_CM = 2.54;
const r1 = (v: number): number => Math.round(v * 10) / 10;

/** The units now (metric for plans from before the setting). */
export const unitsNow = (): Units => ({ ...METRIC, ...(cfg().settings.units ?? {}) });

/* ---------- body weight ---------- */
/** Stone and pounds for kg, pounds rounded to `dp` places, never "14 lb". */
export function toStLb(kg: number, dp = 0): { st: number; lb: number } {
  const f = 10 ** dp,
    total = Math.round(kg * KG_LB * f) / f;
  let st = Math.floor(total / 14),
    lb = Math.round((total - st * 14) * f) / f;
  if (lb >= 14) {
    st += 1;
    lb = Math.round((lb - 14) * f) / f;
  }
  return { st, lb };
}
/** A body weight in the person's units: "80.0 kg", "12 st 8 lb", "176.4 lb". */
export function fmtWeight(kg: number, u: Units['w'] = unitsNow().w): string {
  if (u === 'lb') return `${r1(kg * KG_LB).toFixed(1)} lb`;
  if (u === 'st') {
    const x = toStLb(kg);
    return `${x.st} st ${x.lb} lb`;
  }
  return `${kg.toFixed(1)} kg`;
}
/** A change in body weight: "−0.9 kg", "−2 lb" (stone and pounds give pounds). Without a sign. */
export function fmtWeightChange(kg: number, u: Units['w'] = unitsNow().w): string {
  const v = Math.abs(kg);
  return u === 'kg' ? `${r1(v)} kg` : `${r1(v * KG_LB)} lb`;
}
/** Body weight as a plain number for a chart, and its unit: kg, stone (decimal) or pounds. */
export function weightAxis(u: Units['w'] = unitsNow().w): { of: (kg: number) => number; unit: string } {
  if (u === 'lb') return { of: (kg) => r1(kg * KG_LB), unit: ' lb' };
  // Stone and pounds chart in pounds (a decimal stone reads oddly; review nit).
  if (u === 'st') return { of: (kg) => r1(kg * KG_LB), unit: ' lb' };
  return { of: (kg) => kg, unit: ' kg' };
}
/** kg from what was typed: kg, stone and pounds, or pounds (null for nothing). */
export function kgFrom(u: Units['w'], a: number | null, b: number | null = null): number | null {
  const v = u === 'kg' ? (a ?? 0) : u === 'lb' ? (a ?? 0) / KG_LB : ((a ?? 0) * 14 + (b ?? 0)) / KG_LB;
  return v > 0 ? r1(v) : null;
}

/** A box's text in kg or pounds as kg text, for the checks that read kg; blank and junk pass through as typed. */
export function kgText(v: string, u: Units['w']): string {
  const n = Number(v.trim().replace(',', '.'));
  if (!v.trim() || !Number.isFinite(n) || u !== 'lb') return v;
  return String(r1(n / KG_LB));
}

/* ---------- body measurements ---------- */
export function fmtLen(cm: number, u: Units['m'] = unitsNow().m): string {
  return u === 'in' ? `${r1(cm / IN_CM)} in` : `${r1(cm)} cm`;
}
export const lenAxis = (u: Units['m'] = unitsNow().m): { of: (cm: number) => number; unit: string } =>
  u === 'in' ? { of: (cm) => r1(cm / IN_CM), unit: ' in' } : { of: (cm) => cm, unit: ' cm' };
/** A measurement as typed, in cm: a minus or 0 is kept as it is, for the check to refuse (never dropped). */
export const lenToCm = (u: Units['m'], v: number): number => (u === 'in' ? r1(v * IN_CM) : v);

/* ---------- distance ---------- */
export function fmtDist(km: number, u: Units['d'] = unitsNow().d): string {
  return u === 'mi' ? `${r1(km * KM_MI)} mi` : `${r1(km)} km`;
}
/** Text worked out by the shared model ("5 km, chatty pace", a coach card's "8 km to 10 km") in the person's distance
 *  unit: each "N km" becomes "N mi" with miles. */
export function inDist(text: string, u: Units['d'] = unitsNow().d): string {
  return u === 'mi' ? text.replace(/(\d+(?:\.\d+)?) km\b/g, (_, n: string) => fmtDist(Number(n), u)) : text;
}
export const distWord = (u: Units['d'] = unitsNow().d): string => (u === 'mi' ? 'miles' : 'km');
export const kmFrom = (u: Units['d'], v: number | null): number | null =>
  v == null || v <= 0 ? null : u === 'mi' ? Math.round((v / KM_MI) * 100) / 100 : v;
/** A stored km figure in the person's distance unit, for a box to edit. */
export const distIn = (km: number, u: Units['d'] = unitsNow().d): number => (u === 'mi' ? r1(km * KM_MI) : km);
