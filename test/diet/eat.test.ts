// Eat: protein through the week, today's bars, and one tip a day.
import { describe, expect, it } from 'vitest';
import { _setDocsForTest } from '../../src/app/lib/docs.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { macroRows, proteinWeek, tipOfDay, weekLine } from '../../src/app/lib/eat.ts';
import { PROTEIN_OK, weekStats } from '../../src/app/lib/plan.ts';
import { totals } from '../../src/app/lib/stats.ts';
import type { Cfg, Day } from '../../src/shared/model/types.ts';

function setup(days: Record<string, Day> = {}, tweak: (c: Cfg) => void = () => {}) {
  const c = defaultCfg();
  c.settings.start = '2026-11-02';
  c.settings.protein = 100;
  tweak(c);
  const months: Record<string, { t: number; data: Record<string, Day> }> = {};
  for (const [d, v] of Object.entries(days)) (months[`m-${d.slice(0, 7)}`] ??= { t: 1, data: {} }).data[d] = v;
  _setDocsForTest({ cfg: { t: 1, data: c }, ...months });
}
const mfp = (p: number, kcal = 1500): Day => ({ mfp: { kcal, p, c: null, f: null, fi: null } });

describe('protein this week', () => {
  it('gives each day so far, and counts days on target (90% of the target or more)', () => {
    setup({ '2026-12-07': mfp(104), '2026-12-08': mfp(85), '2026-12-09': mfp(90), '2026-12-10': mfp(46) });
    const w = proteinWeek('2026-12-10', '2026-12-10'); // Thursday
    expect(w.target).toBe(100);
    expect(w.days.map((x) => x.v)).toEqual([104, 85, 90, 46, null, null, null]);
    expect(w.days.map((x) => x.ok)).toEqual([true, false, true, false, false, false, false]);
    expect(w.days.map((x) => x.state)).toEqual(['past', 'past', 'past', 'today', 'future', 'future', 'future']);
    // Today isn't counted until it is on target, so the number never drops just because the day isn't over.
    expect(w).toMatchObject({ on: 2, of: 3 });
  });
  it('counts today once it reaches the target', () => {
    setup({ '2026-12-10': mfp(95) });
    expect(proteinWeek('2026-12-10', '2026-12-10')).toMatchObject({ on: 1, of: 1 });
  });
  it('leaves out days with nothing logged', () => {
    setup({ '2026-12-07': mfp(104), '2026-12-09': {} });
    const w = proteinWeek('2026-12-10', '2026-12-10');
    expect(w.days.slice(0, 3).map((x) => x.v)).toEqual([104, null, null]);
    expect(w).toMatchObject({ on: 1, of: 1 });
  });
  it('adds up ticked meals when there are no MyFitnessPal totals', () => {
    setup({ '2026-12-07': { meals: { breakfast: { id: 'a', n: 'Oats', kcal: 300, p: 21, done: true } } } });
    expect(proteinWeek('2026-12-07', '2026-12-07').days[0]?.v).toBe(21);
  });
});

describe("today's bars", () => {
  it('shows all five, with what is missing marked as missing', () => {
    setup({ '2026-12-10': { mfp: { kcal: 610, p: 46, c: 72, f: null, fi: 11 } } }, (c) => {
      Object.assign(c.settings, { kcal: 1500, carbs: 160, fat: 0, fibre: 30 });
    });
    expect(macroRows('2026-12-10')).toEqual([
      { k: 'p', label: 'Protein', v: 46, t: 100, unit: ' g' },
      { k: 'kcal', label: 'Calories', v: 610, t: 1500, unit: ' kcal' },
      { k: 'c', label: 'Carbs', v: 72, t: 160, unit: ' g' },
      { k: 'f', label: 'Fat', v: null, t: null, unit: ' g' },
      { k: 'fi', label: 'Fibre', v: 11, t: 30, unit: ' g' },
    ]);
  });
  it('shows nothing entered on a day with no food', () => {
    setup();
    expect(macroRows('2026-12-10').map((x) => x.v)).toEqual([null, null, null, null, null]);
  });
});

describe('one tip a day', () => {
  const tips = ['A', 'B', 'C'];
  it('gives a different tip each day, going round the list', () => {
    const week = Array.from({ length: 6 }, (_, i) => tipOfDay(`2026-12-1${i}`, tips));
    expect(new Set(week)).toEqual(new Set(tips));
    for (let i = 1; i < week.length; i++) expect(week[i]).not.toBe(week[i - 1]);
  });
  it('works for days before the counting starts too', () => {
    const back = Array.from({ length: 4 }, (_, i) => tipOfDay(`2025-12-2${i}`, tips));
    for (const t of back) expect(tips).toContain(t);
    for (let i = 1; i < back.length; i++) expect(back[i]).not.toBe(back[i - 1]);
  });
  it('has no tip when the plan has none', () => {
    expect(tipOfDay('2026-12-10', [])).toBeNull();
  });
});

