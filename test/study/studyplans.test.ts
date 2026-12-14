// Phase L5 (logic): study plans, exams and real study times. Several plans, each with its own name, shade, exams and a
// DAILY or WEEKLY target; plans from before are one plan, worked out from the single target and exam, so every day
// gone by reads as it did; blocks are windows, not amounts; sessions keep their real start and finish. Made-up data
// only ("Practice Exam", "Part A", "Spanish").
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { setStudyMinutes, startRun, stopRun, tick } from '../../src/app/lib/changes/day.ts';
import { profileText, restoreFrom } from '../../src/app/lib/changes/files.ts';
import * as S from '../../src/app/lib/changes/study.ts';
import { examDatesOn, examOn, ledgerJudge, planOn, studyDueOn } from '../../src/app/lib/dated.ts';
import { allDocs, cfg, readDay } from '../../src/app/lib/docs.ts';
import * as U from '../../src/app/lib/ui.ts';
import { cleanHistory, type DatedCfg, versionOn, viewOn, withHistory } from '../../src/app/lib/history.ts';
import { buildIcs } from '../../src/app/lib/ics.ts';
import { examFortnight, taperWeek, weekStats } from '../../src/app/lib/plan.ts';
import { studyOn } from '../../src/app/lib/study.ts';
import {
  pomAt,
  pomMinutes,
  logStart,
  placeSession,
  sessionText,
  studiedText,
  windowFor,
  type Window,
} from '../../src/app/lib/studylog.ts';
import * as P from '../../src/app/lib/studyplans.ts';
import { lighterWeek, emptyStore, type CoachInput } from '../../src/shared/model/coach.ts';
import { addD, wkStart } from '../../src/shared/model/dates.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { mergePlan } from '../../src/shared/model/merge.ts';
import {
  cleanStudyPlans,
  FIRST_PLAN_ID,
  keepExams,
  legacyPlan,
  nearestExam,
  type StudyPlan,
  studyMirrors,
  studyPlansOf,
  weeklyMins,
  withStudyPlans,
} from '../../src/shared/model/studyplans.ts';
import type { Cfg, Day, SetLog } from '../../src/shared/model/types.ts';
import { cleanCfg, cleanDay } from '../../src/shared/model/validate.ts';
import { MON, useDocs } from '../fixtures.ts';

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
/** Two made-up courses: a weekly 5 h one with two exams, and a daily 30 min one with none. */
const TWO = (): StudyPlan[] => [
  plan({
    id: 'pe',
    name: 'Practice Exam',
    week: 300,
    exams: [
      { id: 'a', name: 'Part A', date: D(39) },
      { id: 'b', name: 'Part B', date: D(80) },
    ],
  }),
  plan({ id: 'sp', name: 'Spanish', shade: 1, target: 'daily', days: [30, 30, 30, 30, 30, 30, 30], week: 120 }),
];
const setPlans = (plans: StudyPlan[], t = MON): void => {
  const c = cfg();
  c.settings = withStudyPlans(c.settings, plans, t);
};

