// Phase L5 review r1 (L5-logic-r1.md): names never change by storing the plans, readers follow the plans as days pass,
// the old rows edit the plans, compaction keeps every exam a week needs, logged time always adds, setup files never
// add to targets, and the nits. Made-up data only ("Practice Exam", "Part A", "Spanish").
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { setStudyMinutes, startRun, stopRun, tick } from '../../src/app/lib/changes/day.ts';
import { restoreFrom, profileText } from '../../src/app/lib/changes/files.ts';
import { followExam, migrateGoals, setStudyExam } from '../../src/app/lib/changes/goals.ts';
import * as PC from '../../src/app/lib/changes/plan.ts';
import * as S from '../../src/app/lib/changes/study.ts';
import { goals } from '../../src/app/lib/coaching.ts';
import { examDatesOn, ledgerJudge } from '../../src/app/lib/dated.ts';
import { allDocs, cfg, readDay } from '../../src/app/lib/docs.ts';
import { compactHistory, withHistory } from '../../src/app/lib/history.ts';
import { buildIcs } from '../../src/app/lib/ics.ts';
import { shelf } from '../../src/app/lib/logbook.ts';
import { appSource } from '../../src/app/lib/logsource.ts';
import { taperWeek } from '../../src/app/lib/plan.ts';
import { banked, studyOn } from '../../src/app/lib/study.ts';
import { placeSession } from '../../src/app/lib/studylog.ts';
import * as P from '../../src/app/lib/studyplans.ts';
import { examCountdown, examLine } from '../../src/app/lib/today.ts';
import * as U from '../../src/app/lib/ui.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import {
  examTitle,
  FIRST_PLAN_ID,
  keepExams,
  legacyPlan,
  type StudyPlan,
  studyPlansOf,
  withStudyPlans,
} from '../../src/shared/model/studyplans.ts';
import type { Cfg, Day } from '../../src/shared/model/types.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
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
/** Stores the plans as they are today (the first change through the plans API). */
const storeAsTheyAre = (t: string): void => {
  expect(S.savePlans(P.studyPlans(), t).ok).toBe(true);
  expect(cfg().settings.studyPlans).toBeDefined();
};

describe('#1 storing the plans never renames an exam', () => {
  it('an unnamed exam stays "Your exam" on every day, in the countdown, the Logbook and the calendar', () => {
    for (const name of ['', 'Practice Exam', ' Study ', 'Study']) {
      setDocs({ [MON]: { t: { s: { m: 30, k: 'study', l: 'Study' } } } }, (c) => {
        c.settings.exam = D(20);
        c.settings.examName = name;
      });
      setNow(D(3));
      const days = [MON, D(1), D(2), D(3)],
        was = {
          lines: days.map(examLine),
          countdown: examCountdown(),
          shelf: JSON.stringify(shelf(appSource(D(3)))),
          ics: buildIcs(cfg(), MON, D(40), new Date(`${MON}T12:00:00Z`)).replace(/DTSTAMP:\S+/g, ''),
        };
      expect(was.lines[3]).toMatch(name.trim() ? new RegExp(`^${name.trim()} in`) : /^Your exam in/);
      storeAsTheyAre(D(3));
      expect(cfg().settings.examName).toBe(name);
      expect(days.map(examLine)).toEqual(was.lines);
      expect(examCountdown()).toEqual(was.countdown);
      expect(JSON.stringify(shelf(appSource(D(3))))).toBe(was.shelf);
      const ics = buildIcs(cfg(), MON, D(40), new Date(`${MON}T12:00:00Z`)).replace(/DTSTAMP:\S+/g, '');
      expect(ics).toBe(was.ics);
      expect(ics).toContain(name.trim() ? `SUMMARY:Exam · ${name.trim()}` : 'SUMMARY:Exam\r\n');
    }
  });

  it('renaming the first plan renames the exam; other plans never rename it', () => {
    const p1 = legacyPlan({ studyMin: 5, exam: D(20), examName: '' });
    expect(examTitle(p1, p1.exams[0] as never, '')).toBe('');
    expect(examTitle({ ...p1, name: 'Practice Exam' }, p1.exams[0] as never, '')).toBe('Practice Exam');
    setDocs({}, (c) => {
      c.settings.exam = D(20);
    });
    storeAsTheyAre(MON);
    expect(S.addPlan({ name: 'Spanish', target: 'daily', days: 20 }, MON).ok).toBe(true);
    expect(cfg().settings.examName).toBe('');
    expect(S.editPlan(FIRST_PLAN_ID, { name: 'Practice Exam' }, MON).ok).toBe(true);
    expect(cfg().settings.examName).toBe('Practice Exam');
    expect(examLine(MON)).toMatch(/^Practice Exam in/);
  });
});