describe('protein this week, more cases', () => {
  it('uses the real today, not the day picked on screen', () => {
    setup({ '2026-12-08': mfp(104), '2026-12-09': mfp(95) });
    // Today is Thursday; Monday is picked. Tuesday and Wednesday are still in the past, not "to come".
    const w = proteinWeek('2026-12-07', '2026-12-10');
    expect(w.days.map((x) => x.state)).toEqual(['past', 'past', 'past', 'today', 'future', 'future', 'future']);
    expect(w).toMatchObject({ on: 2, of: 2 });
  });
  it('shows a past week in full, with no today in it', () => {
    setup({ '2026-11-30': mfp(104), '2026-12-06': mfp(40) });
    const w = proteinWeek('2026-12-02', '2026-12-10');
    expect(w.days.every((x) => x.state === 'past')).toBe(true);
    expect(w).toMatchObject({ on: 1, of: 2 });
  });
  it('finds the right week from a Sunday', () => {
    setup();
    expect(proteinWeek('2026-12-13', '2026-12-13').days[0]?.d).toBe('2026-12-07');
  });
  it('counts a day with only calories entered as nothing logged for protein', () => {
    setup({ '2026-12-07': { mfp: { kcal: 1500, p: null, c: null, f: null, fi: null } } });
    expect(proteinWeek('2026-12-10', '2026-12-10').days[0]?.v).toBeNull();
  });
  it('lets MyFitnessPal totals replace ticked meals, and counts extra food otherwise', () => {
    setup({
      '2026-12-07': { ...mfp(90), meals: { lunch: { id: 'a', n: 'x', kcal: 1, p: 30, done: true } } },
      '2026-12-08': {
        meals: { lunch: { id: 'a', n: 'x', kcal: 1, p: 30, done: true } },
        food: [{ n: 'Shake', kcal: 1, p: 25 }],
      },
    });
    expect(
      proteinWeek('2026-12-10', '2026-12-10')
        .days.slice(0, 2)
        .map((x) => x.v),
    ).toEqual([90, 55]);
  });
  it('rounds to one decimal place', () => {
    setup({
      '2026-12-07': {
        meals: {
          lunch: { id: 'a', n: 'x', kcal: 1, p: 0.1, done: true },
          dinner: { id: 'b', n: 'y', kcal: 1, p: 0.2, done: true },
        },
      },
    });
    expect(proteinWeek('2026-12-10', '2026-12-10').days[0]?.v).toBe(0.3);
  });
  it('has nothing on target when there is no protein target', () => {
    setup({ '2026-12-07': mfp(104) }, (c) => {
      c.settings.protein = 0;
    });
    expect(proteinWeek('2026-12-10', '2026-12-10')).toMatchObject({ target: 0, on: 0, of: 0 });
  });
  it('uses the same 90% rule as the rest of the app', () => {
    expect(PROTEIN_OK).toBe(0.9);
  });
});

describe('the week line', () => {
  it('says how many days were on target, or today so far, or that nothing is logged, or that there is no target', () => {
    setup({ '2026-12-07': mfp(104), '2026-12-08': mfp(50) });
    expect(weekLine(proteinWeek('2026-12-10', '2026-12-10'))).toBe('On target 1 of 2 days');
    setup({ '2026-12-10': mfp(46) });
    expect(weekLine(proteinWeek('2026-12-10', '2026-12-10'))).toBe('46 g so far today');
    setup();
    expect(weekLine(proteinWeek('2026-12-10', '2026-12-10'))).toBe('Nothing logged yet this week');
    setup({ '2026-12-07': mfp(104) }, (c) => {
      c.settings.protein = 0;
    });
    expect(weekLine(proteinWeek('2026-12-10', '2026-12-10'))).toBe('No protein target set');
  });
});

describe("today's bars, more cases", () => {
  it('tells a missing value apart from a missing target', () => {
    setup({ '2026-12-10': { mfp: { kcal: 610, p: 46, c: null, f: 19, fi: 11 } } }, (c) => {
      Object.assign(c.settings, { kcal: 1500, carbs: 160, fat: 0, fibre: 30 });
    });
    const rows = macroRows('2026-12-10');
    expect(rows.find((r) => r.k === 'c')).toMatchObject({ v: null, t: 160 }); // not entered, target set
    expect(rows.find((r) => r.k === 'f')).toMatchObject({ v: 19, t: null }); // entered, no target
  });
  it('shows "not entered" for protein or calories left out of MyFitnessPal totals', () => {
    setup({ '2026-12-10': { mfp: { kcal: 1500, p: null, c: null, f: null, fi: null } } });
    expect(
      macroRows('2026-12-10')
        .slice(0, 2)
        .map((r) => r.v),
    ).toEqual([null, 1500]);
    setup({ '2026-12-10': { mfp: { kcal: null, p: 80, c: null, f: null, fi: null } } });
    expect(
      macroRows('2026-12-10')
        .slice(0, 2)
        .map((r) => r.v),
    ).toEqual([80, null]);
  });
});

describe('the week line for another week', () => {
  it('talks about that week, not this one', () => {
    setup();
    expect(weekLine(proteinWeek('2026-11-30', '2026-12-10'))).toBe('Nothing logged that week');
    expect(weekLine(proteinWeek('2026-12-14', '2026-12-10'))).toBe('This week hasn’t started yet');
  });
});

describe('no protein target, everywhere', () => {
  it('counts no protein days on Today or Progress when there is no target', () => {
    setup({ '2026-12-07': mfp(104) }, (c) => {
      c.settings.protein = 0;
    });
    expect(weekStats('2026-12-10').prot).toBe(0);
    expect(totals('2026-12-07', '2026-12-10').proteinDays).toBe(0);
  });
});
