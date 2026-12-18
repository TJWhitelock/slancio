// Ranked list 5 (17 Dec): load notes on a study plan, never blocks. Made-up plans only.
import { describe, expect, it } from 'vitest';
import { loadNotes, workAhead } from '../../src/app/lib/loadnotes.ts';
import type { StudyPlan } from '../../src/shared/model/studyplans.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import type { WorkHours } from '../../src/shared/model/work.ts';
import { MON, useDocs } from '../fixtures.ts';

const NINE = { s: '09:00', e: '17:00' };
/** No study plans and no work, then `more`. */
const base =
  (more: (c: Cfg) => void = () => {}) =>
  (c: Cfg) => {
    c.settings.studyPlans = [];
    c.settings.work = { v: 1, mode: 'same', week: [null, null, null, null, null, null, null] } as WorkHours;
    more(c);
  };
/** Work Monday to Friday, 9 to 5 (40 hours), as Your week's hours. */
const work = base((c) => {
  c.settings.work = { v: 1, mode: 'same', week: [null, NINE, NINE, NINE, NINE, NINE, null] } as WorkHours;
});
const plan = (id: string, week: number): StudyPlan => ({
  id,
  name: id,
  shade: 0,
  target: 'weekly',
  week,
  days: [0, 0, 0, 0, 0, 0, 0],
  exams: [],
});
const texts = (o: Parameters<typeof loadNotes>[0]) => loadNotes(o, MON).map((n) => `${n.k}: ${n.text}`);

describe('load notes', () => {
  it('nothing for an ordinary plan', () => {
    useDocs({}, work);
    expect(texts({ planId: null, weekMins: 5 * 60, dayMins: null })).toEqual([]);
  });
  it('the week’s work, from Your week', () => {
    useDocs({}, work);
    expect(workAhead(MON).mins).toBe(40 * 60);
    expect([...workAhead(MON).days].sort()).toEqual([1, 2, 3, 4, 5]);
  });
  it('above 16 hours a note; above 20 a warning with ways to bring it down; all plans together', () => {
    useDocs(
      {},
      base((c) => {
        c.settings.studyPlans = [plan('a', 10 * 60)];
      }),
    );
    expect(texts({ planId: null, weekMins: 7 * 60, dayMins: null })).toEqual([
      'note: 17 h of study a week, more than most part-time courses ask (about 16 h). A short push, or the plan for the long run?',
    ]);
    expect(texts({ planId: null, weekMins: 11 * 60, dayMins: null })).toEqual([
      'warn: 21 h of study a week. More weeks, fewer topics or a later sitting would bring it down.',
    ]);
    // Changing plan a itself: its old figure is left out.
    expect(texts({ planId: 'a', weekMins: 12 * 60, dayMins: null })).toEqual([]);
  });
  it('work plus study: a line at 48 hours, a firmer one at 60', () => {
    useDocs({}, work);
    expect(texts({ planId: null, weekMins: 8 * 60, dayMins: null })).toEqual(['note: With work, that’s 48 h a week.']);
    expect(texts({ planId: null, weekMins: 21 * 60, dayMins: null })).toEqual([
      'warn: 21 h of study a week. More weeks, fewer topics or a later sitting would bring it down.',
      'warn: With work, that’s 61 h a week. That’s a lot to keep up for long.',
    ]);
  });
  it('in set-up the plan is alone: no other plans, and no work yet', () => {
    useDocs({}, work);
    expect(texts({ planId: null, weekMins: 17 * 60, dayMins: null, alone: true })).toEqual([
      'note: 17 h of study a week, more than most part-time courses ask (about 16 h). A short push, or the plan for the long run?',
    ]);
  });
  it('boundaries: above 16 and 20 hours, at 48 hours; work alone never brings the note; set-up ignores work', () => {
    useDocs({}, work);
    expect(texts({ planId: null, weekMins: 16 * 60, dayMins: null, alone: true })).toEqual([]);
    expect(texts({ planId: null, weekMins: 20 * 60, dayMins: null, alone: true })[0]).toMatch(/^note: 20 h/);
    expect(texts({ planId: null, weekMins: 8 * 60 - 1, dayMins: null })).toEqual([]);
    expect(texts({ planId: null, weekMins: 0, dayMins: null })).toEqual([]);
  });
  it('a day’s study counts every daily plan that day', () => {
    useDocs(
      {},
      base((c) => {
        c.settings.work = { v: 1, mode: 'same', week: [null, NINE, NINE, NINE, NINE, NINE, null] } as WorkHours;
        c.settings.studyPlans = [{ ...plan('a', 0), target: 'daily', days: [0, 120, 0, 0, 0, 0, 0] }];
      }),
    );
    expect(texts({ planId: null, weekMins: 120, dayMins: [0, 120, 0, 0, 0, 0, 0] })).toEqual([
      'warn: Over 3 hours of study on a work day.',
    ]);
  });
  it('a day’s study: work days at 2 and 3 hours, days without work at 5 and 7', () => {
    useDocs({}, work);
    const day = (mon: number, sat: number) => [0, mon, 0, 0, 0, 0, sat];
    expect(texts({ planId: null, weekMins: 150, dayMins: day(150, 0) })).toEqual([
      'note: Over 2 hours of study on a work day.',
    ]);
    expect(texts({ planId: null, weekMins: 190, dayMins: day(190, 0) })).toEqual([
      'warn: Over 3 hours of study on a work day.',
    ]);
    expect(texts({ planId: null, weekMins: 310, dayMins: day(0, 310) })).toEqual([
      'note: Over 5 hours of study on a day without work.',
    ]);
    expect(texts({ planId: null, weekMins: 430, dayMins: day(0, 430) })).toEqual([
      'warn: Over 7 hours of study on a day without work.',
    ]);
  });
});