describe('#2 the exam readers follow the plans as days pass', () => {
  function twoExams(): void {
    setDocs({}, (c) => {
      c.settings.examName = 'Practice Exam';
    });
    expect(
      S.savePlans(
        [
          plan({
            id: FIRST_PLAN_ID,
            name: 'Practice Exam',
            week: 300,
            exams: [{ id: 'a', name: 'Part A', date: D(10) }],
          }),
          plan({ id: 'sp', name: 'Spanish', week: 60, exams: [{ id: 'x', name: '', date: D(30) }] }),
        ],
        MON,
      ).ok,
    ).toBe(true);
  }
  it('after Part A, the countdown, the exam line, banked study and the Logbook move on to the next exam', () => {
    twoExams();
    expect(examLine(D(5))).toMatch(/^Part A in five days/);
    setNow(D(12));
    // The old field still says Part A (nothing has been saved since): the readers don't use it.
    expect(cfg().settings.exam).toBe(D(10));
    expect(examCountdown()).toEqual({ days: 18, name: 'Spanish', date: D(30) });
    expect(examLine(D(12))).toMatch(/^Spanish in 18 days/);
    expect(banked(D(12)).to).toBe(D(30));
    expect(shelf(appSource(D(12)))?.exam).toMatchObject({ name: 'Spanish', date: D(30), daysLeft: 18 });
  });
  it('the study goal follows the next exam', () => {
    twoExams();
    setNow(D(12));
    // Goals stored (a plan from before Phase K moves over once).
    migrateGoals(D(12));
    followExam(D(12));
    expect(goals(D(12)).study).toMatchObject({ kind: 'dated', end: D(30) });
  });
});

describe('#3 the old rows edit the plans once they are stored', () => {
  function stored(): void {
    setDocs({}, (c) => {
      c.settings.exam = D(20);
      c.settings.examName = 'Practice Exam';
    });
    storeAsTheyAre(MON);
  }
  it('the exam sheet, the exam date and name, and Goals’ "until your exam" move the plan’s exam', () => {
    stored();
    PC.saveExam('Practice Exam', D(25));
    expect(P.studyPlans()[0]?.exams.map((e) => e.date)).toEqual([D(25)]);
    expect(cfg().settings.exam).toBe(D(25));
    PC.setDateSetting('exam', D(26));
    expect(P.studyPlans()[0]?.exams.map((e) => e.date)).toEqual([D(26)]);
    PC.setTextSetting('examName', 'Final course');
    expect(P.studyPlans()[0]?.name).toBe('Final course');
    expect(cfg().settings.examName).toBe('Final course');
    migrateGoals(MON);
    expect(setStudyExam(D(30), MON).ok).toBe(true);
    expect(P.studyPlans()[0]?.exams.map((e) => e.date)).toEqual([D(30)]);
    // A later change to the plans keeps all of it: nothing was split from them.
    expect(S.addPlan({ name: 'Spanish', target: 'weekly', week: 60 }, MON).ok).toBe(true);
    expect(P.studyPlans()[0]).toMatchObject({ name: 'Final course', exams: [{ date: D(30) }] });
    expect(cfg().settings).toMatchObject({ exam: D(30), examName: 'Final course' });
    // Cleared: the exam goes, and the first plan back to unnamed ("Your exam").
    PC.saveExam('', '');
    expect(P.studyPlans()[0]?.exams).toEqual([]);
    expect(cfg().settings).toMatchObject({ exam: '', examName: '' });
  });
  it('the study minimum sets the only plan’s weekly target, and is refused with several plans', () => {
    stored();
    expect(PC.setNumSetting('studyMin', '7')).toBe(true);
    expect(P.studyPlans()[0]).toMatchObject({ target: 'weekly', week: 420 });
    expect(cfg().settings.studyMin).toBe(7);
    expect(S.addPlan({ name: 'Spanish', target: 'weekly', week: 60 }, MON).ok).toBe(true);
    const was = JSON.stringify(cfg().settings);
    U.setUi({ date: MON });
    A.setNumSetting('studyMin', '3');
    expect(JSON.stringify(cfg().settings)).toBe(was);
    expect(U.toastMsg).toMatch(/own target/);
  });
  it('before the plans are stored, the old rows work as they always did', () => {
    setDocs();
    PC.saveExam('Practice Exam', D(20));
    PC.setNumSetting('studyMin', '6');
    expect(cfg().settings).toMatchObject({ exam: D(20), examName: 'Practice Exam', studyMin: 6 });
    expect(cfg().settings.studyPlans).toBeUndefined();
  });
});

