// Study: correcting how long a study block really took, adding study to any day, and the week and month targets.
import { describe, expect, it } from 'vitest';
import { _setDocsForTest, allDays, readDay } from '../../src/app/lib/docs.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { addStudy, saveExtra, setStudyMinutes, tick } from '../../src/app/lib/changes/day.ts';
import { planStart, weekStats } from '../../src/app/lib/plan.ts';
import { addD, wkStart } from '../../src/shared/model/dates.ts';
import { studyDueOn } from '../../src/app/lib/dated.ts';
import { monthStudy, studyOn } from '../../src/app/lib/study.ts';
import type { Cfg, Day } from '../../src/shared/model/types.ts';

function setup(days: Record<string, Day> = {}, tweak: (c: Cfg) => void = () => {}) {
  const c = defaultCfg();
  c.settings.start = '2026-11-02';
  c.settings.studyMin = 7; // 7 hours a week: one hour a day, which keeps the sums easy to check
  tweak(c);
  const months: Record<string, { t: number; data: Record<string, Day> }> = {};
  for (const [d, v] of Object.entries(days)) (months[`m-${d.slice(0, 7)}`] ??= { t: 1, data: {} }).data[d] = v;
  _setDocsForTest({ cfg: { t: 1, data: c }, ...months });
}
const MON = '2026-12-07'; // has a study block in the starter plan
const studyId = (c: Cfg) => (c.schedule[1] ?? []).find((b) => b.kind === 'study')?.id ?? '';

describe('correcting how long you studied', () => {
  it('changes the minutes on a ticked study block', () => {
    setup();
    const id = studyId(defaultCfg());
    tick(MON, id);
    expect(readDay(MON).t?.[id]?.m).toBe(60);
    expect(setStudyMinutes(MON, id, 45)).toBe(true);
    expect(readDay(MON).t?.[id]?.m).toBe(45);
  });
  it('changes the minutes on extra study added to the day', () => {
    setup();
    addStudy(MON, 30);
    const x = readDay(MON).extra?.[0];
    expect(setStudyMinutes(MON, x?.id ?? '', 50)).toBe(true);
    expect(readDay(MON).extra?.[0]?.mins).toBe(50);
  });
  it('refuses nonsense: nothing ticked, not study, zero, negative, over a day, or not a number', () => {
    setup();
    const c = defaultCfg(),
      id = studyId(c),
      other = (c.schedule[1] ?? []).find((b) => b.kind === 'routine')?.id ?? '';
    expect(setStudyMinutes(MON, id, 45)).toBe(false); // not ticked yet
    tick(MON, id);
    tick(MON, other);
    expect(setStudyMinutes(MON, other, 45)).toBe(false);
    for (const m of [0, -15, 1441, Number.NaN, Number.POSITIVE_INFINITY])
      expect(setStudyMinutes(MON, id, m)).toBe(false);
    expect(readDay(MON).t?.[id]?.m).toBe(60);
  });
  it('adds study of any length to any day, and rounds to whole minutes', () => {
    setup();
    addStudy('2026-11-20', 75.4);
    expect(readDay('2026-11-20').extra?.[0]).toMatchObject({ kind: 'study', mins: 75 });
  });
});

describe('the month target', () => {
  // The starter plan studies an hour on weekdays (5 h planned a week); with a 7 h target each weekday is due 7/5 of its
  // hour, 84 minutes, and weekends nothing.
  const SHARE = 84;
  it('shares the weekly target over the days the plan has study, less days off and days before the plan', () => {
    setup({ '2026-12-24': { off: 'Holiday' }, '2026-12-25': { off: 'Holiday' } });
    // December 2026 has 23 weekdays; 2 are days off.
    expect(monthStudy('2026-12-10')).toMatchObject({ target: 21 * SHARE });
    setup({}, (c) => {
      c.settings.start = '2026-12-16';
    });
    expect(monthStudy('2026-12-20')).toMatchObject({ target: 12 * SHARE }); // the weekdays from 16 to 31 December
  });
  it('spreads the target over every day when the plan has no study blocks', () => {
    setup({}, (c) => {
      for (const k of [0, 1, 2, 3, 4, 5, 6]) c.schedule[k] = (c.schedule[k] ?? []).filter((b) => b.kind !== 'study');
    });
    expect(monthStudy('2026-12-10')).toMatchObject({ target: 31 * 60 });
  });
  it('adds up ticked blocks and done extras in the month, and nothing outside it', () => {
    const id = studyId(defaultCfg());
    setup({
      '2026-11-30': { t: { [id]: { m: 60, k: 'study', l: 'Study' } } },
      '2026-12-07': { t: { [id]: { m: 45, k: 'study', l: 'Study' } } },
      '2026-12-08': {
        extra: [
          { id: 'a', label: 'Extra study', kind: 'study', mins: 30, s: '', e: '', done: true },
          { id: 'b', label: 'Extra study', kind: 'study', mins: 90, s: '', e: '' },
        ],
      },
    });
    expect(monthStudy('2026-12-10').done).toBe(75);
  });
  it('has no target when there is no study target', () => {
    setup({}, (c) => {
      c.settings.studyMin = 0;
    });
    expect(monthStudy('2026-12-10')).toMatchObject({ target: 0 });
  });
  it('no longer works out how far behind you are: Study never says "behind" (G review r1b #5)', () => {
    setup();
    expect(monthStudy('2026-12-10')).not.toHaveProperty('behind');
  });
});

