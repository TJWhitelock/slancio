// Phase L5 review r2 (L5-logic-r2.md): renames show the current name on every day, compacted or not; the exam sheet's
// name is the first plan's; the timer's own block keeps an earlier tick; the same time logged twice on a ticked block
// counts once; the Study minimum with no plans says so. Made-up data only ("Practice Exam", "Part A", "Spanish").
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { setStudyMinutes, startRun, stopRun, tick, tickExtra } from '../../src/app/lib/changes/day.ts';
import * as PC from '../../src/app/lib/changes/plan.ts';
import * as S from '../../src/app/lib/changes/study.ts';
import { examTitleOn, isFrozen, ledgerJudge } from '../../src/app/lib/dated.ts';
import { allDocs, cfg, readDay } from '../../src/app/lib/docs.ts';
import { cleanHistory, compactHistory, type DatedCfg } from '../../src/app/lib/history.ts';
import { studyOn } from '../../src/app/lib/study.ts';
import * as P from '../../src/app/lib/studyplans.ts';
import { examLine } from '../../src/app/lib/today.ts';
import * as U from '../../src/app/lib/ui.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { FIRST_PLAN_ID, type StudyPlan } from '../../src/shared/model/studyplans.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { cleanCfg, cleanDay } from '../../src/shared/model/validate.ts';
import { MON, useDocs as setDocs } from '../fixtures.ts';

const D = (n: number): string => addD(MON, n);
const at = (d: string, hm: string): number => new Date(`${d}T${hm}:00`).getTime();
const setNow = (d: string, hm = '12:00'): void => {
  vi.setSystemTime(new Date(`${d}T${hm}:00`));
};
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  setNow(MON);
});
afterEach(() => {
  vi.useRealTimers();
});
const plan = (o: Partial<StudyPlan> & { id: string; name: string }): StudyPlan => ({
  shade: 0,
  target: 'weekly',
  week: 0,
  days: [0, 0, 0, 0, 0, 0, 0],
  exams: [],
  ...o,
});
const DAYS = Array.from({ length: 20 }, (_, i) => D(i));
/** The exam's name on each day's exam line ("Your exam" for none). */
const names = (): string[] => DAYS.map((d) => (examLine(d) ?? '').replace(/ (in|is) .*$/, ''));

describe('#1 renames show the current name on every day gone by, compacted or not', () => {
  it('an unnamed exam, the plans stored, then the first plan renamed: every day reads the new name', () => {
    setDocs({}, (c) => {
      c.settings.exam = D(40);
    });
    expect(new Set(names())).toEqual(new Set(['Your exam']));
    setNow(D(2));
    expect(S.savePlans(P.studyPlans(), D(2)).ok).toBe(true);
    setNow(D(10));
    expect(S.editPlan(FIRST_PLAN_ID, { name: 'Practice Exam' }, D(10)).ok).toBe(true);
    expect(new Set(names())).toEqual(new Set(['Practice Exam']));
    // Compacted: the frozen days follow renames too.
    allDocs().cfg = { t: 2, data: compactHistory(cfg(), ledgerJudge(D(30)), { from: MON, today: D(30), target: 0 }) };
    expect(isFrozen(D(3))).toBe(true);
    expect(new Set(names())).toEqual(new Set(['Practice Exam']));
    setNow(D(30));
    expect(S.editPlan(FIRST_PLAN_ID, { name: 'Bar course' }, D(30)).ok).toBe(true);
    expect(new Set(names())).toEqual(new Set(['Bar course']));
    // Saved and loaded: the same.
    const saved = JSON.parse(JSON.stringify(cfg())) as DatedCfg;
    allDocs().cfg = { t: 3, data: { ...cleanCfg(saved), history: cleanHistory(saved.history) } as Cfg };
    expect(new Set(names())).toEqual(new Set(['Bar course']));
    // Back to unnamed: "Your exam" again everywhere.
    expect(S.editPlan(FIRST_PLAN_ID, { name: 'Study' }, D(30)).ok).toBe(true);
    PC.saveExam('', D(40));
    expect(new Set(names())).toEqual(new Set(['Your exam']));
  });

  it('an exam renamed, and a plan renamed, show the new names on days before', () => {
    setDocs();
    const on = (n: number): string => {
      setNow(D(n));
      return D(n);
    };
    S.savePlans(
      [plan({ id: 'sp', name: 'Spanish', week: 60, exams: [{ id: 'x', name: 'Part A', date: D(40) }] })],
      on(1),
    );
    expect(examTitleOn(D(5))).toBe('Part A');
    S.saveExam('sp', 'Oral', D(40), 'x', on(10));
    expect(new Set(DAYS.slice(1).map(examTitleOn))).toEqual(new Set(['Oral']));
    S.saveExam('sp', '', D(40), 'x', on(11));
    S.editPlan('sp', { name: 'Spanish B1' }, on(12));
    expect(new Set(DAYS.slice(1).map(examTitleOn))).toEqual(new Set(['Spanish B1']));
    // A plan removed since: its days keep the names they had then (they can no longer be looked up).
    S.addPlan({ name: 'Other', target: 'weekly', week: 30 }, on(13));
    S.removePlan('sp', D(13));
    expect(examTitleOn(D(5))).toBe('Part A');
    expect(examTitleOn(D(12))).toBe('Spanish B1');
  });
});