describe('#4 compaction keeps every exam a week needs', () => {
  it('Part A on a Thursday and Part B three weeks later: the eased weeks are the same after compaction', () => {
    setDocs({}, (c) => {
      c.settings.taper = true;
    });
    // Stored long ago, then changed now and then, so compaction has changes to drop.
    let c = structuredClone(cfg());
    const steps: [number, (x: Cfg) => void][] = [
      [
        2,
        (x) => {
          x.settings = withStudyPlans(
            x.settings,
            [
              plan({
                id: 'pe',
                name: 'Practice Exam',
                week: 300,
                exams: [
                  { id: 'a', name: 'Part A', date: D(31) },
                  { id: 'b', name: 'Part B', date: D(52) },
                ],
              }),
            ],
            D(2),
          );
        },
      ],
      ...Array.from({ length: 12 }, (_, i): [number, (x: Cfg) => void] => [
        60 + i * 3,
        (x) => void (x.settings.lifts = 2 + (i % 2)),
      ]),
    ];
    for (const [i, f] of steps) {
      const next = structuredClone(c);
      f(next);
      c = withHistory(c, next, D(i));
    }
    allDocs().cfg = { t: 1, data: c };
    const weeks = Array.from({ length: 9 }, (_, i) => D(i * 7)),
      was = weeks.map(taperWeek);
    expect(was[3]).toBe(true); // Part A's week (Thursday D(31)): four days in its fortnight
    const now = D(100);
    allDocs().cfg = { t: 2, data: compactHistory(cfg(), ledgerJudge(now), { from: MON, today: now, target: 0 }) };
    expect(examDatesOn(D(34)).length).toBeGreaterThan(0);
    expect(weeks.map(taperWeek)).toEqual(was);
  });
});

describe('#5 logged time always adds to a block, never more than once', () => {
  const block = (c: Cfg): void => {
    c.schedule[1] = [{ id: 's', s: '18:00', e: '21:00', label: 'Study', kind: 'study' }];
  };
  it('a ticked block keeps its time and adds the time logged', () => {
    setDocs({}, block);
    setNow(MON, '22:00');
    tick(MON, 's');
    expect(studyOn(MON)).toBe(180);
    // Corrected to 90 minutes (a 3 h window): the time logged inside it adds (never past the window, L5 r2 #5).
    setStudyMinutes(MON, 's', 90);
    expect(S.logStudy(MON, 15, '20:00').ok).toBe(true);
    expect(studyOn(MON)).toBe(105);
    expect(readDay(MON).t?.s?.s).toBeUndefined(); // no made-up times on a plain tick
    // A session the timer started for another block, or none, adds too.
    startRun(MON, at(MON, '20:30'));
    stopRun(MON, at(MON, '20:40'));
    expect(studyOn(MON)).toBe(115);
  });
  it('sessions that overlap never count twice', () => {
    setDocs({}, block);
    setNow(MON, '22:00');
    S.logStudy(MON, 90, '18:00');
    S.logStudy(MON, 90, '18:30');
    expect(readDay(MON).t?.s).toMatchObject({ m: 120, s: '18:00', e: '20:00' });
    S.logStudy(MON, 30, '20:30');
    expect(readDay(MON).t?.s).toMatchObject({ m: 150, s: '18:00', e: '21:00' });
  });
  it('the block the timer was started for, ticked while it ran, takes the timer’s time in place of the tick', () => {
    setDocs({}, block);
    startRun(MON, at(MON, '18:00'), 's');
    tick(MON, 's');
    stopRun(MON, at(MON, '18:40'));
    expect(readDay(MON).t?.s).toMatchObject({ m: 40, s: '18:00', e: '18:40' });
    // Started for it again: the earlier session stays.
    startRun(MON, at(MON, '19:00'), 's');
    stopRun(MON, at(MON, '19:20'));
    expect(readDay(MON).t?.s).toMatchObject({ m: 60, s: '18:00', e: '19:20' });
  });
});