describe('the plans in a saved plan', () => {
  it('a plan from before is one weekly plan, worked out from the single target and exam, and never rewritten', () => {
    useDocs({}, (c) => {
      c.settings.studyMin = 5;
      c.settings.exam = D(30);
      c.settings.examName = 'Practice Exam';
    });
    expect(cfg().settings.studyPlans).toBeUndefined();
    expect(P.studyPlans()).toEqual([
      {
        id: FIRST_PLAN_ID,
        name: 'Practice Exam',
        shade: 0,
        target: 'weekly',
        week: 300,
        days: [45, 45, 45, 45, 45, 45, 45],
        exams: [{ id: 'e1', name: '', date: D(30) }],
      },
    ]);
    expect(legacyPlan({ studyMin: 0, exam: '', examName: '' })).toMatchObject({ name: 'Study', week: 0, exams: [] });
    // Loading it again keeps it as it was: nothing stored.
    expect(cleanCfg(JSON.parse(JSON.stringify(cfg()))).settings.studyPlans).toBeUndefined();
    // The single target and exam, as stored plans give them back.
    expect(studyMirrors(P.studyPlans(), MON)).toEqual({ studyMin: 5, exam: D(30), examName: 'Practice Exam' });
  });

  it('keeps stored plans and drops anything malformed', () => {
    const junk = [
      ...TWO(),
      { id: 'pe', name: 'Same id again', target: 'weekly', week: 60, days: [], exams: [] },
      { id: 'bad id!', name: 'x' },
      { id: 'noname', name: '  ' },
      { id: '__proto__', name: 'x' },
      'text',
      null,
      {
        id: 'odd',
        name: 'Odd\u0000one',
        shade: 99,
        target: 'monthly',
        week: 1e9,
        days: [-5, 2000, 'x', 30.4],
        exams: [
          { id: 'z', name: 'Late', date: D(90) },
          { id: 'y', name: 'Early', date: D(10) },
          { id: 'y', name: 'Twice', date: D(20) },
          { id: 'w', name: 'Not a date', date: '2026-02-30' },
          ...Array.from({ length: 10 }, (_, i) => ({ id: `m${i}`, name: '', date: D(100 + i) })),
        ],
      },
    ];
    const clean = cleanStudyPlans(junk) as StudyPlan[];
    expect(clean.map((p) => p.id)).toEqual(['pe', 'sp', 'odd']);
    const odd = clean[2] as StudyPlan;
    expect(odd).toMatchObject({ name: 'Odd one', shade: 0, target: 'weekly', week: 168 * 60 });
    expect(odd.days).toEqual([0, 1440, 0, 30, 0, 0, 0]);
    expect(odd.exams.map((e) => e.id)).toEqual(['y', 'z', 'm0', 'm1', 'm2', 'm3']);
    expect(cleanStudyPlans('plans')).toBeNull();
    expect(cleanStudyPlans(Array.from({ length: 20 }, (_, i) => ({ id: `p${i}`, name: 'P' })))).toHaveLength(6);
    // In a saved plan: kept, junk dropped, and the 25/5 timer only when on.
    const c = defaultCfg() as Cfg;
    c.settings.studyPlans = junk as never;
    (c.settings as unknown as Record<string, unknown>).pom = 'yes';
    const out = cleanCfg(c).settings;
    expect(out.studyPlans?.map((p) => p.id)).toEqual(['pe', 'sp', 'odd']);
    expect(out.pom).toBeUndefined();
    expect(cleanCfg({ ...c, settings: { ...c.settings, pom: true } }).settings.pom).toBe(true);
  });

  it('keeps a study block’s plan, and study’s plan, real times and the timer’s plan and mode on a day', () => {
    const c = defaultCfg() as Cfg;
    c.schedule[1] = [
      { id: 's', s: '18:00', e: '21:00', label: 'Study', kind: 'study', p: 'pe' },
      { id: 'g', s: '07:00', e: '08:00', label: 'Gym', kind: 'gym', p: 'pe' },
    ];
    const sc = cleanCfg(c).schedule[1] ?? [];
    expect(sc[0]?.p).toBe('pe');
    expect(sc[1]?.p).toBeUndefined(); // only study blocks have a plan
    const d = cleanDay({
      t: {
        s: { m: 120, k: 'study', l: 'Study', p: 'pe', s: '18:00', e: '20:00' },
        h: { m: 10, k: 'study', l: 'Half', s: '18:00' }, // a start without a finish is no time at all
        j: { m: 10, k: 'study', l: 'Junk', p: 'x y', s: '25:00', e: '26:00' },
      },
      extra: [
        { id: 'x', label: 'Spanish', kind: 'study', mins: 45, s: '21:10', e: '21:55', done: true, p: 'sp' },
        { id: 'y', label: 'Call', kind: 'routine', mins: 0, s: '', e: '', p: 'sp' },
      ],
      run: { at: at(MON, '18:00'), p: 'pe', pom: 1 },
    });
    expect(d.t?.s).toEqual({ m: 120, k: 'study', l: 'Study', p: 'pe', s: '18:00', e: '20:00' });
    expect(d.t?.h).toEqual({ m: 10, k: 'study', l: 'Half' });
    expect(d.t?.j).toEqual({ m: 10, k: 'study', l: 'Junk' });
    expect(d.extra?.[0]?.p).toBe('sp');
    expect(d.extra?.[1]?.p).toBeUndefined();
    expect(d.run).toEqual({ at: at(MON, '18:00'), p: 'pe', pom: 1 });
    expect(cleanDay({ run: { at: at(MON, '18:00'), pom: true } }).run).toEqual({ at: at(MON, '18:00') });
  });
});

