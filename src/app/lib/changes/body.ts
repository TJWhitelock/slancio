// Changes to the body log: measurements, blood results, and dismissed reminder cards.
import { MEAS_KEYS, type Meas, type MeasKey } from '../../../shared/model/types.ts';
import { cleanText } from '../../../shared/model/validate.ts';
import { body, save } from '../docs.ts';
import { MEAS_WORD } from '../measures.ts';
import { done, refuse, type Outcome } from './outcome.ts';

/** The measurements as typed, each in cm (null: not taken). */
export type MeasIn = Record<MeasKey, number | null>;
/** The most a measurement can be, in cm (as the stored body log keeps them). */
export const MEAS_MAX = 500;
/** What is wrong with a set of measurements, naming the box (batch F review): nothing entered, or one that isn't a
 *  number above 0 and up to MEAS_MAX cm. Null when it can be saved. */
export function measProblem(v: MeasIn): { k?: MeasKey; problem: string } | null {
  if (MEAS_KEYS.every((k) => v[k] == null)) return { problem: 'Enter at least one measurement' };
  for (const k of MEAS_KEYS) {
    const x = v[k];
    if (x != null && !(Number.isFinite(x) && x > 0 && x <= MEAS_MAX))
      return { k, problem: `Check your ${MEAS_WORD[k]}` };
  }
  return null;
}
/** One set of measurements per day; a second entry on the same day replaces the first. */
export function addMeasure(day: string, v: MeasIn): Outcome {
  const p = measProblem(v);
  if (p) return refuse(p.problem);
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
