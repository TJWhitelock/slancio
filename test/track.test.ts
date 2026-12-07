// Choose what you track: the setting is checked like any other, and every count follows it, so an area that is
// switched off is hidden and never counts against the day.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { _setDocsForTest } from '../src/app/lib/docs.ts';
import { defaultCfg } from '../src/shared/model/defaults.ts';
import { cleanCfg, cleanBody } from '../src/shared/model/validate.ts';
import {
  activeParts,
  blocksFor,
  dayCounts,
  onPlan,
  ringParts,
  streak,
  studyGap,
  totalsIn,
} from '../src/app/lib/plan.ts';
import { studyLine } from '../src/app/lib/study.ts';
import { starterItems } from '../src/app/lib/reminders.ts';
import { monthChanges } from '../src/app/lib/home.ts';
import type { Cfg, Day, Track } from '../src/shared/model/types.ts';

const MON = '2026-11-16'; // a Monday: the starter plan has a gym block and a study block
const ALL: Track = { train: true, study: true, habits: true, food: 'meals' };

function setup(track: Partial<Track>, days: Record<string, Day> = {}, tweak: (c: Cfg) => void = () => {}) {
  const c = defaultCfg();
  c.settings.start = MON;
  c.settings.track = { ...ALL, ...track };
  tweak(c);
  const months: Record<string, { t: number; data: Record<string, Day> }> = {};
  for (const [d, v] of Object.entries(days)) (months[`m-${d.slice(0, 7)}`] ??= { t: 1, data: {} }).data[d] = v;
  _setDocsForTest({ cfg: { t: 1, data: c }, body: { t: 1, data: cleanBody({}) }, ...months });
}
const meal = { id: 'x', n: 'Oats', kcal: 300, p: 20, done: true };

describe('the setting', () => {
  it('starts with everything on and food as meals, so existing plans and backups are unchanged', () => {
    expect(defaultCfg().settings.track).toEqual(ALL);
    const old = defaultCfg() as unknown as { settings: Record<string, unknown> };
    delete old.settings.track;
    expect(cleanCfg(old).settings.track).toEqual(ALL);
  });
  it('keeps what was chosen, and only an exact false switches an area off', () => {
    const c = defaultCfg() as unknown as { settings: Record<string, unknown> };
    c.settings.track = { train: false, study: 'no', habits: 0, food: 'mfp' };
    expect(cleanCfg(c).settings.track).toEqual({ train: false, study: true, habits: true, food: 'mfp' });
    c.settings.track = { food: 'off' };
    expect(cleanCfg(c).settings.track.food).toBe('off');
  });
  it('turns anything strange back into the default', () => {
    for (const bad of [null, 'off', 5, [], { food: 'everything' }, { food: '__proto__' }, { food: { a: 1 } }]) {
      const c = defaultCfg() as unknown as { settings: Record<string, unknown> };
      c.settings.track = bad;
      expect(cleanCfg(c).settings.track, JSON.stringify(bad)).toEqual(ALL);
    }
  });
});