describe('daily or weekly targets', () => {
  it('a daily plan’s weekly figure is its days added up; a weekly plan has no set days', () => {
    const [pe, sp] = TWO() as [StudyPlan, StudyPlan];
    expect(weeklyMins(pe)).toBe(300);
    expect(weeklyMins(sp)).toBe(210);
    expect(weeklyMins({ ...sp, days: [0, 60, 60, 0, 60, 0, 0] })).toBe(180);
    useDocs();
    setPlans([pe, { ...sp, days: [0, 60, 60, 0, 60, 0, 0] }]);
    const s = P.studyPlanOn('sp', MON) as StudyPlan;
    expect(P.planDayTarget(s, MON)).toBe(60); // Monday is a study day
    expect(P.planDayTarget(s, D(2))).toBe(0); // Wednesday isn't
    expect(P.planDayTarget(pe, MON)).toBe(0);
    // None on a day off; half in a busy week.
    useDocs({ [MON]: { off: 'Sick day' } });
    setPlans(TWO());
    expect(P.planDayTarget(P.studyPlanOn('sp', MON) as StudyPlan, MON)).toBe(0);
    cfg().busy = [MON];
    expect(P.planDayTarget(P.studyPlanOn('sp', MON) as StudyPlan, D(1))).toBe(15);
  });

  it('each plan’s week target is its share of the week’s study target, which they add up to exactly', () => {
    useDocs();
    // One plan: its target is the week's, exactly as before.
    expect(P.planWeekTargets(MON)).toEqual({ [FIRST_PLAN_ID]: weekStats(MON).studyTarget * 60 });
    setPlans(TWO());
    expect(cfg().settings.studyMin).toBe(8.5);
    expect(weekStats(MON).studyTarget).toBe(8.5);
    expect(P.planWeekTargets(MON)).toEqual({ pe: 300, sp: 210 });
    // A busy week: 4.5 h (the week view's half, to the half hour), shared 300 : 210.
    cfg().busy = [MON];
    expect(weekStats(MON).studyTarget).toBe(4.5);
    expect(P.planWeekTargets(MON)).toEqual({ pe: 160, sp: 110 });
    // A day off: 7.5 h.
    cfg().busy = [];
    useDocs({ [D(3)]: { off: 'Holiday' } });
    setPlans(TWO());
    expect(P.planWeekTargets(MON)).toEqual({ pe: 265, sp: 185 });
    // Shares rounded to 5 minutes never add up to more or less than the week: the difference goes to the largest.
    useDocs();
    setPlans([
      plan({ id: 'a', name: 'A', week: 100 }),
      plan({ id: 'b', name: 'B', week: 100 }),
      plan({ id: 'c', name: 'C', week: 110 }),
    ]);
    expect(weekStats(MON).studyTarget).toBe(5);
    expect(P.planWeekTargets(MON)).toEqual({ a: 95, b: 95, c: 110 });
  });

  it('progress is shown in the unit chosen, with what is left only against the target', () => {
    useDocs({
      [MON]: {
        extra: [{ id: 'x', label: 'Spanish', kind: 'study', mins: 20, s: '07:00', e: '07:20', done: true, p: 'sp' }],
      },
      [D(1)]: { t: { 'tue-study': { m: 55, k: 'study', l: 'Study', p: 'pe', s: '19:30', e: '20:25' } } },
    });
    setPlans(TWO());
    setNow(D(1), '21:00');
    const pe = P.planProgress('pe', D(1), '21:00') as P.PlanProgress,
      sp = P.planProgress('sp', D(1), '21:00') as P.PlanProgress;
    expect(pe).toMatchObject({ unit: 'weekly', target: 300, done: 55, left: 245 });
    // Still planned this week: the study blocks from Wednesday to Friday (an hour each, for the first plan).
    expect(pe.planned).toBe(180);
    expect(pe.notPlanned).toBe(65);
    expect(sp).toMatchObject({ unit: 'daily', target: 30, done: 0, left: 30, planned: 0, notPlanned: 30 });
    expect(sp.week).toEqual({ target: 210, done: 20 });
    expect(P.planProgress('sp', MON, '', D(1))).toMatchObject({ target: 30, done: 20, left: 10, planned: 0 });
    expect(P.planProgress('nope', MON)).toBeNull();
    // Earlier today, Tuesday's block still ahead counts as planned; once it is under way, only what is left of it.
    useDocs();
    setPlans(TWO());
    setNow(D(1), '12:00');
    expect(P.planProgress('pe', D(1), '12:00')?.planned).toBe(240);
    expect(P.planProgress('pe', D(1), '20:00')?.planned).toBe(210);
  });

  it('switching between daily and weekly applies from today: days gone by keep the target they had', () => {
    useDocs();
    setPlans(TWO());
    setNow(D(7));
    const before = Array.from({ length: 7 }, (_, i) => JSON.stringify(P.planProgress('sp', D(i), '', D(7))));
    const pastWeek = P.planWeekTargets(MON);
    expect(S.editPlan('sp', { target: 'weekly', week: 120 }, D(7)).ok).toBe(true);
    expect(P.studyPlanOn('sp', D(7))?.target).toBe('weekly');
    expect(P.studyPlanOn('sp', D(6))?.target).toBe('daily');
    expect(Array.from({ length: 7 }, (_, i) => JSON.stringify(P.planProgress('sp', D(i), '', D(7))))).toEqual(before);
    expect(P.planWeekTargets(MON)).toEqual(pastWeek);
    expect(P.planProgress('sp', D(7))).toMatchObject({ unit: 'weekly', target: 120 });
    // Back to daily: the days it had are still there.
    expect(S.editPlan('sp', { target: 'daily' }, D(8)).ok).toBe(true);
    expect(P.studyPlanOn('sp', D(8))?.days).toEqual([30, 30, 30, 30, 30, 30, 30]);
  });
});

/** A plan from before with a history: the target and the exam changed now and then, easing on, some study. */
function useLegacyHistory(): void {
  const days: Record<string, Day> = {};
  for (let i = 0; i < 70; i += 2) days[D(i)] = { t: { s: { m: 40, k: 'study', l: 'Study' } } };
  useDocs(days, (c) => {
    c.settings.studyMin = 4;
    c.settings.exam = D(30);
    c.settings.examName = 'Practice Exam';
    c.settings.taper = true;
  });
  const steps: [number, (c: Cfg) => void][] = [
    [10, (c) => void (c.settings.studyMin = 6)],
    [20, (c) => void (c.settings.exam = D(45))],
    [33, (c) => void (c.settings.studyMin = 3)],
    [40, (c) => void (c.settings.exam = '')],
    [50, (c) => void (c.settings.exam = D(64))],
  ];
  let c = structuredClone(cfg());
  for (const [i, f] of steps) {
    const next = structuredClone(c);
    f(next);
    c = withHistory(c, next, D(i));
  }
  allDocs().cfg = { t: 1, data: c };
}

