// Home and the day ring: the four ring parts, days on plan, this month's changes and the greeting.
import { readdirSync, readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { _setDocsForTest } from '../src/app/lib/docs.ts';
import { defaultCfg } from '../src/shared/model/defaults.ts';
import { dayCounts, onPlan, ringParts, weekOnPlan } from '../src/app/lib/plan.ts';
import { greeting, monthChanges, signed } from '../src/app/lib/home.ts';
import { cleanBody } from '../src/shared/model/validate.ts';
import type { Cfg, Day, Meas } from '../src/shared/model/types.ts';

const MON = '2026-11-16'; // a Monday, with a gym block in the starter plan
function setup(days: Record<string, Day> = {}, meas: Meas[] = [], tweak: (c: Cfg) => void = () => {}) {
  const c = defaultCfg();
  c.settings.start = MON;
  tweak(c);
  const months: Record<string, { t: number; data: Record<string, Day> }> = {};
  for (const [d, v] of Object.entries(days)) (months[`m-${d.slice(0, 7)}`] ??= { t: 1, data: {} }).data[d] = v;
  _setDocsForTest({ cfg: { t: 1, data: c }, body: { t: 1, data: cleanBody({ meas }) }, ...months });
}
const sum = (p: ReturnType<typeof ringParts>, k: 'done' | 'total') => p.plan[k] + p.train[k] + p.eat[k] + p.move[k];

describe('the day ring', () => {
  beforeEach(() => setup());
  it('splits the day into Plan, Train, Eat and Move that add up to the day', () => {
    setup({ [MON]: { meals: { breakfast: { id: 'x', n: 'Oats', kcal: 300, p: 20, done: true } }, brisk: 20 } });
    const c = dayCounts(MON),
      p = ringParts(c);
    expect(sum(p, 'total')).toBe(c.total);
    expect(sum(p, 'done')).toBe(c.done);
    expect(p.train.total).toBe(1); // Monday's gym block
    expect(p.eat).toEqual({ done: 1, total: 4 });
    expect(p.move.done).toBe(1); // the brisk minutes
    expect(p.plan.total).toBe(c.sched.total - 1);
  });
  it('counts the workout as done once it is finished', () => {
    setup({ [MON]: { gym: { choice: 'lowerA', done: true } } });
    expect(ringParts(dayCounts(MON)).train).toEqual({ done: 1, total: 1 });
  });
  it('asks nothing on a day off, but still counts meals that were had', () => {
    setup({ [MON]: { off: 'Sick day', meals: { lunch: { id: 'y', n: 'Soup', kcal: 300, p: 10, done: true } } } });
    const p = ringParts(dayCounts(MON));
    expect([p.plan.total, p.train.total, p.move.total]).toEqual([0, 0, 0]);
    expect(p.eat).toEqual({ done: 1, total: 1 });
  });
  it('has no training part on a day without a gym block', () => {
    expect(ringParts(dayCounts('2026-11-17')).train.total).toBe(0); // Tuesday
  });
});

describe('days on plan', () => {
  const mealsOnly = (c: Cfg) => {
    c.schedule[1] = [];
    c.habits = [];
    c.settings.show = { ...c.settings.show, brisk: false, weigh: false };
  };
  const had = (n: number): Day => ({
    meals: Object.fromEntries(
      (['breakfast', 'lunch', 'dinner', 'snack'] as const)
        .slice(0, n)
        .map((s) => [s, { id: s, n: s, kcal: 1, p: 1, done: true }]),
    ),
  });
  it('counts a day as on plan when at least 80% of it is done', () => {
    setup({ [MON]: had(4) }, [], mealsOnly);
    expect(dayCounts(MON).total).toBe(4);
    expect(onPlan(MON)).toBe(true);
    setup({ [MON]: had(3) }, [], mealsOnly); // 75%
    expect(onPlan(MON)).toBe(false);
  });
  it('counts exactly 80% as on plan (4 of 5)', () => {
    setup({ [MON]: had(4) }, [], (c) => {
      mealsOnly(c);
      c.habits = [{ k: 'steps', label: 'Steps', sub: '' }];
    });
    expect(dayCounts(MON)).toMatchObject({ done: 4, total: 5 });
    expect(onPlan(MON)).toBe(true);
  });
  it('counts today once it reaches 80%, without it being a day off', () => {
    setup({ [MON]: had(4) }, [], mealsOnly);
    expect(weekOnPlan(MON)).toMatchObject({ on: 1, of: 1 });
    expect(weekOnPlan(MON).days[0]?.state).toBe('on');
  });
  it('leaves out days before the plan started', () => {
    setup({}, [], (c) => {
      c.settings.start = '2026-11-18'; // a Wednesday
    });
    const w = weekOnPlan('2026-11-19');
    expect(w.days.map((x) => x.state).slice(0, 3)).toEqual(['before', 'before', 'missed']);
    expect(w).toMatchObject({ on: 0, of: 1 });
  });
  it('counts a day off as on plan', () => {
    setup({ [MON]: { off: 'Holiday' } });
    expect(onPlan(MON)).toBe(true);
  });
  it('gives the week so far: days before today, and today only once it is on plan', () => {
    setup({ [MON]: { off: 'Holiday' }, '2026-11-17': { off: 'Holiday' } });
    const w = weekOnPlan('2026-11-18'); // Wednesday, nothing done yet
    expect(w).toMatchObject({ on: 2, of: 2 });
    expect(w.days.map((x) => x.state)).toEqual(['on', 'on', 'today', 'future', 'future', 'future', 'future']);
    setup({ [MON]: { off: 'Holiday' }, '2026-11-17': {}, '2026-11-18': { off: 'Sick day' } });
    expect(weekOnPlan('2026-11-18')).toMatchObject({ on: 2, of: 3 });
  });
  it('gives each day how much of it is done: a day off is full, half the meals is a half', () => {
    setup({ [MON]: had(2), '2026-11-17': { off: 'Holiday' } }, [], mealsOnly);
    const f = weekOnPlan('2026-11-17').days.map((x) => x.f);
    expect(f.slice(0, 2)).toEqual([0.5, 1]);
  });
});

describe("this month's changes", () => {
  it('shows waist and hips since the last measurement four weeks ago', () => {
    setup({}, [
      { d: '2026-11-01', waist: 80, hips: 100 },
      { d: '2026-11-20', waist: 79.2, hips: 100.3 },
      { d: '2026-12-05', waist: 78.8, hips: 100.5 },
    ]);
    expect(monthChanges('2026-12-07')).toEqual([
      { l: 'Waist', v: '−1.2 cm' },
      { l: 'Hips', v: '+0.5 cm' },
    ]);
  });
  it('uses the first measurement in the month when there is none before it', () => {
    setup({}, [
      { d: '2026-11-20', waist: 79.2, hips: null },
      { d: '2026-12-05', waist: 78.8, hips: null },
    ]);
    expect(monthChanges('2026-12-07')).toEqual([{ l: 'Waist', v: '−0.4 cm' }]);
  });
  it('ignores a reading from long before the month', () => {
    setup({}, [
      { d: '2026-08-01', waist: 85, hips: 100 },
      { d: '2026-12-05', waist: 78.8, hips: 100.5 },
    ]);
    expect(monthChanges('2026-12-07')).toEqual([]);
  });
  it('needs two measurements on different days', () => {
    setup({}, [{ d: '2026-12-05', waist: 78.8, hips: 100 }]);
    expect(monthChanges('2026-12-07')).toEqual([]);
  });
  it('shows the lift that went up most', () => {
    setup({
      '2026-11-02': {
        gym: { choice: 'lowerA', done: true, sets: { hipthrust: [{ w: 60, r: 10 }], rdl: [{ w: 30, r: 8 }] } },
      },
      '2026-11-30': {
        gym: { choice: 'lowerA', done: true, sets: { hipthrust: [{ w: 70, r: 10 }], rdl: [{ w: 32.5, r: 8 }] } },
      },
    });
    expect(monthChanges('2026-12-07')).toEqual([{ l: 'Hip thrust', v: '+10 kg' }]);
  });
  it('leaves lifts out when none went up', () => {
    setup({
      '2026-11-30': { gym: { choice: 'lowerA', done: true, sets: { hipthrust: [{ w: 60, r: 10 }] } } },
      '2026-12-03': { gym: { choice: 'lowerA', done: true, sets: { hipthrust: [{ w: 60, r: 8 }] } } },
    });
    expect(monthChanges('2026-12-07')).toEqual([]);
  });
});

describe('small wording helpers', () => {
  it('signs a change with a real minus', () => {
    expect([signed(-1.2, ' cm'), signed(0.5, ' cm'), signed(10, ' kg'), signed(0, ' cm')]).toEqual([
      '−1.2 cm',
      '+0.5 cm',
      '+10 kg',
      'No change',
    ]);
  });
  it('greets by the time of day', () => {
    expect([greeting(5), greeting(11), greeting(12), greeting(17), greeting(18), greeting(23)]).toEqual([
      'Good morning',
      'Good morning',
      'Good afternoon',
      'Good afternoon',
      'Good evening',
      'Good evening',
    ]);
  });
});

describe('the installed app and the words on screen', () => {
  const root = new URL('../', import.meta.url);
  it('opens on Home when started from the phone home screen', () => {
    const m = JSON.parse(readFileSync(new URL('public/manifest.webmanifest', root), 'utf8')) as { start_url: string };
    expect(m.start_url).toBe('/');
  });
  it('calls the tabs Train and Eat, never Gym or Food', () => {
    const files = [
      'README.md',
      ...readdirSync(new URL('src/app/', root), { recursive: true })
        .map(String)
        .filter((f) => /\.tsx?$/.test(f))
        .map((f) => `src/app/${f}`),
    ];
    const left = files.flatMap((f) =>
      readFileSync(new URL(f, root), 'utf8')
        .split('\n')
        .map((line, i) => ({ f, i: i + 1, line }))
        .filter(({ line }) => !/^\s*(\/\/|\*|\/\*)/.test(line))
        .filter(({ line }) => /\b(Gym|Food) tab\b|\b(in|on|from) (the )?(Gym|Food)\b/.test(line)),
    );
    expect(left.map(({ f, i }) => `${f}:${i}`)).toEqual([]);
  });
});