describe('#1 the ledger keeps which exam a frozen day had, checked on load', () => {
  it('keeps ids and names, drops junk', () => {
    const ok = { from: MON, until: D(14), days: {}, targets: {}, weeks: {} };
    const clean = (examRefs: unknown) =>
      (cleanHistory({ v: 1, changes: [], ledger: { ...ok, examRefs } }) as { ledger?: { examRefs?: unknown } })?.ledger
        ?.examRefs;
    expect(
      clean({
        [MON]: ['p1', 'e1', '', 'Study'],
        [D(1)]: ['', '', '', ''],
        [D(2)]: ['sp', 'x', 'Part A', `Spanish${'s'.repeat(80)}`],
        [D(3)]: ['bad id', 'x', '', ''],
        [D(4)]: ['p1', 'e1', ''],
        [D(5)]: ['p1', 'e1', 1, ''],
        [D(30)]: ['p1', 'e1', '', ''],
      }),
    ).toEqual({
      [MON]: ['p1', 'e1', '', 'Study'],
      [D(1)]: ['', '', '', ''],
      [D(2)]: ['sp', 'x', 'Part A', `Spanish${'s'.repeat(53)}`],
    });
    expect(clean([['p1', 'e1', '', '']])).toBeUndefined();
  });
});

describe('#3 the exam sheet’s name is the first plan’s', () => {
  it('renames the first plan, never the plan whose exam is next', () => {
    setDocs({}, (c) => {
      c.settings.examName = 'Practice Exam';
    });
    S.savePlans(
      [
        plan({ id: FIRST_PLAN_ID, name: 'Practice Exam', week: 300, exams: [{ id: 'a', name: '', date: D(50) }] }),
        plan({ id: 'sp', name: 'Spanish', week: 60, exams: [{ id: 'x', name: '', date: D(20) }] }),
      ],
      MON,
    );
    PC.saveExam('Bar finals', D(21));
    expect(P.studyPlans().map((p) => p.name)).toEqual(['Bar finals', 'Spanish']);
    expect(cfg().settings.examName).toBe('Bar finals');
    // The date still goes to the exam the sheet shows (the next one).
    expect(P.studyPlans()[1]?.exams[0]?.date).toBe(D(21));
  });
});

describe('nits', () => {
  const block = (c: Cfg): void => {
    c.schedule[1] = [{ id: 's', s: '18:00', e: '21:00', label: 'Study', kind: 'study' }];
  };
  it('#4 the timer started on a block already ticked adds to it, never replaces it', () => {
    setDocs({}, block);
    tick(MON, 's');
    setStudyMinutes(MON, 's', 90);
    startRun(MON, at(MON, '19:00'), 's');
    expect(readDay(MON).run?.had).toBe(1);
    stopRun(MON, at(MON, '19:20'));
    expect(studyOn(MON)).toBe(110);
    // Ticked by hand while it ran (not before): the timer's time in place of the tick, as before.
    setDocs({}, block);
    startRun(MON, at(MON, '19:00'), 's');
    expect(readDay(MON).run?.had).toBeUndefined();
    tick(MON, 's');
    stopRun(MON, at(MON, '19:20'));
    expect(studyOn(MON)).toBe(20);
  });
  it('#4 the same for study added to the day: done before the timer started, it is added to', () => {
    const x = { id: 'x', label: 'Spanish', kind: 'study' as const, mins: 30, s: '07:00', e: '07:30' };
    setDocs({ [MON]: { extra: [{ ...x, done: true }] } });
    startRun(MON, at(MON, '07:30'), 'x');
    stopRun(MON, at(MON, '07:50'));
    expect(readDay(MON).extra?.[0]).toMatchObject({ mins: 50, s: '07:00', e: '07:50', done: true });
    // Marked done while it ran: the timer's time in its place.
    setDocs({ [MON]: { extra: [x] } });
    startRun(MON, at(MON, '07:30'), 'x');
    tickExtra(MON, 'x');
    stopRun(MON, at(MON, '07:50'));
    expect(readDay(MON).extra?.[0]).toMatchObject({ mins: 20, s: '07:30', e: '07:50', done: true });
  });
  it('#4 the flag is stored as 1 only', () => {
    expect(cleanDay({ run: { at: at(MON, '18:00'), had: 1 } }).run).toEqual({ at: at(MON, '18:00'), had: 1 });
    expect(cleanDay({ run: { at: at(MON, '18:00'), had: true } }).run).toEqual({ at: at(MON, '18:00') });
  });
  it('#5 the same time logged twice on a ticked block counts once', () => {
    setDocs({}, block);
    setNow(MON, '23:00');
    tick(MON, 's');
    S.logStudy(MON, 60, '18:00');
    S.logStudy(MON, 60, '18:00');
    expect(studyOn(MON)).toBe(180);
    setDocs({}, block);
    tick(MON, 's');
    setStudyMinutes(MON, 's', 90);
    S.logStudy(MON, 60, '19:00');
    expect(studyOn(MON)).toBe(150);
  });
  it('#6 the Study minimum with no plans says there are none', () => {
    setDocs();
    S.savePlans([], MON);
    U.setUi({ date: MON });
    A.setNumSetting('studyMin', '3');
    expect(U.toastMsg).toBe('No study plans yet: add one in Study');
    expect(cfg().settings.studyPlans).toEqual([]);
  });
});