describe('the past never changes when the plans are stored (migration)', () => {
  const DAYS = Array.from({ length: 70 }, (_, i) => D(i));
  /** Everything about study and the exam a day and its week read. */
  const reads = (): string[] =>
    DAYS.map((d) =>
      JSON.stringify([
        examOn(d),
        examDatesOn(d),
        examFortnight(d),
        taperWeek(d),
        studyDueOn(d),
        weekStats(d),
        P.plansOn(d),
        P.planWeekTargets(d),
        P.studyByPlan(d),
        P.planProgress(FIRST_PLAN_ID, d, '', D(60)),
      ]),
    );

  it('worked out per day from the single target and exam the day had', () => {
    useLegacyHistory();
    for (const d of DAYS) expect(P.plansOn(d)).toEqual([legacyPlan(planOn(d).settings)]);
    expect(P.plansOn(D(25))[0]?.exams[0]?.date).toBe(D(45));
    expect(P.plansOn(D(15))[0]?.exams[0]?.date).toBe(D(30));
    expect(P.plansOn(D(15))[0]?.week).toBe(360);
  });

  it('storing them (as they are, or changed) changes nothing before today, saved and loaded too', () => {
    useLegacyHistory();
    setNow(D(60));
    const was = reads();
    // Stored as they are: nothing changes, today included.
    expect(S.savePlans(P.studyPlans(), D(60)).ok).toBe(true);
    expect(cfg().settings.studyPlans).toHaveLength(1);
    expect(reads()).toEqual(was);
    // The history keeps "worked out from the single target" for the days before (null), saved and loaded.
    const saved = JSON.parse(JSON.stringify(cfg())) as DatedCfg;
    const back = { ...cleanCfg(saved), history: cleanHistory(saved.history) } as Cfg;
    expect(versionOn(back, D(59)).settings.studyPlans).toBeNull();
    allDocs().cfg = { t: 2, data: back };
    expect(reads()).toEqual(was);
    // Changed to two plans, exams and all, from today: every day before reads exactly as it did.
    setNow(D(62));
    const [pe, sp] = TWO() as [StudyPlan, StudyPlan];
    expect(S.savePlans([{ ...pe, exams: [{ id: 'a', name: 'Part A', date: D(66) }] }, sp], D(62)).ok).toBe(true);
    // Every day before this week reads exactly as it did (this week is still open: its week figures follow a change
    // made today, as every target's do).
    const now = reads();
    expect(wkStart(D(62))).toBe(D(56));
    expect(now.slice(0, 56)).toEqual(was.slice(0, 56));
    expect(now[63]).not.toEqual(was[63]);
    // The judge that freezes days into the ledger reads the exam the same way for days gone by.
    const j = ledgerJudge(D(62));
    expect(j.exam?.(D(25))).toEqual([D(45), 1]);
  });
});

