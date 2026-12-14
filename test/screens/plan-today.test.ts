// Counting a day and finding what is on now (lib/plan.ts).
import { describe, it, expect } from 'vitest';
import { _setDocsForTest } from '../../src/app/lib/docs.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { dayCounts, nowItem } from '../../src/app/lib/plan.ts';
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

describe('day counts', () => {
  it('never counts reminders or free time, and counts optional items only once ticked', () => {
    setup();
    const c = dayCounts(MON);
    expect(c.sched.total).toBe(3); // wake, gym, study
    expect(c.meals.total).toBe(4);
    setup({ [MON]: { t: { o: { k: 'optional', m: 0 } } } as unknown as Day });
    expect(dayCounts(MON).sched).toEqual({ done: 1, total: 4 });
  });
  it('adds up: the ring total is the sum of the sections', () => {
    setup({ [MON]: { t: { a: { k: 'routine', m: 0 } }, meals: { breakfast: { done: true } } } as unknown as Day });
    const c = dayCounts(MON);
    expect(c.done).toBe(c.sched.done + c.meals.done + c.habits.done);
    expect(c.total).toBe(c.sched.total + c.meals.total + c.habits.total);
    expect(c.done).toBe(2);
  });
  it('a day off needs nothing but still counts meals that were eaten', () => {
    setup({ [MON]: { off: 'Holiday', meals: { lunch: { done: true } } } as unknown as Day });
    expect(dayCounts(MON)).toMatchObject({ done: 1, total: 1 });
  });
});

describe('now and next', () => {
  it('shows the block happening now, else the next one, skipping reminders and done items', () => {
    setup();
    expect(nowItem(MON, '18:30')).toMatchObject({ id: 'g', current: true });
    expect(nowItem(MON, '12:00')).toMatchObject({ id: 'g', current: false }); // work is a reminder, so not "now"
    setup({ [MON]: { gym: { choice: 'none' } } as unknown as Day });
    expect(nowItem(MON, '18:30')).toMatchObject({ id: 's', current: false });
    expect(nowItem(MON, '23:00')).toBeNull();
  });
  it('counts an item with no end time as happening for 30 minutes from its start', () => {
    setup();
    expect(nowItem(MON, '07:10')).toMatchObject({ id: 'a', current: true });
    expect(nowItem(MON, '07:31')).toMatchObject({ id: 'g', current: false });
    expect(nowItem(MON, '22:15')).toMatchObject({ id: 'o', current: true });
  });
});
