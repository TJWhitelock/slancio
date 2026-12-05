// Changes to the body log: measurements, progress photo dates, blood results, and dismissed reminder cards.
import { cleanText } from '../../../shared/model/validate.ts';
import { body, save } from '../docs.ts';
import { done, refuse, type Outcome } from './outcome.ts';

/** One set of measurements per day; a second entry on the same day replaces the first. */
export function addMeasure(day: string, w: number | null, h: number | null): Outcome {
  if (w == null && h == null) return refuse('Enter waist or hips');
  const b = body();
  b.meas = b.meas.filter((x) => x.d !== day);
  b.meas.push({ d: day, waist: w, hips: h });
  b.meas.sort((a, c) => a.d.localeCompare(c.d));
  save('body');
  return done;
}
export function deleteMeasure(d: string): void {
  body().meas = body().meas.filter((x) => x.d !== d);
  save('body');
}
export function logPhotos(day: string): void {
  const b = body();
  if (b.photos.includes(day)) return;
  b.photos.push(day);
  b.photos.sort();
  save('body');
}
export function deletePhoto(d: string): void {
  body().photos = body().photos.filter((x) => x !== d);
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