describe('the day follows the switches', () => {
  beforeEach(() => setup({}));
  it('has the workout and study blocks while those are on', () => {
    const b = blocksFor(MON);
    expect(b.base.some((x) => x.kind === 'gym')).toBe(true);
    expect(b.base.some((x) => x.kind === 'study')).toBe(true);
  });
  it('hides workout blocks, and the workout stops counting, when training is off', () => {
    setup(
      { train: false },
      { [MON]: { extra: [{ id: 'e1', s: '', e: '', label: 'Extra gym', kind: 'gym', mins: 60 }] } },
    );
    const b = blocksFor(MON);
    expect([...b.base, ...b.extra].some((x) => x.kind === 'gym')).toBe(false);
    expect(dayCounts(MON).train).toEqual({ done: 0, total: 0 });
  });
  it('hides study blocks, and they stop counting, when study is off', () => {
    setup(
      { study: false },
      { [MON]: { extra: [{ id: 'e2', s: '', e: '', label: 'Revision', kind: 'study', mins: 30, done: true }] } },
    );
    const b = blocksFor(MON);
    expect([...b.base, ...b.extra].some((x) => x.kind === 'study')).toBe(false);
    expect(studyLine(MON)).toBeNull();
    // The done study extra and Monday's study block are gone from the day's counts too.
    setup(
      {},
      { [MON]: { extra: [{ id: 'e2', s: '', e: '', label: 'Revision', kind: 'study', mins: 30, done: true }] } },
    );
    const on = dayCounts(MON).sched;
    setup(
      { study: false },
      { [MON]: { extra: [{ id: 'e2', s: '', e: '', label: 'Revision', kind: 'study', mins: 30, done: true }] } },
    );
    expect(dayCounts(MON).sched).toEqual({ done: on.done - 1, total: on.total - 2 });
  });
  it('leaves the weekly plan itself alone, so switching back on brings everything back', () => {
    setup({ train: false, study: false });
    expect(blocksFor(MON).base.some((x) => x.kind === 'gym')).toBe(false);
    setup({});
    expect(blocksFor(MON).base.some((x) => x.kind === 'gym')).toBe(true);
  });
  it('drops the daily habits when habits are off', () => {
    setup({ habits: false }, { [MON]: { brisk: 30, hab: { steps: true } } });
    expect(dayCounts(MON).habits).toEqual({ done: 0, total: 0 });
  });
  it('drops meals when food is off, even ones that were ticked', () => {
    setup({ food: 'off' }, { [MON]: { meals: { breakfast: meal } } });
    expect(dayCounts(MON).meals).toEqual({ done: 0, total: 0 });
  });
  it('counts food as one item in MyFitnessPal mode: done once totals are entered, whatever meals were ticked', () => {
    setup({ food: 'mfp' }, { [MON]: { meals: { breakfast: meal } } });
    expect(dayCounts(MON).meals).toEqual({ done: 0, total: 1 });
    setup({ food: 'mfp' }, { [MON]: { mfp: { kcal: 1800, p: null, c: null, f: null, fi: null } } });
    expect(dayCounts(MON).meals).toEqual({ done: 1, total: 1 });
  });
  it('on a day off, MyFitnessPal totals count only when entered, like meals that were had', () => {
    setup({ food: 'mfp' }, { [MON]: { off: 'Sick day' } });
    expect(dayCounts(MON).meals).toEqual({ done: 0, total: 0 });
    setup({ food: 'mfp' }, { [MON]: { off: 'Sick day', mfp: { kcal: null, p: 90, c: null, f: null, fi: null } } });
    expect(dayCounts(MON).meals).toEqual({ done: 1, total: 1 });
  });
  it('knows when totals are entered: any one of the five numbers', () => {
    expect(totalsIn(undefined)).toBe(false);
    expect(totalsIn({ kcal: null, p: null, c: null, f: null, fi: null })).toBe(false);
    expect(totalsIn({ kcal: null, p: null, c: null, f: null, fi: 12 })).toBe(true);
  });
});

describe('the ring and days on plan', () => {
  it('shows only the parts that are switched on', () => {
    setup({});
    expect(activeParts()).toEqual(['plan', 'train', 'eat', 'move']);
    setup({ train: false, food: 'off', habits: false });
    expect(activeParts()).toEqual(['plan']);
    setup({ study: false, habits: false, food: 'mfp' });
    expect(activeParts()).toEqual(['plan', 'train', 'eat']);
  });
  it('leaves the parts that are switched off empty, so they add nothing to the day', () => {
    const busy: Day = {
      gym: { choice: 'lowerA', done: true },
      meals: { breakfast: meal },
      brisk: 20,
      hab: { steps: true },
    };
    setup({ train: false, food: 'off', habits: false }, { [MON]: busy });
    const c = dayCounts(MON),
      p = ringParts(c);
    expect([p.train, p.eat, p.move]).toEqual([
      { done: 0, total: 0 },
      { done: 0, total: 0 },
      { done: 0, total: 0 },
    ]);
    expect(c.total).toBe(p.plan.total);
  });
  it('puts a study-only day on plan once its study is done, without meals or habits holding it back', () => {
    const studyOnly = (c: Cfg) => {
      c.schedule[1] = (c.schedule[1] ?? []).filter((b) => b.kind === 'study');
    };
    setup({ train: false, food: 'off', habits: false }, {}, studyOnly);
    expect(onPlan(MON)).toBe(false);
    const id = (blocksFor(MON).base[0] ?? { id: '' }).id;
    setup(
      { train: false, food: 'off', habits: false },
      { [MON]: { t: { [id]: { k: 'study', m: 60, l: 'Study' } } } },
      studyOnly,
    );
    expect(onPlan(MON)).toBe(true);
  });
});

