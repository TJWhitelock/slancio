// Phase 18, the week view: each day's parts and study, and the week's targets against what's done.
import { describe, expect, it } from 'vitest';
import { _setDocsForTest, cfg, readDay } from '../../src/app/lib/docs.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { cleanBody, cleanCfg, cleanDay } from '../../src/shared/model/validate.ts';
import { review, weekDays, weekTargets } from '../../src/app/lib/week.ts';
import { markReviewed, setOff } from '../../src/app/lib/changes/day.ts';
import { monthStudy } from '../../src/app/lib/study.ts';
import { planWeek, weekPlan } from '../../src/app/lib/changes/plan.ts';
import { weekStats } from '../../src/app/lib/plan.ts';
import { today, wkStart, addD } from '../../src/shared/model/dates.ts';
import type { Day, Track } from '../../src/shared/model/types.ts';

const WS = wkStart(today());
function setup(days: Record<string, Day> = {}, track: Partial<Track> = {}) {
  const c = defaultCfg();
  c.settings.start = addD(WS, -7);
  // Track macros by default here, so the protein target counts (18 Dec: "Tick it's done" weighs nothing).
  c.settings.track = { ...c.settings.track, food: 'mfp', ...track };
  const months: Record<string, { t: number; data: Record<string, Day> }> = {};
  for (const [d, v] of Object.entries(days)) (months[`m-${d.slice(0, 7)}`] ??= { t: 1, data: {} }).data[d] = v;
  _setDocsForTest({ cfg: { t: 1, data: c }, body: { t: 1, data: cleanBody({}) }, ...months });
}

describe('the week grid', () => {
  it('has seven days from Monday, with the parts switched on, study minutes and days off', () => {
    setup({
      [WS]: { t: { 'mon-study': { m: 45, k: 'study', l: 'Study' } } },
      [addD(WS, 1)]: { off: 'Holiday' },
    });
    const w = weekDays(addD(WS, 3));
    expect(w.days.map((x) => x.d)).toEqual(Array.from({ length: 7 }, (_, i) => addD(WS, i)));
    expect(w.parts).toEqual(['plan', 'train', 'eat', 'move']);
    expect(w.days[0]?.study).toBe(45);
    expect(w.days[0]?.parts.plan?.done).toBeGreaterThanOrEqual(1);
    expect(w.days[1]?.off).toBe(true);
    setup({}, { train: false, food: 'off', habits: false, weight: false });
    expect(weekDays(WS).parts).toEqual(['plan']);
  });
  it('marks days before the plan started and days still to come', () => {
    setup();
    const w = weekDays(addD(WS, -7 - 3)); // the week before the plan's first week
    expect(w.days.every((x) => x.before)).toBe(true);
    const next = weekDays(addD(WS, 7));
    expect(next.days.every((x) => x.future && x.on === null)).toBe(true);
  });
});

describe('the week targets', () => {
  it('lists each area switched on with a target, done against planned (days on plan went, 14 Dec)', () => {
    setup({ [WS]: { t: { 'mon-study': { m: 90, k: 'study', l: 'Study' } } } });
    const t = weekTargets(WS);
    expect(t.map((x) => x.k)).toEqual(['lifts', 'class', 'study', 'protein', 'brisk']);
    expect(t.find((x) => x.k === 'study')).toMatchObject({ done: 90, of: 300, unit: 'min' });
    expect(t.find((x) => x.k === 'lifts')).toMatchObject({ done: 0, of: 3 });
  });
  it('leaves out what is switched off or has no target', () => {
    setup({}, { train: false, study: false, food: 'off', habits: false });
    expect(weekTargets(WS).map((x) => x.k)).toEqual([]);
  });
});