describe('#6 a setup file never adds to the targets', () => {
  it('an account from before (5 h and an exam) loading a file with a 7 h plan studies 7 h a week', () => {
    setDocs();
    const file = {
      ...cfg(),
      settings: withStudyPlans(cfg().settings, [plan({ id: 'pe', name: 'Course', week: 420 })], MON),
    };
    allDocs().cfg = { t: 5, data: file };
    const text = profileText(MON);
    setDocs({}, (c) => {
      c.settings.studyMin = 5;
      c.settings.exam = D(20);
    });
    allDocs().cfg = { t: 5, data: cfg() };
    expect(restoreFrom(text, MON).ok).toBe(true);
    expect(cfg().settings.studyMin).toBe(7);
    expect(P.studyPlans().map((p) => [p.id, p.week, p.exams.length])).toEqual([
      ['pe', 420, 0],
      [FIRST_PLAN_ID, 0, 1],
    ]);
    expect(keepExams([], [legacyPlan({ studyMin: 5, exam: D(20), examName: '' })])[0]).toMatchObject({ week: 0 });
  });
});

describe('nits', () => {
  it('#9 a 25/5 session stopped within its first minute is one minute, never a whole day', () => {
    const day: Day = {};
    const w = [{ id: 's', from: 'block' as const, s: '18:00', e: '21:00', m: 180, p: 'p1', label: 'Study' }];
    expect(placeSession(day, { s: '10:00', e: '10:00', m: 1 }, w, 'Study')?.to).toBe('session');
    setDocs({}, (c) => {
      c.schedule[1] = [];
    });
    startRun(MON, at(MON, '10:00'), undefined, undefined, { pom: true });
    expect(stopRun(MON, at(MON, '10:00') + 20_000)).toBe(1);
    expect(readDay(MON).extra?.[0]).toMatchObject({ s: '10:00', e: '10:01', mins: 1 });
  });
  it('#10 a stored list that is all junk is no list: the plans are worked out from the old target again', () => {
    const c = defaultCfg() as Cfg;
    c.settings.studyPlans = [{ id: 'bad id!' }, 7] as never;
    expect(cleanCfg(c).settings.studyPlans).toBeUndefined();
    c.settings.studyPlans = [];
    expect(cleanCfg(c).settings.studyPlans).toEqual([]);
  });
  it('#11 a daily plan’s weekly figure is its days added up', () => {
    setDocs();
    S.savePlans([plan({ id: 'sp', name: 'Spanish', target: 'daily', days: [25, 25, 25, 25, 25, 25, 25] })], MON);
    const p = P.planProgress('sp', MON) as P.PlanProgress;
    expect(p.weekFigure).toBe(175);
    expect(p.week.target).toBe(180); // the week view's target, to the half hour
  });
  it('#12 exams after the calendar’s last day are left out, as its blocks are', () => {
    setDocs();
    S.savePlans([plan({ id: 'pe', name: 'Practice Exam', exams: [{ id: 'a', name: 'Part A', date: D(90) }] })], MON);
    expect(buildIcs(cfg(), MON, D(83), new Date())).not.toContain('Exam');
    expect(buildIcs(cfg(), MON, D(90), new Date())).toContain('SUMMARY:Exam · Practice Exam: Part A');
  });
  it('#13 Log time today can’t end after now', () => {
    setDocs();
    expect(S.logStudy(MON, 60, '11:30', undefined, undefined, at(MON, '12:00')).ok).toBe(false);
    expect(S.logStudy(MON, 30, '11:30', undefined, undefined, at(MON, '12:00')).ok).toBe(true);
    // Another day: any time.
    expect(S.logStudy(D(-1), 60, '23:30', undefined, undefined, at(MON, '12:00')).ok).toBe(true);
    expect(studyPlansOf(cfg().settings)).toHaveLength(1);
  });
});