describe('the getting-started list', () => {
  it('only asks for what is tracked', () => {
    setup({});
    expect(starterItems().map((x) => x.l)).toEqual([
      'Tick something on your schedule',
      'Tick a meal, or log what you ate',
      'Start a workout from the Train tab',
      'Add your first weigh-in',
    ]);
    setup({ train: false, habits: false, food: 'off' });
    expect(starterItems().map((x) => x.l)).toEqual(['Tick something on your schedule']);
  });
  it('asks for MyFitnessPal totals in that mode, ticked once any day has them', () => {
    setup({ food: 'mfp' });
    expect(starterItems().find((x) => /MyFitnessPal/.test(x.l))?.on).toBe(false);
    setup({ food: 'mfp' }, { [MON]: { mfp: { kcal: 1500, p: null, c: null, f: null, fi: null } } });
    expect(starterItems().find((x) => /MyFitnessPal/.test(x.l))?.on).toBe(true);
  });
});

describe('the study warning', () => {
  afterEach(() => vi.useRealTimers());
  it('warns about unplanned study hours only while study is tracked', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-17T12:00:00'));
    const lots = (c: Cfg) => {
      c.settings.studyMin = 60;
    };
    setup({}, {}, lots);
    expect(studyGap(MON)).not.toBeNull();
    setup({ study: false }, {}, lots);
    expect(studyGap(MON)).toBeNull();
  });
});

describe('the streak', () => {
  afterEach(() => vi.useRealTimers());
  const on = (d: string) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(`${d}T20:00:00`));
  };
  const TUE = '2026-11-17';
  const totals = { kcal: 1800, p: null, c: null, f: null, fi: null };
  it('counts days with MyFitnessPal totals in that mode', () => {
    on(TUE);
    setup({ food: 'mfp' }, { [MON]: { mfp: totals }, [TUE]: { mfp: totals } });
    expect(streak()).toBe(2);
  });
  it('does not count what was done in an area that is switched off', () => {
    on(TUE);
    const days: Record<string, Day> = {
      [MON]: { meals: { breakfast: meal } },
      [TUE]: {
        gym: { choice: 'lowerA', done: true },
        hab: { steps: true },
        extra: [{ id: 'e3', s: '', e: '', label: 'Revision', kind: 'study', mins: 30, done: true }],
      },
    };
    setup({}, days);
    expect(streak()).toBe(2);
    setup({ train: false, study: false, habits: false, food: 'off' }, days);
    expect(streak()).toBe(0);
    setup({ food: 'mfp' }, { [MON]: { meals: { breakfast: meal } } });
    vi.setSystemTime(new Date(`${MON}T20:00:00`));
    expect(streak()).toBe(0);
  });
});

describe("Home's month", () => {
  it('leaves out lifts when training is off', () => {
    const days: Record<string, Day> = {
      '2026-11-02': { gym: { choice: 'lowerA', done: true, sets: { hipthrust: [{ w: 60, r: 10 }] } } },
      '2026-11-30': { gym: { choice: 'lowerA', done: true, sets: { hipthrust: [{ w: 70, r: 10 }] } } },
    };
    setup({}, days);
    expect(monthChanges('2026-12-07')).toEqual([{ l: 'Hip thrust', v: '+10 kg' }]);
    setup({ train: false }, days);
    expect(monthChanges('2026-12-07')).toEqual([]);
  });
});