describe('the weekly review', () => {
  // A fixed past week, so the days are all over: Mon 16 to Sun 22 Nov 2026.
  const MON = '2026-11-16',
    SUN = '2026-11-22';
  function seed(days: Record<string, Day> = {}) {
    const c = defaultCfg();
    c.settings.start = '2026-11-09';
    c.settings.lifts = 2;
    c.settings.track.food = 'mfp';
    const months: Record<string, { t: number; data: Record<string, Day> }> = {};
    for (const [d, v] of Object.entries(days)) (months[`m-${d.slice(0, 7)}`] ??= { t: 1, data: {} }).data[d] = v;
    _setDocsForTest({ cfg: { t: 1, data: c }, body: { t: 1, data: cleanBody({}) }, ...months });
  }
  it('shows from Sunday 5pm through Monday, then not, and not once read', () => {
    seed({ [MON]: { gym: { choice: 'lowerA', done: true } }, '2026-11-18': { gym: { choice: 'upper', done: true } } });
    expect(review(SUN, 16)).toBeNull();
    expect(review(SUN, 17)).toMatchObject({ ws: MON, sunday: SUN, title: 'Your week' });
    expect(review('2026-11-23', 9)).toMatchObject({ ws: MON, title: 'Last week' });
    expect(review('2026-11-24', 9)).toBeNull();
    markReviewed(SUN);
    expect(review('2026-11-23', 9)).toBeNull();
  });
  it('picks the best-kept target as the win and the weakest as the tip', () => {
    seed({ [MON]: { gym: { choice: 'lowerA', done: true } }, '2026-11-18': { gym: { choice: 'upper', done: true } } });
    const r = review('2026-11-23', 9);
    expect(r?.win).toBe('Both workouts done.');
    // Nothing else was done: the tip is for the weakest area, the first listed among the zeros.
    expect(r?.tip).toBe('Book next week’s class now, while you think of it.');
  });
  it('is not shown before the plan’s first week', () => {
    seed();
    expect(review('2026-11-09', 9)).toBeNull(); // the Monday the plan starts: last week is before it
  });
});

describe('week plans', () => {
  const MON = wkStart(today());
  it('busy: a workout fewer and half the study target; away: days off from today; normal clears both', () => {
    setup();
    const before = weekStats(MON);
    planWeek(MON, today(), 'busy');
    expect(weekPlan(MON, today())).toBe('busy');
    expect(weekStats(MON).liftTarget).toBe(before.liftTarget - 1);
    expect(weekStats(MON).studyTarget).toBe(before.studyTarget / 2);
    planWeek(MON, today(), 'away');
    expect(weekPlan(MON, today())).toBe('away');
    expect(readDay(addD(MON, 6)).off).toBe('Holiday');
    expect(cfg().busy).not.toContain(MON);
    planWeek(MON, today(), 'normal');
    expect(weekPlan(MON, today())).toBe('normal');
    expect(readDay(addD(MON, 6)).off).toBeUndefined();
  });
  it('away leaves past days alone, and normal keeps a sick day you set yourself', () => {
    const next = addD(MON, 7);
    setup({ [addD(next, 2)]: { off: 'Sick day' } });
    planWeek(next, addD(next, 1), 'away'); // as if it were Tuesday of that week
    expect(readDay(next).off).toBeUndefined();
    expect(readDay(addD(next, 1)).off).toBe('Holiday');
    planWeek(next, addD(next, 1), 'normal');
    expect(readDay(addD(next, 2)).off).toBe('Sick day');
  });
  it('saved plans keep busy Mondays only, each once', () => {
    const c = defaultCfg() as unknown as { busy: unknown };
    c.busy = ['2026-11-16', '2026-11-16', '2026-11-17', 'x'];
    expect(cleanCfg(c).busy).toEqual(['2026-11-16']);
  });
});

describe('the weekly score for any week (14 Dec)', () => {
  const MON = '2026-11-16';
  function seed(days: Record<string, Day> = {}) {
    const c = defaultCfg();
    c.settings.start = '2026-11-09';
    c.settings.track.food = 'mfp';
    const months: Record<string, { t: number; data: Record<string, Day> }> = {};
    for (const [d, v] of Object.entries(days)) (months[`m-${d.slice(0, 7)}`] ??= { t: 1, data: {} }).data[d] = v;
    _setDocsForTest({ cfg: { t: 1, data: c }, body: { t: 1, data: cleanBody({}) }, ...months });
  }
  it('a past week, read from any of its days, is the same week: days off take protein days out of the target', () => {
    seed({ '2026-11-17': { off: 'Holiday' }, '2026-11-18': { off: 'Holiday' } });
    const p = (d: string) => weekTargets(d, '2026-12-01').find((x) => x.k === 'protein');
    expect(p(MON)).toMatchObject({ done: 0, of: 5 });
    expect(p('2026-11-22')).toMatchObject({ done: 0, of: 5 });
  });
  it("Monday's review and Sunday evening's are of the same week", () => {
    seed({ '2026-11-17': { off: 'Holiday' } });
    expect(review('2026-11-23', 9)).toMatchObject({ ws: MON, good: false });
    expect(review('2026-11-22', 18)).toMatchObject({ ws: MON, good: false });
  });
  it('no review when nothing had a target', () => {
    const c = defaultCfg();
    c.settings.start = '2026-11-09';
    for (const k of Object.keys(c.schedule)) c.schedule[Number(k)] = [];
    c.settings.track = { ...c.settings.track, food: 'off', habits: false, weight: false, train: false, study: false };
    _setDocsForTest({ cfg: { t: 1, data: c }, body: { t: 1, data: cleanBody({}) } });
    expect(review('2026-11-23', 9)).toBeNull();
  });
});

