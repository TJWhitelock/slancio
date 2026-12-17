// First impressions: a plan as long as the person needs (or until their exam), a calorie formula for people who
// would rather not give their sex, and spotting a brand-new account.
import { describe, expect, it, vi } from 'vitest';
import { _setDocsForTest } from '../../src/app/lib/docs.ts';
import { blockIn, defaultCfg, lighterIn, shapeFor } from '../../src/shared/model/defaults.ts';
import { cleanBody, cleanCfg } from '../../src/shared/model/validate.ts';
import { blkChoices, blkText, blockRanges, phase, planEnd, weeksText } from '../../src/app/lib/plan.ts';
import { hasAnyData } from '../../src/app/lib/progress.ts';
import { buildPlan, defaultAnswers, planEndFrom, suggestTargets, weeksUntil } from '../../src/app/lib/setup.ts';
import type { Cfg, Day, Meas } from '../../src/shared/model/types.ts';

const MON = '2026-11-16';
function setup(days: Record<string, Day> = {}, tweak: (c: Cfg) => void = () => {}, meas: Meas[] = []) {
  const c = defaultCfg();
  c.settings.start = MON;
  tweak(c);
  const months: Record<string, { t: number; data: Record<string, Day> }> = {};
  for (const [d, v] of Object.entries(days)) (months[`m-${d.slice(0, 7)}`] ??= { t: 1, data: {} }).data[d] = v;
  _setDocsForTest({ cfg: { t: 1, data: c }, body: { t: 1, data: cleanBody({ meas }) }, ...months });
}

describe('the shape of a plan', () => {
  it('keeps the 26-week plan as it was: settle in for 2 weeks, lighter weeks 9 and 18, three blocks', () => {
    const s = shapeFor(26);
    expect(s).toEqual({ weeks: 26, settleIn: 2, lighter: [9, 18] });
    expect([1, 9, 10, 18, 19, 26].map((w) => blockIn(w, s))).toEqual([1, 1, 2, 2, 3, 3]);
    expect([8, 9, 18].map((w) => lighterIn(w, s))).toEqual([false, true, true]);
  });
  it('scales the blocks for shorter plans: two lighter weeks from 12 weeks, one from 8, none below', () => {
    expect(shapeFor(12)).toEqual({ weeks: 12, settleIn: 2, lighter: [4, 8] });
    expect(shapeFor(16).lighter).toEqual([6, 11]);
    expect(shapeFor(8)).toEqual({ weeks: 8, settleIn: 2, lighter: [4] });
    expect(shapeFor(6)).toEqual({ weeks: 6, settleIn: 1, lighter: [] });
    expect(blockIn(7, shapeFor(8))).toBe(2);
    expect(blockIn(5, shapeFor(6))).toBe(1);
  });
  it('follows the plan length in the settings', () => {
    setup({}, (c) => {
      c.settings.weeks = 12;
    });
    expect(phase(4)).toMatchObject({ name: 'Lighter week', light: true });
    expect(phase(12).name).toBe('Block 3');
    expect(phase(13).name).toBe('Plan complete');
    expect(planEnd()).toBe('2027-02-07');
  });
  it("describes each block's weeks", () => {
    expect(blockRanges(shapeFor(26))).toEqual([
      [1, 9],
      [10, 18],
      [19, 26],
    ]);
    expect(blockRanges(shapeFor(8))).toEqual([
      [1, 4],
      [5, 8],
    ]);
    expect(blockRanges(shapeFor(6))).toEqual([[1, 6]]);
    expect([weeksText([1, 9]), weeksText([4, 4])]).toEqual(['weeks 1–9', 'week 4']);
  });
});

describe('a plan until the exam', () => {
  it('counts whole weeks from the start to the exam, and offers nothing outside 4 to 52 weeks', () => {
    expect(weeksUntil(MON, '2027-02-07')).toBe(12);
    expect(weeksUntil(MON, '2027-02-08')).toBe(13);
    expect(weeksUntil(MON, '2026-12-13')).toBe(4);
    // Too soon or too far for a plan of its own: no "until the exam" choice, rather than a plan that misses it.
    expect(weeksUntil(MON, '2026-11-20')).toBeNull();
    expect(weeksUntil(MON, '2029-01-01')).toBeNull();
    expect(weeksUntil(MON, '2026-11-01')).toBeNull();
    expect(weeksUntil(MON, '')).toBeNull();
  });
});

