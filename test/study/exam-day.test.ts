// Ranked list 2 (17 Dec): nothing is proposed on an exam day. A study block planned for the plan whose exam it is stays
// off that day (Today, Study and the timer), uncounted; one already ticked stays. On any date (final walk N2: the
// date gate is gone, beta). Made-up plans only.
import { describe, expect, it } from 'vitest';
import { blocksFor, dayCounts, studyPlanned } from '../../src/app/lib/dated.ts';
import { examStillOn, examsToday, nextStudyFor, quietUntil, studyItems } from '../../src/app/lib/studyview.ts';
import { addD, dow } from '../../src/shared/model/dates.ts';
import type { StudyPlan } from '../../src/shared/model/studyplans.ts';
import type { Cfg, Day } from '../../src/shared/model/types.ts';
import { useDocs } from '../fixtures.ts';

/** A day the rule once started on (17 Dec), and an exam a week after it. */
const EXAM_DAY_FROM = '2026-12-18',
  EXAM = addD(EXAM_DAY_FROM, 7);
const plan = (id: string, name: string, dates: string[]): StudyPlan => ({
  id,
  name,
  shade: 0,
  target: 'weekly',
  week: 300,
  days: [0, 0, 0, 0, 0, 0, 0],
  exams: dates.map((date, i) => ({ id: `${id}e${i}`, name: '', date })),
});
/** Two study blocks every day: one for Maths (the first plan, by default) and one for Law. */
function useExamPlan(exams: { maths: string[]; law?: string[] }, days: Record<string, Day> = {}): void {
  useDocs(days, (c: Cfg) => {
    c.settings.start = addD(EXAM_DAY_FROM, -28);
    c.settings.studyPlans = [plan('m', 'Maths', exams.maths), plan('l', 'Law', exams.law ?? [])];
    for (let w = 0; w < 7; w++)
      c.schedule[w] = [
        { id: `sm${w}`, s: '19:00', e: '20:00', label: 'Study', kind: 'study' },
        { id: `sl${w}`, s: '20:00', e: '21:00', label: 'Study', kind: 'study', p: 'l' },
      ];
  });
}
const studyIds = (d: string): string[] =>
  blocksFor(d)
    .base.filter((b) => b.kind === 'study')
    .map((b) => b.id);

describe('an exam day', () => {
  it('leaves the plan’s own study blocks off the day, and keeps the other plan’s', () => {
    useExamPlan({ maths: [EXAM] });
    const w = dow(EXAM);
    expect(studyIds(EXAM)).toEqual([`sl${w}`]);
    expect(studyIds(addD(EXAM, -1))).toEqual([`sm${dow(addD(EXAM, -1))}`, `sl${dow(addD(EXAM, -1))}`]);
    expect(studyPlanned(EXAM)).toBe(60);
    expect(studyItems(EXAM).map((x) => x.label)).toEqual(['Law']);
  });
  it('leaves them uncounted, so the day isn’t judged by them', () => {
    useExamPlan({ maths: [EXAM], law: [EXAM] });
    expect(studyIds(EXAM)).toEqual([]);
    const before = dayCounts(addD(EXAM, -7)).sched.total;
    expect(dayCounts(EXAM).sched.total).toBe(before - 2);
  });
  it('offers the timer nothing for that plan', () => {
    useExamPlan({ maths: [EXAM], law: [EXAM] });
    expect(nextStudyFor(EXAM, '')).toBeNull();
  });
  it('keeps a block already ticked that day, as it was done', () => {
    const w = dow(EXAM);
    useExamPlan({ maths: [EXAM] }, { [EXAM]: { t: { [`sm${w}`]: { k: 'study', m: 30 } } } as Day });
    expect(studyIds(EXAM)).toContain(`sm${w}`);
  });
  it('an exam on any date, one in November 2026 too, leaves its study off that day (final walk N2)', () => {
    const early = '2026-11-20';
    useExamPlan({ maths: [early] });
    expect(studyIds(early)).toHaveLength(1);
    expect(examsToday(early).map((x) => x.label)).toEqual(['Maths']);
    useExamPlan({ maths: [EXAM_DAY_FROM] });
    expect(studyIds(EXAM_DAY_FROM)).toHaveLength(1);
  });
  it('a plan from before study plans (one exam in the settings) works the same way', () => {
    useDocs({}, (c: Cfg) => {
      c.settings.start = addD(EXAM_DAY_FROM, -28);
      c.settings.exam = EXAM;
      c.settings.studyMin = 5;
      delete c.settings.studyPlans;
      for (let w = 0; w < 7; w++)
        c.schedule[w] = [{ id: `s${w}`, s: '19:00', e: '20:00', label: 'Study', kind: 'study' }];
    });
    expect(studyIds(EXAM)).toEqual([]);
    // Its quiet days after (ranked list 11), then back.
    expect(studyIds(addD(EXAM, 3))).toEqual([]);
    expect(studyIds(addD(EXAM, 4))).toHaveLength(1);
  });
  it('study added to the day by hand (or moved there) still shows', () => {
    useExamPlan(
      { maths: [EXAM], law: [EXAM] },
      {
        [EXAM]: { extra: [{ id: 'x1', s: '10:00', e: '11:00', label: 'Study', kind: 'study', done: false }] } as Day,
      },
    );
    expect(studyIds(EXAM)).toEqual([]);
    expect(studyItems(EXAM).map((x) => x.id)).toEqual(['x1']);
  });
  it('names the exams of the day for Study, and none on other days', () => {
    useExamPlan({ maths: [EXAM], law: [addD(EXAM, 1)] });
    expect(examsToday(EXAM).map((x) => x.label)).toEqual(['Maths']);
    expect(examsToday(addD(EXAM, -1))).toEqual([]);
  });
});

describe('the quiet days after an exam (ranked list 11, 17 Dec)', () => {
  it('leave the plan’s study off for 3 days after, then it’s back; Study says until when', () => {
    useExamPlan({ maths: [EXAM] });
    for (let i = 1; i <= 3; i++) expect(studyIds(addD(EXAM, i)), `${i}`).toHaveLength(1);
    expect(studyIds(addD(EXAM, 4))).toHaveLength(2);
    expect(examsToday(addD(EXAM, 2))).toEqual([{ id: 'm:me0', label: 'Maths', after: 2, stops: false }]);
    expect(examsToday(addD(EXAM, 4))).toEqual([]);
  });
});

describe('two exams (review)', () => {
  it('"until" names the day the most recent one finishes its quiet days', () => {
    useExamPlan({ maths: [addD(EXAM, -2)], law: [addD(EXAM, -1)] });
    const ex = examsToday(EXAM);
    expect(ex.map((e) => e.after).sort()).toEqual([1, 2]);
    // Law, sat yesterday, is quiet until 3 days from now.
    expect(quietUntil(EXAM, ex)).toBe(addD(EXAM, 3));
  });
  it('the study card waits while any exam is ahead or in its quiet days', () => {
    useExamPlan({ maths: [EXAM], law: [addD(EXAM, 10)] });
    expect(examStillOn(addD(EXAM, 5))).toBe(true);
    useExamPlan({ maths: [EXAM] });
    expect(examStillOn(addD(EXAM, 3))).toBe(true);
    expect(examStillOn(addD(EXAM, 4))).toBe(false);
  });
});