describe('more about week plans and saved data', () => {
  it('away means holidays: a week of sick days is not away', () => {
    setup();
    const next = addD(wkStart(today()), 7);
    for (let i = 0; i < 7; i++) setOff(addD(next, i), 'Sick day');
    expect(weekPlan(next, today())).toBe('normal');
  });
  it('busy and exam weeks drop one workout between them, and the halved study adds up across the days', () => {
    const c = defaultCfg();
    c.settings.start = '2026-11-02';
    c.settings.exam = '2026-12-04';
    c.busy = ['2026-11-30'];
    _setDocsForTest({ cfg: { t: 1, data: c }, body: { t: 1, data: cleanBody({}) } });
    expect(weekStats('2026-12-02')).toMatchObject({ liftTarget: 2, studyTarget: 3.5 }); // 2.5 h + the freed hour
    cfg().settings.exam = '';
    const busy = monthStudy('2026-11-30');
    cfg().busy = [];
    expect(monthStudy('2026-11-30').target - busy.target).toBe(30); // Monday 30 Nov: half its hour
  });
  it('keeps rv only as true, and up to 60 busy Mondays in order', () => {
    expect(cleanDay({ rv: true }).rv).toBe(true);
    expect(cleanDay({ rv: 'yes' }).rv).toBeUndefined();
    const c = defaultCfg() as unknown as { busy: unknown };
    const mondays = Array.from({ length: 70 }, (_, i) => addD('2026-01-05', i * 7));
    c.busy = [...mondays].reverse();
    const out = cleanCfg(c).busy;
    expect(out).toHaveLength(60);
    expect(out[0]).toBe(mondays[10]);
    expect(out[59]).toBe(mondays[69]);
  });
});

describe('review and plan details', () => {
  const MON = '2026-11-16';
  function seed(days: Record<string, Day> = {}, set: (c: ReturnType<typeof defaultCfg>) => void = () => {}) {
    const c = defaultCfg();
    c.settings.start = '2026-11-09';
    set(c);
    const months: Record<string, { t: number; data: Record<string, Day> }> = {};
    for (const [d, v] of Object.entries(days)) (months[`m-${d.slice(0, 7)}`] ??= { t: 1, data: {} }).data[d] = v;
    _setDocsForTest({ cfg: { t: 1, data: c }, body: { t: 1, data: cleanBody({}) }, ...months });
  }
  it('a win needs at least half of a target done', () => {
    seed({ [MON]: { gym: { choice: 'lowerA', done: true } } }, (c) => {
      c.settings.lifts = 3;
    });
    expect(review('2026-11-23', 9)?.win).toBeNull(); // 1 of 3 workouts isn't a win
  });
  it('says one workout of one plainly (G review r1a #6)', () => {
    seed({ [MON]: { gym: { choice: 'lowerA', done: true } } }, (c) => {
      c.settings.lifts = 1;
      c.settings.pilates = 0;
    });
    expect(review('2026-11-23', 9)?.win).toBe('Workout done.');
  });
  it('names the class the way the plan does', () => {
    seed({ [MON]: { gym: { choice: 'pilates', done: true } } }, (c) => {
      c.settings.className = 'Barre';
      c.settings.pilates = 1;
      c.settings.lifts = 2;
    });
    expect(weekTargets(MON, '2026-12-01').find((x) => x.k === 'class')?.label).toBe('Barre classes');
    expect(review('2026-11-23', 9)?.win).toBe('One of one Barre class done.');
  });
  it('a week still to come has nothing done yet', () => {
    seed();
    expect(weekTargets('2026-11-30', '2026-11-25').every((x) => x.done === 0)).toBe(true);
  });
  it('away sticks when a day in the week is already a sick day, and leaves the plan alone', () => {
    seed({ '2026-11-21': { off: 'Sick day' } }); // Saturday of that week
    const before = JSON.stringify(cfg());
    planWeek(MON, '2026-11-20', 'away');
    expect(weekPlan(MON, '2026-11-20')).toBe('away');
    expect(readDay('2026-11-21').off).toBe('Sick day');
    expect(JSON.stringify(cfg())).toBe(before); // busy didn't change, so nothing about the plan did
  });
});
