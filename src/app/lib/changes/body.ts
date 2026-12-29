// Changes to the body log: measurements, blood results, and dismissed reminder cards.
import { MEAS_KEYS, type Meas, type MeasKey } from '../../../shared/model/types.ts';
import { cleanText } from '../../../shared/model/validate.ts';
import { body, save } from '../docs.ts';
import { done, refuse, type Outcome } from './outcome.ts';

/** The measurements as typed, each in cm (null: not taken). */
export type MeasIn = Record<MeasKey, number | null>;
/** The most a measurement can be, in cm (as the stored body log keeps them). */
export const MEAS_MAX = 500;
/** One set of measurements per day; a second entry on the same day replaces the first. */
export function addMeasure(day: string, v: MeasIn): Outcome {
  if (MEAS_KEYS.every((k) => v[k] == null)) return refuse('Enter at least one measurement');
  if (MEAS_KEYS.some((k) => (v[k] ?? 0) > MEAS_MAX)) return refuse('Check your measurements');
  const b = body(),
    m = { d: day } as Meas;
  for (const k of MEAS_KEYS) m[k] = v[k];
  b.meas = b.meas.filter((x) => x.d !== day);
  b.meas.push(m);
  b.meas.sort((a, c) => a.d.localeCompare(c.d));
  save('body');
  return done;
}
export function deleteMeasure(d: string): void {
  body().meas = body().meas.filter((x) => x.d !== d);
  save('body');
}
export interface Bloods {
  f: number | null;
  h: number | null;
  b: number | null;
  v: number | null;
  n: string;
}
export function addBlood(day: string, v: Bloods): Outcome {
  if (v.f == null && v.h == null && v.b == null && v.v == null && !v.n.trim())
    return refuse('Enter at least one result');
  body().bloods.push({ d: day, ...v, n: cleanText(v.n.trim(), 300) });
  body().bloods.sort((a, c) => a.d.localeCompare(c.d));
  save('body');
  return done;
}
export function deleteBlood(i: number): void {
  body().bloods.splice(i, 1);
  save('body');
}
/** Hides a reminder card; it can come back after its interval (the date it was dismissed is kept). */
export function dismissCard(k: string, today: string): void {
  body().checks[k] = today;
  save('body');
}