describe('the new settings', () => {
  const raw = () => defaultCfg() as unknown as { settings: Record<string, unknown> };
  it('defaults to 26 weeks and no exam name, so existing plans are unchanged', () => {
    const c = raw();
    delete c.settings.weeks;
    delete c.settings.examName;
    const s = cleanCfg(c).settings;
    expect([s.weeks, s.examName]).toEqual([26, '']);
  });
  it('keeps the plan length between 4 and 52 whole weeks, and the exam name short', () => {
    for (const [v, want] of [
      [12, 12],
      [3, 4],
      [0, 4],
      [100, 52],
      [16.6, 17],
      ['x', 26],
      [null, 26],
    ] as const) {
      const c = raw();
      c.settings.weeks = v;
      expect(cleanCfg(c).settings.weeks, String(v)).toBe(want);
    }
    const c = raw();
    c.settings.examName = 'Practice Exam '.repeat(40);
    expect(cleanCfg(c).settings.examName.length).toBeLessThanOrEqual(60);
  });
});

describe('set-up', () => {
  it('saves the exam, its name and the plan length', () => {
    const c = buildPlan({ ...defaultAnswers(), weeks: 12, exam: '2027-02-07', examName: 'Practice Exam' });
    expect([c.settings.weeks, c.settings.exam, c.settings.examName]).toEqual([12, '2027-02-07', 'Practice Exam']);
    expect(cleanCfg(c)).toEqual(c);
  });
  it('starts with study at 5 hours a week, so switching study on gives a real plan', () => {
    expect(defaultAnswers().studyHours).toBe(5);
  });
});

describe('suggested targets', () => {
  const base = { age: 30, height: 170, weight: 70, day: 'sit' as const, sessions: 1 as const, aim: 'keep' } as const;
  it('waits until a choice is made for the formula', () => {
    expect(suggestTargets({ ...base, sex: '' })).toBeNull();
  });
  it('uses the middle of the two formulas for "Prefer not to say"', () => {
    const f = suggestTargets({ ...base, sex: 'female' }),
      m = suggestTargets({ ...base, sex: 'male' }),
      u = suggestTargets({ ...base, sex: 'unsaid' });
    if (!f || !m || !u) throw new Error('no result');
    expect(u.bmr).toBe(Math.round((f.bmr + m.bmr) / 2));
  });
});

describe('a brand-new account', () => {
  it('has no data until something is logged', () => {
    setup();
    expect(hasAnyData()).toBe(false);
    setup({ [MON]: { brisk: 20 } });
    expect(hasAnyData()).toBe(true);
    setup({}, () => {}, [{ d: MON, waist: 80, hips: null }]);
    expect(hasAnyData()).toBe(true);
    setup({ [MON]: { food: [{ n: 'Apple', kcal: 80, p: 0 }] } as Day });
    expect(hasAnyData()).toBe(true);
  });
  it('does not count a day that only holds choices, such as a skipped block', () => {
    setup({ [MON]: { skip: { x: { to: '' } } } });
    expect(hasAnyData()).toBe(false);
  });
});

describe('which weeks an exercise runs in', () => {
  it('names only the blocks a plan has, and offers block 2 only when there is one', () => {
    expect(blkChoices(shapeFor(26))).toEqual([
      { v: '', l: 'All 26 weeks', off: false },
      { v: '1,3', l: 'Blocks 1 and 3 (weeks 1–9 and 19–26)', off: false },
      { v: '2', l: 'Block 2 only (weeks 10–18)', off: false },
    ]);
    expect(blkChoices(shapeFor(8))[1]).toEqual({ v: '1,3', l: 'Block 1 (weeks 1–4)', off: false });
    expect(blkChoices(shapeFor(6))[2]).toEqual({ v: '2', l: 'Block 2 only (not in a 6-week plan)', off: true });
  });
  it("describes an exercise's blocks in the workout list", () => {
    expect(blkText([1, 3], shapeFor(26))).toBe('blocks 1 and 3');
    expect(blkText([1, 3], shapeFor(8))).toBe('block 1');
    expect(blkText([2], shapeFor(6))).toBe('block 2 (not in this plan)');
  });
});

describe('the end of a plan being set up', () => {
  it('counts from the start of the week, or from this week when no start date is given', () => {
    expect(planEndFrom('2026-11-18', 12)).toBe('2027-02-07');
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-18T12:00:00'));
    expect(planEndFrom('', 12)).toBe('2027-02-07');
    vi.useRealTimers();
  });
});
