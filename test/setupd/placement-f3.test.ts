import { describe, expect, it } from 'vitest';
import { cfg } from '../../src/app/lib/docs.ts';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { splitDay, timeline, type Item } from '../../src/app/lib/today.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { exerciseOf } from '../../src/shared/model/exerciseplan.ts';
import { gymSchedule } from '../../src/shared/model/gymdays.ts';
import type { Block } from '../../src/shared/model/types.ts';
import { useDocs as loadDocs } from '../fixtures.ts';
import { freshEach } from './helpers.ts';

freshEach();

const MON = '2026-12-28';
const deps = { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null };
async function begin(planBy: FirstRun['planBy']): Promise<void> {
  loadDocs();
  F._resetFlowForTest();
  F.startQuick();
  const r: FirstRun = {
    first: 'Ben',
    last: 'Hale',
    handle: '',
    sex: 'male',
    born: '1995-06',
    areas: { exercise: true, study: false, diet: false, planner: false },
    planBy,
    pic: null,
  };
  expect(await finishFirstRun(r, false, deps)).toBe(true);
}
/** The audit's (b): weight training at a gym, some lifting, general fitness, Monday, Wednesday and Friday, 45 min. */
const lifter = (o: Partial<F.ExDraft> = {}): F.ExDraft => ({
  ...F.exDraft(),
  gym: true,
  place: 'gym',
  level: 'some',
  aim: 'general',
  avail: [1, 3, 5],
  lifts: 3,
  liftMins: 45,
  ...o,
});
const gymOn = (d: number): Block[] => (cfg().schedule[d] ?? []).filter((b) => b.kind === 'gym');
const gymDays = (): number[] => [1, 2, 3, 4, 5, 6, 0].filter((d) => gymOn(d).length > 0);
const allGym = (): Block[] => Object.values(cfg().schedule).flatMap((bs) => bs.filter((b) => b.kind === 'gym'));
const name = (x: Item): string =>
  x.k === 'block' ? x.b.label : x.k === 'extra' ? x.x.label : x.k === 'cardio' ? `cardio ${x.label}` : x.k;

describe('H1: Just the days straight away puts the workouts on their days', () => {
  it('Exercise saved: a gym block on each workout day, at no time, its length kept as minutes', async () => {
    await begin('days');
    expect(allGym()).toEqual([]);
    expect(F.saveArea('exercise', lifter())).toBeNull();
    expect(gymDays()).toEqual([1, 3, 5]);
    for (const b of allGym()) {
      expect([b.s, b.e]).toEqual(['', '']);
      expect(b.m).toBeGreaterThanOrEqual(45);
    }
    expect(JSON.stringify(cfg().schedule)).not.toMatch(/"s":"\d/);
  });
  it('Today on those days: the workout under Any time today; none on the other days', async () => {
    await begin('days');
    expect(F.saveArea('exercise', lifter())).toBeNull();
    for (const i of [0, 2, 4]) expect(splitDay(timeline(addD(MON, i))).anytime.map(name)).toContain('Gym session');
    for (const i of [1, 3, 5, 6]) expect(timeline(addD(MON, i)).map(name)).not.toContain('Gym session');
  });
  it('passing back through Exercise unchanged writes nothing more', async () => {
    await begin('days');
    expect(F.saveArea('exercise', lifter())).toBeNull();
    const was = JSON.stringify(cfg().schedule);
    expect(F.saveArea('exercise', F.draftOf('exercise'))).toBeNull();
    expect(JSON.stringify(cfg().schedule)).toBe(was);
  });
  it('a fourth day: four workouts, every one at no time (no 18:00 or 10:00 made up)', async () => {
    await begin('days');
    expect(F.saveArea('exercise', lifter())).toBeNull();
    expect(F.saveArea('exercise', lifter({ avail: [1, 2, 4, 6], lifts: 4 }))).toBeNull();
    expect(gymDays()).toEqual(
      exerciseOf(cfg())
        .plan?.split?.weekdays.slice()
        .sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)),
    );
    expect(allGym()).toHaveLength(4);
    for (const b of allGym()) expect([b.s, b.e]).toEqual(['', '']);
  });
  it('weight training taken off again: the workouts leave the week', async () => {
    await begin('days');
    expect(F.saveArea('exercise', lifter())).toBeNull();
    expect(
      F.saveArea('exercise', {
        ...lifter(),
        gym: false,
        cardio: 'yes',
        cardioActs: ['swim'],
        cardioPer: 2,
        cardioMins: 30,
        cardioLong: 'none',
      }),
    ).toBeNull();
    expect(allGym()).toEqual([]);
  });
  it('Plan by to Days and times afterwards: the workouts stay at no time until a time is given', async () => {
    await begin('days');
    expect(F.saveArea('exercise', lifter())).toBeNull();
    F.setPlanBy('times');
    expect(F.flowView()).toBe('planner');
    expect(F.saveArea('planner', { ...F.draftOf('planner'), wake: '06:30', bed: '23:00' })).toBeNull();
    expect(gymDays()).toEqual([1, 3, 5]);
    for (const b of allGym()) expect([b.s, b.e]).toEqual(['', '']);
    expect(F.timesNow()).not.toMatch(/Gym/);
  });
});

describe('H1 with Days and times: the blocks written before Your day take its answers', () => {
  it('a Start time: the workouts at it once Your day is saved', async () => {
    await begin('times');
    expect(F.saveArea('exercise', lifter({ gymTime: '18:00' }))).toBeNull();
    expect(F.saveArea('planner', { ...F.draftOf('planner'), wake: '06:30', bed: '23:00' })).toBeNull();
    expect(gymDays()).toEqual([1, 3, 5]);
    for (const b of allGym()) expect(b.s).toBe('18:00');
  });
  it('no Start time: still at no time once Your day is saved', async () => {
    await begin('times');
    expect(F.saveArea('exercise', lifter({ gymTime: '' }))).toBeNull();
    expect(F.saveArea('planner', { ...F.draftOf('planner'), wake: '06:30', bed: '23:00' })).toBeNull();
    expect(gymDays()).toEqual([1, 3, 5]);
    for (const b of allGym()) expect([b.s, b.e]).toEqual(['', '']);
  });
});

describe('gymSchedule: a new gym day in a week of workouts at no time gets none', () => {
  it('no usual time made up', () => {
    const sch: Record<number, Block[]> = {
      1: [{ id: 'g1', s: '', e: '', m: 45, label: 'Gym session', kind: 'gym' }],
      3: [{ id: 'g3', s: '', e: '', m: 45, label: 'Gym session', kind: 'gym' }],
    };
    const out = gymSchedule(sch, [1, 3, 6], [1, 3], () => 'new');
    expect(out[6]).toEqual([{ id: 'new', s: '', e: '', m: 45, label: 'Gym session', kind: 'gym' }]);
  });
  it('a week with a time still gives a new day that time', () => {
    const sch: Record<number, Block[]> = {
      1: [{ id: 'g1', s: '07:00', e: '08:00', label: 'Gym session', kind: 'gym' }],
    };
    expect(gymSchedule(sch, [1, 3], [1], () => 'new')[3]).toEqual([
      { id: 'new', s: '07:00', e: '08:00', label: 'Gym session', kind: 'gym' },
    ]);
  });
});