describe('exams across plans', () => {
  it('the exam that matters on a day is the next of any plan, or the latest gone by; with one, that one', () => {
    const plans = TWO();
    expect(nearestExam(plans, MON)?.exam.name).toBe('Part A');
    expect(nearestExam(plans, D(40))?.exam.name).toBe('Part B');
    expect(nearestExam(plans, D(90))?.exam.name).toBe('Part B');
    expect(nearestExam([plans[1] as StudyPlan], MON)).toBeNull();
    const one = [legacyPlan({ studyMin: 5, exam: D(10), examName: '' })];
    expect(nearestExam(one, MON)?.exam.date).toBe(D(10));
    expect(nearestExam(one, D(20))?.exam.date).toBe(D(10));
    useDocs();
    setPlans(TWO());
    expect(examOn(D(10))).toEqual({ exam: D(39), taper: true });
    expect(examOn(D(40))).toEqual({ exam: D(80), taper: true });
    expect(examDatesOn(MON)).toEqual([D(39), D(80)]);
  });

  it('easing follows each exam: the fortnight before the next one, and every week with four days in one', () => {
    useDocs();
    // Part A on a Thursday (D(59)), Part B five weeks later: the week of Part A is eased though the week's last day
    // looks ahead to Part B.
    setPlans([
      plan({
        id: 'pe',
        name: 'Practice Exam',
        week: 300,
        exams: [
          { id: 'a', name: 'Part A', date: D(59) },
          { id: 'b', name: 'Part B', date: D(94) },
        ],
      }),
    ]);
    expect(examOn(D(62)).exam).toBe(D(94));
    expect(taperWeek(D(56))).toBe(true);
    expect(taperWeek(D(49))).toBe(true);
    expect(taperWeek(D(63))).toBe(false);
    expect(examFortnight(D(59))).toBe(0);
    expect(examFortnight(D(60))).toBeNull();
    expect(examFortnight(D(81))).toBe(13);
    // The study time freed in an eased week goes to the plan whose exam it is, none to the other.
    setPlans([
      ...TWO().slice(1),
      plan({ id: 'pe', name: 'Practice Exam', week: 300, exams: [{ id: 'a', name: 'Part A', date: D(59) }] }),
    ]);
    const eased = P.planWeekTargets(D(56));
    cfg().settings.taper = false;
    const plain = P.planWeekTargets(D(56));
    expect(plain).toEqual({ sp: 210, pe: 300 });
    expect(eased.sp).toBe(210);
    expect(eased.pe).toBeGreaterThan(300);
    cfg().settings.taper = true;
    expect((eased.pe ?? 0) + (eased.sp ?? 0)).toBe(weekStats(D(56)).studyTarget * 60);
  });

  it('the coach counts a week eased for any exam as a lighter week', () => {
    const c = defaultCfg();
    c.settings.start = MON;
    c.settings.taper = true;
    c.workouts = {
      a: {
        name: 'Day A',
        lower: true,
        mins: 45,
        items: [{ id: 'squat', n: 'Back squat', sets: 3, lo: 8, hi: 12, w: null, step: 2.5 }],
      },
    };
    c.order = ['a'];
    const days: Record<string, Day> = {};
    for (let w = 0; w < 15; w++)
      for (const k of [0, 3])
        days[D(w * 7 + k)] = {
          gym: { choice: 'a', done: true, sets: { squat: [8, 8, 8].map((r) => ({ w: 60 + w, r }) as SetLog) } },
        };
    // Part A on Thursday D(59), Part B much later: on Sunday D(62) the next exam is Part B.
    const input = (exams?: string[]): CoachInput => ({
      cfg: c,
      days: Object.keys(days),
      dayOf: (d) => days[d],
      today: D(98),
      store: emptyStore(),
      examOn: (d) => ({ exam: d <= D(59) ? D(59) : D(159), taper: true, train: true, ...(exams ? { exams } : {}) }),
    });
    expect(lighterWeek(input([D(59), D(159)]))).toEqual([]);
    expect(lighterWeek(input())).toHaveLength(1);
  });

  it('lists exams ahead, each plan’s next, with how far off they are', () => {
    useDocs();
    setPlans(TWO());
    expect(P.examsAhead(MON).map((x) => `${x.label} ${x.text}`)).toEqual([
      'Part A in 39 days · 25 Dec',
      'Part B in 80 days · 4 Feb',
    ]);
    expect(Object.keys(P.nextExamByPlan(D(40)))).toEqual(['pe']);
    expect(P.nextExamByPlan(D(40)).pe?.label).toBe('Part B');
    expect(P.examsAhead(D(80))[0]?.text).toBe('today');
    expect(P.examsAhead(D(79))[0]?.text).toBe('tomorrow · 4 Feb');
  });
});

