// A made-up plan and days for the app-logic tests. No real person's data.
import { _setDocsForTest } from '../src/app/lib/docs.ts';
import { defaultCfg } from '../src/shared/model/defaults.ts';
import type { Body, Cfg, Day, Docs, Meas, MeasKey } from '../src/shared/model/types.ts';

export const MON = '2026-11-16'; // a Monday, and the plan's start
/** One day's measurements: the ones given, the rest not taken. */
export const measOf = (d: string, m: Partial<Record<MeasKey, number | null>> = {}): Meas => ({
  d,
  waist: null,
  hips: null,
  chest: null,
  arm: null,
  thigh: null,
  ...m,
});
/** The starter plan starting on MON, with a test schedule on Mondays, plus any days and body log given. */
export function useDocs(days: Record<string, Day> = {}, tweak: (c: Cfg) => void = () => {}, body?: Body): void {
  const c = defaultCfg();
  c.settings.start = MON;
  c.schedule[1] = [
    { id: 'a', s: '07:00', e: '', label: 'Wake up', kind: 'routine' },
    { id: 'w', s: '09:00', e: '17:00', label: 'Work', kind: 'note' },
    { id: 'g', s: '18:00', e: '19:00', label: 'Gym session', kind: 'gym' },
    { id: 's', s: '19:30', e: '21:00', label: 'Study', kind: 'study' },
    { id: 'f', s: '21:00', e: '22:00', label: 'Spare', kind: 'free' },
    { id: 'o', s: '22:00', e: '', label: 'Stretch', kind: 'optional' },
  ];
  tweak(c);
  const docs: Docs = { cfg: { t: 1, data: c } };
  if (body) docs.body = { t: 1, data: body };
  for (const [d, v] of Object.entries(days)) (docs[`m-${d.slice(0, 7)}`] ??= { t: 1, data: {} }).data[d] = v;
  _setDocsForTest(docs);
}
