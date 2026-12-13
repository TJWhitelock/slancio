// Undo snapshots of documents (lib/docs.ts).
import { describe, it, expect } from 'vitest';
import { _setDocsForTest, editDay, monthDoc, readDay, save, saveDay, snapshot } from '../../src/app/lib/docs.ts';
import { dirtyDays } from '../../src/app/lib/journal.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import type { Cfg, Day } from '../../src/shared/model/types.ts';

const MON = '2026-11-16';
function setup(days: Record<string, Day> = {}, tweak: (c: Cfg) => void = () => {}) {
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
  const months: Record<string, { t: number; data: Record<string, Day> }> = {};
  for (const [d, v] of Object.entries(days)) (months[`m-${d.slice(0, 7)}`] ??= { t: 1, data: {} }).data[d] = v;
  _setDocsForTest({ cfg: { t: 1, data: c }, ...months });
}

describe('undo', () => {
  it('puts a document back exactly as it was', () => {
    setup({ [MON]: { brisk: 30 } as unknown as Day });
    const back = snapshot([monthDoc(MON)]);
    editDay(MON).brisk = 99;
    save(monthDoc(MON));
    expect(readDay(MON).brisk).toBe(99);
    back();
    expect(readDay(MON).brisk).toBe(30);
  });
  it('undoing a change to a day that did not exist removes the day again, and marks only that day', () => {
    setup();
    const day = '2027-01-04'; // a month no other test here has changed
    const back = snapshot([monthDoc(day)], day);
    editDay(day).brisk = 10;
    saveDay(day);
    back();
    expect(readDay(day)).toEqual({});
    expect(dirtyDays(monthDoc(day))).toEqual([day]);
  });
});