describe('logging study: blocks are windows, sessions keep their real times', () => {
  const win = (o: Partial<Window> & { id: string }): Window => ({
    from: 'block',
    s: '18:00',
    e: '21:00',
    m: 180,
    p: 'pe',
    label: 'Study',
    ...o,
  });

  it('studying 2 h in a 3 h block: the block is done with what happened, nothing "left" on it', () => {
    useDocs({}, (c) => {
      c.schedule[1] = [{ id: 's', s: '18:00', e: '21:00', label: 'Study', kind: 'study' }];
    });
    startRun(MON, at(MON, '18:00'));
    expect(stopRun(MON, at(MON, '20:00'))).toBe(120);
    expect(readDay(MON).t?.s).toEqual({ m: 120, k: 'study', l: 'Study', s: '18:00', e: '20:00' });
    expect(P.blockStudied(MON, 's')?.text).toBe('Studied 2 h · 18:00–20:00');
    expect(readDay(MON).extra ?? []).toEqual([]);
    // What is left counts against the target only.
    setNow(MON, '21:30');
    expect(P.planProgress(FIRST_PLAN_ID, MON, '21:30')).toMatchObject({ unit: 'weekly', done: 120, left: 180 });
  });

  it('a timer session outside any block is a row of its own, with its plan and real start and finish', () => {
    useDocs();
    setPlans(TWO());
    startRun(MON, at(MON, '21:10'), undefined, undefined, { p: 'pe' });
    expect(stopRun(MON, at(MON, '21:55'))).toBe(45);
    const x = readDay(MON).extra?.[0];
    expect(x).toMatchObject({
      label: 'Practice Exam',
      kind: 'study',
      s: '21:10',
      e: '21:55',
      mins: 45,
      done: true,
      p: 'pe',
    });
    expect(sessionText(x?.label ?? '', x?.s ?? '', x?.e ?? '', x?.mins ?? 0)).toBe(
      'Practice Exam · 21:10–21:55 · 45 min',
    );
    expect(P.studyByPlan(MON)).toEqual({ pe: 45 });
    // It shows on the day's timeline at its time.
    expect(studyOn(MON)).toBe(45);
  });

  it('a session overlapping a planned block of its plan attaches to it; another plan’s block is left alone', () => {
    useDocs({}, (c) => {
      c.schedule[1] = [
        { id: 'a', s: '18:00', e: '19:00', label: 'Practice', kind: 'study', p: 'pe' },
        { id: 'b', s: '19:00', e: '21:00', label: 'Practice again', kind: 'study', p: 'pe' },
        { id: 'c', s: '21:00', e: '22:00', label: 'Spanish', kind: 'study', p: 'sp' },
      ];
    });
    setPlans(TWO());
    setNow(MON, '23:00');
    // 18:40 to 20:10: 20 minutes in a, 70 in b.
    startRun(MON, at(MON, '18:40'), undefined, undefined, { p: 'pe' });
    stopRun(MON, at(MON, '20:10'));
    expect(Object.keys(readDay(MON).t ?? {})).toEqual(['b']);
    // A Spanish session over the Practice blocks is a row of its own; over its own block, it attaches.
    S.logStudy(MON, 30, '18:10', 'sp');
    expect(readDay(MON).extra?.[0]).toMatchObject({ label: 'Spanish', s: '18:10', e: '18:40', p: 'sp' });
    S.logStudy(MON, 30, '21:15', 'sp');
    expect(readDay(MON).t?.c).toMatchObject({ m: 30, s: '21:15', e: '21:45', p: 'sp' });
    expect(P.studyByPlan(MON)).toEqual({ pe: 90, sp: 60 });
    // Started for a block with another plan chosen: the block is done, and the time counts for the plan chosen.
    startRun(MON, at(MON, '18:00'), 'a', undefined, { p: 'sp' });
    stopRun(MON, at(MON, '18:30'));
    expect(readDay(MON).t?.a).toMatchObject({ m: 30, p: 'sp' });
    expect(P.studyByPlan(MON)).toEqual({ pe: 90, sp: 90 });
    // Pure: with no plan, any block; the most overlap wins, the earlier on a tie.
    const ws = [win({ id: 'x', s: '18:00', e: '19:00' }), win({ id: 'y', s: '19:00', e: '20:00', p: 'sp' })];
    expect(windowFor({ s: '18:30', e: '19:30', m: 60 }, ws)?.id).toBe('x');
    expect(windowFor({ s: '18:50', e: '19:40', m: 50 }, ws)?.id).toBe('y');
    expect(windowFor({ s: '20:00', e: '20:30', m: 30 }, ws)).toBeNull();
    expect(windowFor({ s: '18:30', e: '19:30', m: 60, p: 'sp' }, ws)?.id).toBe('y');
  });

  it('a second session in the same block adds to it; a plain tick keeps its time and adds it (L5 r1 #5)', () => {
    useDocs({}, (c) => {
      c.schedule[1] = [{ id: 's', s: '18:00', e: '21:00', label: 'Study', kind: 'study' }];
    });
    setNow(MON, '23:00');
    S.logStudy(MON, 45, '18:15');
    expect(readDay(MON).t?.s).toMatchObject({ m: 45, s: '18:15', e: '19:00' });
    S.logStudy(MON, 30, '20:00');
    expect(readDay(MON).t?.s).toMatchObject({ m: 75, s: '18:15', e: '20:30' });
    expect(P.blockStudied(MON, 's')?.text).toBe('Studied 1 h 15 min · 18:15–20:30');
    expect(studyOn(MON)).toBe(75);
    useDocs({}, (c) => {
      c.schedule[1] = [{ id: 's', s: '18:00', e: '21:00', label: 'Study', kind: 'study' }];
    });
    tick(MON, 's');
    // Corrected to 90 minutes, then 45 more logged in the window: 135, still without times. (Never more than the
    // window and the session span together: L5 r2 #5.)
    setStudyMinutes(MON, 's', 90);
    S.logStudy(MON, 45, '18:15');
    expect(readDay(MON).t?.s).toEqual({ m: 135, k: 'study', l: 'Study' });
    expect(studyOn(MON)).toBe(135);
  });

  it('"Log time" takes a start (now less the minutes by default), and refuses bad input', () => {
    expect(logStart(at(MON, '21:00'), 45)).toBe('20:15');
    expect(logStart(at(MON, '00:20'), 45)).toBe('00:00');
    useDocs();
    setPlans(TWO());
    expect(S.logStudy(MON, 0, '20:00').ok).toBe(false);
    expect(S.logStudy(MON, 30, '25:00').ok).toBe(false);
    expect(S.logStudy(MON, 30, '08:00', 'not-a-plan').ok).toBe(true);
    // An unknown plan counts for the day's first plan.
    expect(readDay(MON).extra?.[0]).toMatchObject({ label: 'Practice Exam', s: '08:00', e: '08:30' });
    expect(readDay(MON).extra?.[0]?.p).toBeUndefined();
    expect(P.studyByPlan(MON)).toEqual({ pe: 30 });
    // Past midnight (on a day gone by): the finish is the next morning's time. Today, it can't end after now.
    expect(S.logStudy(MON, 60, '23:30', 'sp').ok).toBe(false);
    setNow(D(1), '09:00');
    expect(S.logStudy(MON, 60, '23:30', 'sp').ok).toBe(true);
    expect(readDay(MON).extra?.[1]).toMatchObject({ s: '23:30', e: '00:30', mins: 60 });
    // The action logs on the day shown, with Undo.
    setNow(MON, '22:00');
    U.setUi({ date: MON });
    expect(A.logStudy(20, '07:00', 'sp')).toBe(true);
    expect(readDay(MON).extra).toHaveLength(3);
    expect(U.toastMsg).toBe('Logged 20 min of study');
    U.runUndo();
    expect(readDay(MON).extra).toHaveLength(2);
  });

  it('a full day takes no new session, and words for what happened', () => {
    const extra = Array.from({ length: 30 }, (_, i) => ({
      id: `e${i}`,
      label: 'x',
      kind: 'routine' as const,
      mins: 0,
      s: '',
      e: '',
    }));
    const day: Day = { extra };
    expect(placeSession(day, { s: '10:00', e: '10:30', m: 30 }, [], 'Study')).toBeNull();
    expect(placeSession(day, { s: '18:30', e: '19:00', m: 30 }, [win({ id: 's' })], 'Study')?.to).toBe('block');
    expect(day.t).toBeUndefined(); // the record given is never changed
    expect(studiedText(45)).toBe('Studied 45 min');
    expect(studiedText(130, '18:00', '20:10')).toBe('Studied 2 h 10 min · 18:00–20:10');
  });

  it('the 25/5 timer: 25 minutes of study, 5 of break, 15 after the fourth; only study counts', () => {
    const m = (n: number): number => n * 60000;
    expect(pomAt(0)).toMatchObject({ phase: 'study', part: 1, left: m(25), studied: 0 });
    expect(pomAt(m(26))).toMatchObject({ phase: 'break', part: 1, left: m(4), studied: m(25) });
    expect(pomAt(m(30))).toMatchObject({ phase: 'study', part: 2 });
    expect(pomAt(m(115))).toMatchObject({ phase: 'long', part: 4, left: m(15), studied: m(100) });
    expect(pomAt(m(130))).toMatchObject({ phase: 'study', part: 5, studied: m(100) });
    // 25 + 25 + 5: the second break left out.
    expect(pomMinutes(m(65))).toBe(55);
    useDocs({}, (c) => {
      c.schedule[1] = [];
    });
    A.setStudyPom(true);
    expect(cfg().settings.pom).toBe(true);
    setNow(MON, '18:00');
    A.startStudy();
    expect(readDay(MON).run?.pom).toBe(1);
    expect(stopRun(MON, at(MON, '19:05'))).toBe(55);
    expect(readDay(MON).extra?.[0]).toMatchObject({ s: '18:00', e: '19:05', mins: 55 });
    A.setStudyPom(false);
    expect(cfg().settings.pom).toBeUndefined();
  });
});

