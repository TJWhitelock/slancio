// Study: correcting how long a study block really took, and the study due.
import { describe, expect, it } from 'vitest';
import { _setDocsForTest, allDays, readDay } from '../../src/app/lib/docs.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { saveExtra, setStudyMinutes, tick } from '../../src/app/lib/changes/day.ts';
import { planStart, weekStats } from '../../src/app/lib/plan.ts';
import { addD, wkStart } from '../../src/shared/model/dates.ts';
import { studyDueOn } from '../../src/app/lib/dated.ts';
import { studyOn } from '../../src/app/lib/study.ts';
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
/** Extra study added to a day, as the day stores it. */
const studyExtra = (mins: number, done = false) => ({
  id: 'x1',
  label: 'Study',
  kind: 'study' as const,
  mins,
  s: '',
  e: '',
  ...(done ? { done: true } : {}),
});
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
    setup({ [MON]: { extra: [studyExtra(30)] } });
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
});

/** The study due before a day, from the plan's start, each day's share (days off take none). */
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

describe('extra study', () => {
  it('keeps a corrected time when the item is renamed', () => {
    setup({ [MON]: { extra: [studyExtra(60, true)] } });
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