/** The study due before a day, from the plan's start, each day's share as monthStudy counts it (days off take none). */
function dueBefore(d: string): number {
  let due = 0;
  for (let x = planStart(); x < d; x = addD(x, 1)) if (!readDay(x).off) due += studyDueOn(x);
  return Math.round(due);
}
/** What is due before a day less what is done up to it. */
function late(d: string): number {
  let done = 0;
  for (let x = planStart(); x <= d; x = addD(x, 1)) done += studyOn(x);
  return dueBefore(d) - done;
}
// What is due before a day is fair: following the plan exactly, it never exceeds what is done.
describe('study due, fairly', () => {
  const ids = (c: Cfg, w: number) => (c.schedule[w] ?? []).find((b) => b.kind === 'study')?.id ?? '';
  it('is not behind when following the starter plan exactly (5 h a week, study on weekdays)', () => {
    const c = defaultCfg();
    const days: Record<string, Day> = {};
    // The plan counts from its first Monday, 30 November.
    for (const [d, w] of [
      ['2026-11-30', 1],
      ['2026-12-01', 2],
      ['2026-12-02', 3],
      ['2026-12-03', 4],
      ['2026-12-04', 5],
    ] as const)
      days[d] = { t: { [ids(c, w)]: { m: 60, k: 'study', l: 'Study' } } };
    setup(days, (x) => {
      x.settings.studyMin = 5;
      x.settings.start = '2026-12-01';
    });
    expect(late('2026-12-06')).toBeLessThanOrEqual(0); // Sunday
    expect(late('2026-12-07')).toBeLessThanOrEqual(0); // Monday morning, before today's block
  });
  it('is never behind when following the plan exactly, in months starting on any weekday', () => {
    const c = defaultCfg();
    // Months starting on each day of the week (Aug 2026 Sat, Oct 2026 Thu, Jan 2027 Fri, Feb 2027 Mon, Mar 2027 Mon,
    // Apr 2027 Thu, Jun 2027 Tue, Sep 2027 Wed, Aug 2027 Sun).
    for (const month of ['2026-08', '2026-10', '2027-01', '2027-02', '2027-04', '2027-06', '2027-08', '2027-09']) {
      const days: Record<string, Day> = {};
      // From the plan's first day: the Monday of the week the month starts in.
      let d = wkStart(`${month}-01`);
      const behind: string[] = [];
      while (d.slice(0, 7) <= month) {
        // Each morning, before that day's block, everything planned so far is done.
        setup(days, (x) => {
          x.settings.start = `${month}-01`;
          x.settings.studyMin = 5;
        });
        if (late(d) > 0) behind.push(d);
        const id = ids(c, new Date(`${d}T12:00:00`).getDay());
        if (id) days[d] = { t: { [id]: { m: 60, k: 'study', l: 'Study' } } };
        d = addD(d, 1);
      }
      expect(behind, month).toEqual([]);
    }
  }, 30_000); // About 9 months of mornings, each judged from the plan's start: slow with every worker busy.
  it('is less for days off', () => {
    setup();
    const plain = dueBefore('2026-12-10');
    setup({ '2026-12-02': { off: 'Holiday' }, '2026-12-03': { off: 'Sick day' } });
    expect(dueBefore('2026-12-10')).toBe(plain - 2 * 84); // 2 and 3 December are weekdays
  });
  it('finds the end of short months', () => {
    setup({}, (c) => {
      c.settings.start = '2026-01-01';
    });
    expect(monthStudy('2027-02-10')).toMatchObject({ from: '2027-02-01', to: '2027-02-28', target: 20 * 84 });
    expect(monthStudy('2028-02-10')).toMatchObject({ to: '2028-02-29' });
  });
  it('counts study the same way as the week totals', () => {
    const id = studyId(defaultCfg());
    setup({
      '2026-12-07': {
        t: { [id]: { m: 45, k: 'study', l: 'Study' } },
        extra: [{ id: 'a', label: 'Extra study', kind: 'study', mins: 30, s: '', e: '', done: true }],
      },
    });
    expect(studyOn('2026-12-07')).toBe(weekStats('2026-12-10').study);
  });
});

describe('logging past study', () => {
  it('counts study logged for a past day straight away, and plans study for a later day without counting it', () => {
    setup();
    addStudy('2026-11-20', 45, true);
    expect(readDay('2026-11-20').extra?.[0]).toMatchObject({ mins: 45, done: true });
    expect(studyOn('2026-11-20')).toBe(45);
    addStudy('2026-11-21', 45);
    expect(readDay('2026-11-21').extra?.[0]?.done).toBeFalsy();
  });
  it('keeps a corrected time when the item is renamed', () => {
    setup();
    addStudy(MON, 60, true);
    const x = readDay(MON).extra?.[0];
    saveExtra(MON, x?.id ?? '', { label: 'Exam paper', s: '19:00', e: '20:00' });
    setStudyMinutes(MON, x?.id ?? '', 45);
    saveExtra(MON, x?.id ?? '', { label: 'Exam paper, part 2', s: '19:00', e: '20:00' }); // times unchanged
    expect(readDay(MON).extra?.[0]).toMatchObject({ label: 'Exam paper, part 2', mins: 45 });
    saveExtra(MON, x?.id ?? '', { label: 'Exam paper, part 2', s: '19:00', e: '21:00' }); // new times: new length
    expect(readDay(MON).extra?.[0]?.mins).toBe(120);
  });
  it('leaves no empty day behind when it refuses a change', () => {
    setup();
    setStudyMinutes('2026-03-03', 'nope', 30);
    expect(allDays()).not.toContain('2026-03-03');
  });
});