describe('changing the plans', () => {
  it('adds, edits and removes plans and exams from today, keeping the single target and exam in step', () => {
    useDocs();
    setNow(D(3));
    const r = S.addPlan({ name: 'Spanish', target: 'daily', days: 30 }, D(3));
    expect(r.ok).toBe(true);
    const id = r.id as string;
    expect(P.studyPlans().map((p) => p.name)).toEqual(['Study', 'Spanish']);
    expect(P.studyPlans()[1]?.shade).toBe(1);
    expect(cfg().settings.studyMin).toBe(5 + 3.5);
    expect(S.saveExam(FIRST_PLAN_ID, 'Part B', D(80), undefined, D(3)).ok).toBe(true);
    expect(S.saveExam(FIRST_PLAN_ID, 'Part A', D(40), undefined, D(3)).ok).toBe(true);
    expect(P.studyPlans()[0]?.exams.map((e) => e.name)).toEqual(['Part A', 'Part B']);
    expect(cfg().settings.exam).toBe(D(40));
    // The name is never changed by storing the plans: the exam stays unnamed ("Your exam", L5 r1 #1).
    expect(cfg().settings.examName).toBe('');
    expect(S.saveExam(FIRST_PLAN_ID, '', 'soon').ok).toBe(false);
    expect(S.addPlan({ name: ' ', target: 'weekly' }).ok).toBe(false);
    expect(S.editPlan(id, { days: [0, 0, 0, 0, 0, 0, 2000] }).ok).toBe(false);
    const a = P.studyPlans()[0]?.exams[0]?.id as string;
    expect(S.removeExam(FIRST_PLAN_ID, a, D(3)).ok).toBe(true);
    expect(cfg().settings.exam).toBe(D(80));
    expect(S.removePlan(FIRST_PLAN_ID, D(3)).ok).toBe(true);
    expect(P.studyPlans().map((p) => p.id)).toEqual([id]);
    expect(cfg().settings.exam).toBe('');
    // Days before keep what they had.
    expect(P.plansOn(D(2))).toEqual([legacyPlan(defaultCfg().settings)]);
    for (let i = 0; i < 6; i++) expect(S.addPlan({ name: `P${i}`, target: 'weekly', week: 60 }).ok).toBe(i < 5);
  });

  it('the actions save with Undo, and the study goal follows the next exam', () => {
    useDocs();
    setNow(D(3));
    expect(A.saveStudyExam(FIRST_PLAN_ID, 'Part A', D(40))).toBe(true);
    expect(cfg().settings.exam).toBe(D(40));
    expect(A.addStudyPlan({ name: 'Spanish', target: 'weekly', week: 90 })).toBe(true);
    expect(A.addStudyPlan({ name: '', target: 'weekly' })).toBe(false);
    expect(P.studyPlans()).toHaveLength(2);
  });
});

describe('sync, setup files and the calendar', () => {
  it('an older copy without stored plans takes the other device’s; a newer one wins from today, the past kept', () => {
    const base = defaultCfg();
    base.settings.start = MON;
    const theirs = withHistory(base, { ...base, settings: withStudyPlans(base.settings, TWO(), D(5)) }, D(5));
    const merged = mergePlan(structuredClone(base), theirs, D(9));
    expect(studyPlansOf(merged.settings)).toEqual(TWO());
    expect(merged.settings.studyMin).toBe(8.5);
    // Both with plans: this phone's apply from today, the other device's on the days before.
    const mine = { ...theirs, settings: withStudyPlans(theirs.settings, TWO().slice(1), D(9)) };
    const m2 = mergePlan(structuredClone(mine), theirs, D(9));
    expect(studyPlansOf(viewOn(m2, D(9)).settings).map((p) => p.id)).toEqual(['sp']);
    expect(studyPlansOf(viewOn(m2, D(6)).settings).map((p) => p.id)).toEqual(['pe', 'sp']);
    expect(studyPlansOf(viewOn(m2, D(2)).settings).map((p) => p.id)).toEqual([FIRST_PLAN_ID]);
  });

  it('a setup file carries the plans; loading one keeps the account’s own exams', () => {
    const plans = (): StudyPlan[] => P.studyPlans();
    expect(keepExams(TWO(), [])).toEqual(TWO().map((p) => ({ ...p, exams: [] })));
    useDocs();
    setNow(D(3));
    setPlans(TWO(), D(3));
    allDocs().cfg = { t: 5, data: cfg() };
    const file = profileText(D(3));
    expect(JSON.parse(file).docs.cfg.data.settings.studyPlans).toHaveLength(2);
    // Another account with its own exam on its first plan loads the file.
    useDocs({}, (c) => {
      c.settings.exam = D(20);
      c.settings.examName = 'Final';
    });
    allDocs().cfg = { t: 5, data: cfg() };
    expect(restoreFrom(file, D(3))).toEqual({ ok: true, kind: 'setup' });
    expect(plans().map((p) => [p.id, p.exams.map((e) => e.date)])).toEqual([
      ['pe', []],
      ['sp', []],
      [FIRST_PLAN_ID, [D(20)]],
    ]);
    expect(cfg().settings.exam).toBe(D(20));
    // Days before keep the plan they had.
    expect(P.plansOn(D(2))).toHaveLength(1);
  });

  it('the calendar has every plan’s study blocks and exams', () => {
    useDocs({}, (c) => {
      c.schedule[1] = [
        { id: 'a', s: '18:00', e: '19:00', label: 'Practice', kind: 'study', p: 'pe' },
        { id: 'c', s: '21:00', e: '22:00', label: 'Spanish', kind: 'study', p: 'sp' },
      ];
    });
    setPlans(TWO());
    const ics = buildIcs(cfg(), MON, D(83), new Date(`${MON}T12:00:00Z`));
    expect(ics).toContain('SUMMARY:Practice\r\n');
    expect(ics).toContain('SUMMARY:Spanish\r\n');
    expect(ics).toContain(`DTSTART;VALUE=DATE:${D(39).replace(/-/g, '')}`);
    expect(ics).toContain('SUMMARY:Exam · Practice Exam: Part A');
    expect(ics).toContain('SUMMARY:Exam · Practice Exam: Part B');
    // No exams when study isn't tracked, and none gone by.
    expect(buildIcs(cfg(), D(40), D(83), new Date()).match(/Exam · /g)).toHaveLength(1);
    cfg().settings.track.study = false;
    expect(buildIcs(cfg(), MON, D(83), new Date())).not.toContain('Exam · ');
  });
});

describe('the week of a plan from before is the same', () => {
  it('one plan: the week target and the study done match the week view', () => {
    useDocs({ [MON]: { t: { s: { m: 50, k: 'study', l: 'Study' } } } });
    const ws = wkStart(MON);
    expect(P.planProgress(FIRST_PLAN_ID, MON)).toMatchObject({
      target: weekStats(ws).studyTarget * 60,
      done: weekStats(ws).study,
    });
  });
});
