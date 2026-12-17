// Phase K, goals: each area (training, study, eating) is ongoing or dated. Plans saved before Phase K become ongoing
// (study dated only when an exam date was set), and nothing logged or counted changes; the fixtures below check that
// against the app's own plan.ts and stats.ts. A training goal made dated in Settings over the plan's weeks gets exactly
// today's phases. Made-up data only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cfg } from '../../src/app/lib/docs.ts';
import { freshStart, type LogSource } from '../../src/app/lib/logbook.ts';
import {
  dayCounts,
  examFortnight,
  exFor,
  onPlan,
  phase,
  planEnd,
  planShape,
  planStart,
  weekNo,
  weekStats,
} from '../../src/app/lib/plan.ts';
import { targets, totals } from '../../src/app/lib/stats.ts';
import { addD, dow, wkStart } from '../../src/shared/model/dates.ts';
import { defaultCfg, shapeFor } from '../../src/shared/model/defaults.ts';
import type { Cfg, Day } from '../../src/shared/model/types.ts';
import {
  EXAM_QUIET_DAYS,
  FINISH_OFFER_DAYS,
  cleanGoals,
  defaultGoals,
  effective,
  endState,
  finishCard,
  finishWith,
  freshPages,
  freshText,
  fromLegacy,
  goalsOf,
  headerLabel,
  LOG_NO_PHASE,
  NO_PHASE,
  keepEndDate,
  legacyLighterWeeks,
  lighterDue,
  loadGoals,
  logPhaseName,
  markNoteShown,
  markShown,
  noThanks,
  oldPlanNote,
  phaseName,
  phaseOn,
  saveGoals,
  setDated,
  setOngoing,
  standardPhases,
  studyPhases,
  todayLabel,
  areaLabel,
  goalOn,
  trainingPhase,
  undoGoals,
  weeksOf,
  type Dated,
  type Goals,
} from '../../src/app/lib/goals.ts';
import { MON, useDocs } from '../fixtures.ts';

/** Deep-freezes a value so any attempt to change it throws in strict mode. */
function freeze<T>(o: T): T {
  if (o && typeof o === 'object') {
    for (const v of Object.values(o)) freeze(v);
    Object.freeze(o);
  }
  return o;
}
/** What the Today overline says about the week now (TopBar.tsx overline()), from the app's own plan.ts. */
function legacyWeekText(d: string): string {
  const w = weekNo(d),
    n = planShape().weeks;
  return w < 1 ? `Before week 1 of ${n}` : `Week ${Math.min(w, n)} of ${n}`;
}
const LENGTHS = [4, 6, 7, 8, 10, 11, 12, 16, 20, 26, 30, 52];
const STARTS = [MON, addD(MON, 3), '2027-01-01', '2026-12-31'];

describe('plans saved before Phase K: ongoing by default', () => {
  it('training and eating become ongoing, with no week count; study is ongoing without an exam', () => {
    for (const weeks of LENGTHS)
      for (const start of STARTS) {
        const c = defaultCfg();
        c.settings.start = start;
        c.settings.weeks = weeks;
        c.settings.exam = '';
        const g = fromLegacy(freeze(c), '2026-12-08');
        const { oldPlan, migrated, legacy, ...rest } = g;
        expect(rest).toEqual(defaultGoals());
        expect(migrated).toBe('2026-12-08');
        expect(legacy).toEqual({ start: wkStart(start), weeks });
        // The old plan is remembered only while its end is still to come, for the one-off "keep your end date" note.
        const oldEnd = addD(wkStart(start), weeks * 7 - 1);
        expect(oldPlan).toEqual(oldEnd >= '2026-12-08' ? { start: wkStart(start), weeks } : undefined);
        for (let d = addD(start, -21); d <= addD(start, weeks * 7 + 21); d = addD(d, 1)) {
          // From the migration on, no week count; days before it read as the old plan's overline did.
          if (d >= '2026-12-08') expect(todayLabel(g, d)).toBeNull();
          else {
            const w = Math.floor((Date.parse(d) - Date.parse(wkStart(start))) / 864e5 / 7) + 1;
            expect(todayLabel(g, d)).toBe(
              w < 1 ? `Before week 1 of ${weeks}` : `Week ${Math.min(w, weeks)} of ${weeks}`,
            );
          }
          expect(phaseOn(g.training, d)).toBeNull();
          expect(lighterDue(g.training, d)).toBe(false);
        }
      }
  });
  it('study is dated from the plan’s start week to the exam, with no phases, when an exam date was set', () => {
    const c = defaultCfg();
    c.settings.start = addD(MON, 2);
    c.settings.exam = '2027-03-03';
    const g = fromLegacy(c, '2026-12-08');
    expect(g.training).toEqual({ kind: 'ongoing' });
    expect(g.eating).toEqual({ kind: 'ongoing' });
    expect(g.study).toEqual({ kind: 'dated', start: MON, end: '2027-03-03', set: '2026-12-08' });
    expect(headerLabel(g.study, '2027-01-21', 'study')).toBe('41 days to your exam');
    expect(todayLabel(g, '2027-01-21')).toBe('41 days to your exam');
    expect(phaseOn(g.study, '2027-02-24')).toBeNull();
  });
  it('an exam before the plan started, or over two years off, still gives a goal that loads', () => {
    const c = defaultCfg();
    c.settings.start = addD(MON, 14);
    c.settings.exam = addD(MON, 4);
    expect(fromLegacy(c, MON).study).toEqual({ kind: 'dated', start: addD(MON, 4), end: addD(MON, 4), set: MON });
    c.settings.start = MON;
    c.settings.exam = '2030-06-05';
    const far = fromLegacy(c, MON);
    expect(cleanGoals(JSON.parse(JSON.stringify(far)))).toEqual(far);
    expect(far.study.kind).toBe('dated');
  });
  it('reads nothing but the start, the exam and (for the note only) the length; not the history or the programme', () => {
    const c = defaultCfg();
    c.settings.start = MON;
    c.settings.exam = '2027-03-03';
    const a = fromLegacy(c, '2026-12-08');
    const d = {
      ...c,
      history: { v: 1, changes: [] },
      settings: { ...c.settings, prog: 'fb3' },
    };
    expect(fromLegacy(d as Cfg, '2026-12-08')).toEqual(a);
    const e = fromLegacy({ ...c, settings: { ...c.settings, weeks: 12 } }, '2026-12-08');
    expect(e).toEqual({ ...a, oldPlan: { start: MON, weeks: 12 }, legacy: { start: MON, weeks: 12 } });
  });
  it('a plan with no stored goals reads as the legacy goals; stored goals win', () => {
    useDocs();
    const c = cfg();
    expect(goalsOf(c, '2026-12-08')).toEqual(fromLegacy(c, '2026-12-08'));
    const stored = {
      ...c,
      goals: saveGoals(fromLegacy({ ...c, settings: { ...c.settings, exam: '2027-03-03' } }, MON)),
    } as Cfg;
    expect(goalsOf(stored, '2026-12-08').study.kind).toBe('dated');
  });
  it('today, a 26-week plan from this week no longer says "Week 1 of 26"', () => {
    const c = defaultCfg();
    c.settings.start = '2026-12-07';
    expect(todayLabel(fromLegacy(c, '2026-12-08'), '2026-12-08')).toBeNull();
  });

  /** A logged history over a plan with an exam: lifts, study, food, a day off and a busy week. */
  function history(): Record<string, Day> {
    const out: Record<string, Day> = {};
    for (let i = 0; i < 70; i++) {
      const d = addD(MON, i);
      if (i % 9 === 4) out[d] = { off: 'Holiday' };
      else if (i % 2 === 0)
        out[d] = {
          gym: { choice: 'lowerA', done: true, sets: { hipthrust: [{ w: 60 + i, r: 10 }] } },
          t: { s: { m: 90, k: 'study', l: 'Study' } },
          food: [{ n: 'Lentil soup', kcal: 500, p: 85 + (i % 30) }],
          brisk: 20,
        };
      else out[d] = { t: { a: { m: 0, k: 'routine', l: 'Wake up' } } };
    }
    return out;
  }
  const examPlan = (c: Cfg): void => {
    c.settings.exam = addD(MON, 60);
    c.settings.taper = true;
    c.busy = [addD(MON, 21)];
  };
  /** Every count and target the app shows for past days, from its own readers. */
  function counts(): unknown {
    const days = Array.from({ length: 70 }, (_, i) => addD(MON, i));
    return {
      days: days.map((d) => [d, dayCounts(d), onPlan(d)]),
      weeks: days.filter((_, i) => i % 7 === 0).map((d) => weekStats(d)),
      totals: totals(MON, addD(MON, 69)),
      targets: targets(MON, addD(MON, 69)),
      phases: days.map((d) => phase(weekNo(d))),
      span: [planStart(), planEnd()],
    };
  }
  it('counts and targets for past days are unchanged once the goals are stored', () => {
    useDocs(history(), examPlan);
    const before = counts() as { totals: { lifts: number; studyMin: number; proteinDays: number } },
      plan = structuredClone(cfg()),
      g = fromLegacy(freeze(structuredClone(cfg())), addD(MON, 50));
    expect(g.study).toEqual({ kind: 'dated', start: MON, end: addD(MON, 60), set: addD(MON, 50) });
    // The fixture really logs things, so the comparison means something.
    expect(before.totals.lifts).toBeGreaterThan(10);
    expect(before.totals.studyMin).toBeGreaterThan(600);
    expect(before.totals.proteinDays).toBeGreaterThan(0);
    useDocs(history(), (c) => {
      examPlan(c);
      (c as Cfg & { goals?: unknown }).goals = saveGoals(g);
    });
    expect(counts()).toEqual(before);
    // The migration adds the goals field and nothing else.
    const { goals, ...rest } = cfg() as Cfg & { goals?: unknown };
    expect(goals).toEqual(g);
    expect(rest).toEqual(plan);
    // Switching training to dated and back changes no count either.
    const on = setDated(g, 'training', { start: MON, end: addD(MON, 83) }, MON);
    if (!on.ok) throw new Error(on.problem);
    const off = setOngoing(on.goals, 'training', addD(MON, 50));
    if (!off.ok) throw new Error(off.problem);
    const withGoals = (x: Goals) => (c: Cfg) => {
      examPlan(c);
      (c as Cfg & { goals?: unknown }).goals = saveGoals(x);
    };
    useDocs(history(), withGoals(on.goals));
    expect(counts()).toEqual(before);
    useDocs(history(), withGoals(off.goals));
    expect(counts()).toEqual(before);
    // The one-off note changes nothing logged either way: keeping the end date, or no thanks.
    const kept = keepEndDate(g, addD(MON, 50));
    if (!kept.ok) throw new Error(kept.problem);
    expect(kept.goals.training.kind).toBe('dated');
    useDocs(history(), withGoals(kept.goals));
    expect(counts()).toEqual(before);
    const no = noThanks(g);
    if (!no.ok) throw new Error(no.problem);
    useDocs(history(), withGoals(no.goals));
    expect(counts()).toEqual(before);
  });
});

describe('"Keep my end date" gives exactly the old plan’s week labels and phases', () => {
  for (const weeks of LENGTHS)
    for (const start of STARTS)
      it(`${weeks} weeks from ${start}: same week label, phase and lighter weeks on every day`, () => {
        useDocs({}, (c) => {
          c.settings.start = start;
          c.settings.weeks = weeks;
        });
        const today = planStart(),
          legacy = fromLegacy(freeze(structuredClone(cfg())), today);
        expect(oldPlanNote(legacy, today, 'today')?.text).toMatch(
          /^Your plan now carries on with no end date\. Keep your old end date, [A-Z][a-z]+day \d{1,2} [A-Z][a-z]+( \d{4})?\?$/,
        );
        const r = keepEndDate(legacy, today, false);
        if (!r.ok) throw new Error(r.problem);
        const t = r.goals.training as Dated;
        expect(r.undo).toBeNull();
        expect(t).toEqual({
          kind: 'dated',
          start: planStart(),
          end: planEnd(),
          phases: { settleIn: shapeFor(weeks).settleIn, lighter: shapeFor(weeks).lighter },
          set: today,
        });
        for (let d = addD(t.start, -21); d <= addD(t.end, 21); d = addD(d, 1)) {
          expect(phaseOn(t, d)).toEqual(phase(weekNo(d)));
          expect(phaseName(t, d)).toBe(phase(weekNo(d)).name);
          expect(lighterDue(t, d)).toBe(!!phase(weekNo(d)).light);
          if (d <= t.end) {
            expect(headerLabel(t, d)).toBe(legacyWeekText(d));
            expect(todayLabel(r.goals, d)).toBe(legacyWeekText(d));
          }
        }
      });
});

describe('new plans are ongoing', () => {
  it('every area starts ongoing: no header, no phase, never a lighter week from the plan', () => {
    const g = defaultGoals();
    for (const a of ['training', 'study', 'eating'] as const) {
      expect(g[a]).toEqual({ kind: 'ongoing' });
      expect(headerLabel(g[a], MON)).toBeNull();
      expect(phaseOn(g[a], MON)).toBeNull();
      expect(phaseName(g[a], MON)).toBe('');
      expect(lighterDue(g[a], MON)).toBe(false);
    }
    expect(todayLabel(g, MON)).toBeNull();
    expect(freshPages(g.training)).toEqual([]);
  });
});

describe('the header label', () => {
  const twelve: Dated = { kind: 'dated', start: MON, end: addD(MON, 83) };
  it('whole weeks from a Monday: "Week 3 of 12"', () => {
    expect(weeksOf(twelve)).toBe(12);
    expect(headerLabel(twelve, addD(MON, 14))).toBe('Week 3 of 12');
    expect(headerLabel(twelve, addD(MON, 20))).toBe('Week 3 of 12');
    expect(headerLabel(twelve, addD(MON, -1))).toBe('Before week 1 of 12');
    expect(headerLabel(twelve, addD(MON, 83))).toBe('Week 12 of 12');
  });
  it('an end that is not a whole number of weeks (an exam on a Wednesday) counts days: "41 days to go"', () => {
    const exam: Dated = { kind: 'dated', start: '2026-12-08', end: '2027-03-03' };
    expect(headerLabel(exam, addD('2027-03-03', -41))).toBe('41 days to go');
    expect(headerLabel(exam, addD('2027-03-03', -1))).toBe('1 day to go');
    expect(headerLabel(exam, '2027-03-03')).toBe('Last day');
    expect(headerLabel(exam, '2026-12-01')).toBe('92 days to go');
  });
  it('a study goal counts down to the exam in study words', () => {
    const exam: Dated = { kind: 'dated', start: '2026-12-08', end: '2027-03-03' };
    expect(headerLabel(exam, '2026-12-01', 'study')).toBe('92 days to your exam');
    expect(headerLabel(exam, addD('2027-03-03', -1), 'study')).toBe('1 day to your exam');
    expect(headerLabel(exam, '2027-03-03', 'study')).toBe('Exam day');
    const g: Goals = { ...defaultGoals(), study: exam };
    expect(todayLabel(g, '2027-03-03')).toBe('Exam day');
  });
  it('nothing after the end: a finished goal is ongoing until something is chosen', () => {
    expect(headerLabel(twelve, addD(MON, 84))).toBeNull();
    expect(headerLabel(twelve, addD(MON, 400))).toBeNull();
  });
  it('Today uses training, then study, and says nothing when both are ongoing', () => {
    const g: Goals = { v: 1, training: { kind: 'ongoing' }, study: twelve, eating: { kind: 'ongoing' } };
    expect(todayLabel(g, addD(MON, 14))).toBe('Week 3 of 12');
    const both: Goals = { ...g, training: { kind: 'dated', start: MON, end: addD(MON, 27) } };
    expect(todayLabel(both, addD(MON, 14))).toBe('Week 3 of 4');
    expect(todayLabel(defaultGoals(), MON)).toBeNull();
  });
});

describe('phases and lighter weeks', () => {
  it('a new dated training goal gets the standard phases for its length', () => {
    const r = setDated(defaultGoals(), 'training', { start: MON, end: addD(MON, 26 * 7 - 1) }, MON);
    if (!r.ok) throw new Error(r.problem);
    const t = r.goals.training as Dated;
    expect(t.phases).toEqual({ settleIn: 2, lighter: [9, 18] });
    expect(phaseName(t, MON)).toBe('Settle in');
    expect(phaseName(t, addD(MON, 8 * 7))).toBe('Lighter week');
    expect(lighterDue(t, addD(MON, 8 * 7 + 3))).toBe(true);
    expect(phaseName(t, addD(MON, 9 * 7))).toBe('Block 2');
  });
  it('up to 26 weeks, the standard phases are the app’s own plan shape', () => {
    for (let w = 4; w <= 26; w++)
      expect(standardPhases(w)).toEqual({ settleIn: shapeFor(w).settleIn, lighter: shapeFor(w).lighter });
  });
  it('longer goals get a lighter week every 6 to 8 weeks', () => {
    expect(standardPhases(52)).toEqual({ settleIn: 2, lighter: [8, 16, 24, 32, 40, 48] });
    for (let w = 4; w <= 104; w++) {
      const { lighter } = standardPhases(w),
        marks = [0, ...lighter];
      // Weeks of training between lighter weeks (and after the last, before the end) never run past 8.
      for (let k = 1; k < marks.length; k++) expect((marks[k] ?? 0) - (marks[k - 1] ?? 0) - 1).toBeLessThanOrEqual(8);
      expect(w - (marks[marks.length - 1] ?? 0)).toBeLessThanOrEqual(8 + (w <= 26 ? 1 : 0));
    }
    const r = setDated(defaultGoals(), 'training', { start: MON, end: addD(MON, 52 * 7 - 1) }, MON);
    if (!r.ok) throw new Error(r.problem);
    const t = r.goals.training as Dated;
    expect(phaseName(t, addD(MON, 7 * 7))).toBe('Lighter week');
    expect(phaseName(t, addD(MON, 30 * 7))).toBe('Block 4');
    // Blocks past the third alternate the app's two exercise sets (blocks 1 and 3, then 2), so blk stays 1 to 3.
    expect(phaseOn(t, addD(MON, 30 * 7))?.blk).toBe(2);
    expect(phaseOn(t, addD(MON, 34 * 7))?.blk).toBe(3);
    expect(phaseOn(t, addD(MON, 50 * 7))?.blk).toBe(3);
  });
  it('a dated study goal gets a revision run-up at the end', () => {
    expect(studyPhases(12)).toEqual({ settleIn: 0, lighter: [], revision: 3 });
    expect(studyPhases(4)).toEqual({ settleIn: 0, lighter: [], revision: 1 });
    expect(studyPhases(10)).toEqual({ settleIn: 0, lighter: [], revision: 2 });
    expect(studyPhases(40)).toEqual({ settleIn: 0, lighter: [], revision: 4 });
    const r = setDated(defaultGoals(), 'study', { start: MON, end: addD(MON, 83) }, MON);
    if (!r.ok) throw new Error(r.problem);
    expect(phaseName(r.goals.study, addD(MON, 8 * 7), 'study')).toBe('Study weeks');
    expect(phaseName(r.goals.study, addD(MON, 9 * 7), 'study')).toBe('Revision');
    expect(phaseOn(r.goals.study, addD(MON, 8 * 7), 'study')?.name).not.toMatch(/Block/);
    expect(lighterDue(r.goals.study, addD(MON, 9 * 7))).toBe(false);
  });
  it('phases can be left out: no phase, no lighter week, the header still counts', () => {
    const r = setDated(defaultGoals(), 'training', { start: MON, end: addD(MON, 55), phases: 'none' }, MON);
    if (!r.ok) throw new Error(r.problem);
    expect(r.goals.training).toEqual({ kind: 'dated', start: MON, end: addD(MON, 55), set: MON });
    expect(phaseOn(r.goals.training, addD(MON, 20))).toBeNull();
    expect(phaseName(r.goals.training, addD(MON, 20))).toBe('');
    expect(headerLabel(r.goals.training, addD(MON, 20))).toBe('Week 3 of 8');
  });
});

describe('the end of a dated goal', () => {
  const g: Goals = {
    v: 1,
    training: { kind: 'dated', start: MON, end: addD(MON, 27), phases: { settleIn: 1, lighter: [] } },
    study: { kind: 'ongoing' },
    eating: { kind: 'ongoing' },
  };
  const after = addD(MON, 30);
  it('running, then finished with three choices; carrying on ongoing is the default', () => {
    expect(endState(g.training, addD(MON, -2))).toEqual({ state: 'upcoming', starts: MON });
    expect(endState(g.training, addD(MON, 27))).toEqual({ state: 'running', daysLeft: 0 });
    const e = endState(g.training, after);
    expect(e).toEqual({
      state: 'finished',
      ended: addD(MON, 27),
      title: 'Block finished, nice work',
      choices: ['again', 'new', 'ongoing'],
      default: 'ongoing',
      offer: true,
    });
    expect(endState(g.training, addD(MON, 27 + FINISH_OFFER_DAYS))).toMatchObject({ offer: true });
    expect(endState(g.training, addD(MON, 28 + FINISH_OFFER_DAYS))).toMatchObject({ offer: false });
    expect(endState(g.study, after)).toEqual({ state: 'ongoing' });
  });
  it('if nothing is chosen, it is ongoing: no header, no phase, and the dates are kept', () => {
    expect(effective(g.training, after)).toEqual({ kind: 'ongoing', was: g.training });
    expect(effective(g.training, addD(MON, 27))).toBe(g.training);
    expect(phaseOn(effective(g.training, after), after)).toBeNull();
  });
  it('run again: the same length and phases from this week', () => {
    const r = finishWith(freeze(structuredClone(g)), 'training', 'again', '2026-12-17');
    if (!r.ok) throw new Error(r.problem);
    expect(r.goals.training).toEqual({
      kind: 'dated',
      start: '2026-12-14',
      end: '2027-01-10',
      set: '2026-12-17',
      phases: { settleIn: 1, lighter: [] },
    });
    expect(r.undo).toEqual(g);
  });
  it('run again on a goal that ended mid-week keeps its length in days from today', () => {
    const exam: Goals = { ...g, study: { kind: 'dated', start: '2026-11-18', end: '2026-12-02' } };
    const r = finishWith(exam, 'study', 'again', '2026-12-09');
    if (!r.ok) throw new Error(r.problem);
    expect(r.goals.study).toEqual({ kind: 'dated', start: '2026-12-09', end: '2026-12-23', set: '2026-12-09' });
  });
  it('carry on ongoing keeps the dates, so switching back restores them', () => {
    const r = finishWith(g, 'training', 'ongoing', after);
    if (!r.ok) throw new Error(r.problem);
    expect(r.goals.training).toEqual({ kind: 'ongoing', was: { ...g.training, stopped: after } });
  });
  it('pick new is the chooser: setDated or setOngoing from there', () => {
    const r = finishWith(g, 'training', 'new', after);
    expect(r).toMatchObject({ ok: false, reason: 'pick-new' });
  });
  it('choices are refused before the end', () => {
    expect(finishWith(g, 'training', 'again', addD(MON, 3))).toMatchObject({ ok: false, reason: 'not-finished' });
    expect(finishWith(g, 'study', 'ongoing', after)).toMatchObject({ ok: false, reason: 'not-finished' });
  });
});

describe('the finished card: once on Today, then in Train or Study, for a fortnight', () => {
  const g: Goals = {
    v: 1,
    training: { kind: 'dated', start: MON, end: addD(MON, 27), phases: { settleIn: 1, lighter: [] } },
    study: { kind: 'dated', start: MON, end: addD(MON, 30) },
    eating: { kind: 'ongoing' },
  };
  const after = addD(MON, 32);
  it('shows on Today until it has been shown there on an earlier day', () => {
    const card = finishCard(g, 'training', after, 'today');
    expect(card).toEqual({
      area: 'training',
      title: 'Block finished, nice work',
      choices: ['again', 'new', 'ongoing'],
      notNow: 'ongoing',
    });
    const seen = markShown(freeze(structuredClone(g)), 'training', after);
    if (!seen.ok) throw new Error(seen.problem);
    expect(seen.undo).toEqual(g);
    // The same day it can show again (the screen redraws); from the next day, not on Today.
    expect(finishCard(seen.goals, 'training', after, 'today')).not.toBeNull();
    expect(finishCard(seen.goals, 'training', addD(after, 1), 'today')).toBeNull();
    // Still in Train for the rest of the fortnight, then nowhere.
    expect(finishCard(seen.goals, 'training', addD(after, 1), 'train')).not.toBeNull();
    expect(finishCard(seen.goals, 'training', addD(MON, 27 + FINISH_OFFER_DAYS), 'train')).not.toBeNull();
    expect(finishCard(seen.goals, 'training', addD(MON, 28 + FINISH_OFFER_DAYS), 'train')).toBeNull();
    // Only in the area's own tab.
    expect(finishCard(seen.goals, 'training', addD(after, 1), 'study')).toBeNull();
  });
  it('a study goal waits out the quiet days, then asks "How did it go?" in Study, with no praise (ranked list 11)', () => {
    const end = g.study.kind === 'dated' ? g.study.end : '';
    for (let i = 1; i <= EXAM_QUIET_DAYS; i++) expect(finishCard(g, 'study', addD(end, i), 'study'), `${i}`).toBeNull();
    const day4 = addD(end, EXAM_QUIET_DAYS + 1);
    expect(finishCard(g, 'study', day4, 'study')).toMatchObject({
      title: 'How did it go?',
      choices: ['new', 'ongoing'],
    });
    expect(finishCard(g, 'study', day4, 'train')).toBeNull();
    expect(finishCard(g, 'study', addD(end, EXAM_QUIET_DAYS + FINISH_OFFER_DAYS), 'study')).not.toBeNull();
    expect(finishCard(g, 'study', addD(end, EXAM_QUIET_DAYS + FINISH_OFFER_DAYS + 1), 'study')).toBeNull();
    expect(endState(g.study, day4, 'study')).toMatchObject({ state: 'finished', title: 'How did it go?' });
  });
  it('"Not now" is carrying on ongoing: the card is gone everywhere', () => {
    const card = finishCard(g, 'training', after, 'train');
    if (!card) throw new Error('no card');
    const r = finishWith(g, 'training', card.notNow, after);
    if (!r.ok) throw new Error(r.problem);
    for (const where of ['today', 'train', 'study'] as const)
      expect(finishCard(r.goals, 'training', after, where)).toBeNull();
  });
  it('marking it shown before the end is refused, so it can’t hide the card', () => {
    expect(markShown(g, 'training', addD(MON, 10))).toMatchObject({ ok: false, reason: 'not-finished' });
    expect(markShown(g, 'training', addD(MON, 27))).toMatchObject({ ok: false, reason: 'not-finished' });
    expect(finishCard(g, 'training', after, 'today')).not.toBeNull();
  });
  it('a finished goal put away can’t be brought back as it was (the card would come back): new dates instead', () => {
    const on = finishWith(g, 'training', 'ongoing', after);
    if (!on.ok) throw new Error(on.problem);
    expect(setDated(on.goals, 'training', undefined, MON)).toMatchObject({ ok: false, reason: 'finished' });
    // One stopped before its end comes back exactly.
    const mid = setOngoing(g, 'training', addD(MON, 10));
    if (!mid.ok) throw new Error(mid.problem);
    const back = setDated(mid.goals, 'training', undefined, addD(MON, 12));
    if (!back.ok) throw new Error(back.problem);
    expect(back.goals.training).toEqual({ ...g.training, set: addD(MON, 12) });
    // Put away the day after its end: refused too.
    const late = setOngoing(g, 'training', addD(MON, 28));
    if (!late.ok) throw new Error(late.problem);
    expect(setDated(late.goals, 'training', undefined, addD(MON, 29))).toMatchObject({ reason: 'finished' });
    // Put away on its last day: it comes back.
    const last = setOngoing(g, 'training', addD(MON, 27));
    if (!last.ok) throw new Error(last.problem);
    expect(setDated(last.goals, 'training', undefined, addD(MON, 27)).ok).toBe(true);
  });
  it('the day shown on Today is stored and cleaned', () => {
    const seen = markShown(g, 'training', after);
    if (!seen.ok) throw new Error(seen.problem);
    expect((seen.goals.training as Dated).shown).toBe(after);
    expect(cleanGoals(JSON.parse(JSON.stringify(seen.goals)))).toEqual(seen.goals);
    const bad = cleanGoals({ ...seen.goals, training: { ...seen.goals.training, shown: 'soon' } });
    expect(bad?.training).toEqual(g.training);
  });
});

describe('migration: the one-off note for an old plan', () => {
  const old = (tweak: (c: Cfg) => void = () => {}): Cfg => {
    const c = defaultCfg();
    c.settings.start = MON;
    c.settings.weeks = 26;
    c.settings.exam = '';
    tweak(c);
    return c;
  };
  const today = addD(MON, 60);
  it('training still migrates to ongoing; the note asks kindly, once, while the old end is to come', () => {
    const g = fromLegacy(freeze(old()), today);
    expect(g.training).toEqual({ kind: 'ongoing' });
    expect(todayLabel(g, today)).toBeNull();
    expect(oldPlanNote(g, today, 'today')).toEqual({
      text: 'Your plan now carries on with no end date. Keep your old end date, Sunday 16 May?',
      keep: 'Keep my end date',
      no: 'No thanks',
      end: addD(MON, 26 * 7 - 1),
    });
    expect(oldPlanNote(g, addD(MON, 26 * 7), 'today')).toBeNull();
    // A plan that had already ended, or never had a start, gets no note.
    expect(fromLegacy(old(), addD(MON, 26 * 7)).oldPlan).toBeUndefined();
    expect(
      fromLegacy(
        old((c) => {
          c.settings.start = '';
        }),
        today,
      ).oldPlan,
    ).toBeUndefined();
  });
  it('"Keep my end date" is one tap: dated from the old start for the old length, with the old phases', () => {
    const g = fromLegacy(old(), today);
    const r = keepEndDate(freeze(structuredClone(g)), today);
    if (!r.ok) throw new Error(r.problem);
    expect(r.goals.training).toEqual({
      kind: 'dated',
      start: MON,
      end: addD(MON, 26 * 7 - 1),
      phases: { settleIn: 2, lighter: [9, 18] },
      set: today,
    });
    expect(headerLabel(r.goals.training, today)).toBe('Week 9 of 26');
    expect(r.goals.oldPlan).toBeUndefined();
    expect(oldPlanNote(r.goals, today, 'today')).toBeNull();
    expect(r.goals.study).toEqual(g.study);
    expect(r.undo).toEqual(g);
  });
  it('the note shows on Today once, then in Train only, until the old end', () => {
    const g = fromLegacy(old(), today);
    expect(oldPlanNote(g, today, 'today')).not.toBeNull();
    const seen = markNoteShown(freeze(structuredClone(g)), today);
    if (!seen.ok) throw new Error(seen.problem);
    expect(seen.undo).toEqual(g);
    expect(oldPlanNote(seen.goals, today, 'today')).not.toBeNull();
    expect(oldPlanNote(seen.goals, addD(today, 1), 'today')).toBeNull();
    expect(oldPlanNote(seen.goals, addD(today, 1), 'train')).not.toBeNull();
    expect(oldPlanNote(seen.goals, addD(MON, 26 * 7 - 1), 'train')).not.toBeNull();
    expect(oldPlanNote(seen.goals, addD(MON, 26 * 7), 'train')).toBeNull();
    // Marking again keeps the first day; the day survives storing.
    const again = markNoteShown(seen.goals, addD(today, 3));
    if (!again.ok) throw new Error(again.problem);
    expect(again.goals.oldPlan?.shown).toBe(today);
    expect(loadGoals(JSON.parse(JSON.stringify(saveGoals(seen.goals))), old(), today).goals).toEqual(seen.goals);
    expect(markNoteShown(defaultGoals(), today)).toMatchObject({ ok: false, reason: 'no-old-plan' });
  });
  it('the note gives the year when the old end is in another year', () => {
    const c = defaultCfg();
    c.settings.start = '2026-11-30';
    c.settings.weeks = 53;
    expect(oldPlanNote(fromLegacy(c, '2026-12-08'), '2026-12-08', 'today')?.text).toBe(
      'Your plan now carries on with no end date. Keep your old end date, Sunday 5 December 2027?',
    );
  });
  it('a plan on its last day still gets the note', () => {
    expect(fromLegacy(old(), addD(MON, 26 * 7 - 1)).oldPlan).toEqual({ start: MON, weeks: 26 });
  });
  it('"No thanks" keeps training ongoing and the note never comes back', () => {
    const g = fromLegacy(old(), today);
    const r = noThanks(freeze(structuredClone(g)));
    if (!r.ok) throw new Error(r.problem);
    expect(r.goals).toEqual({ ...defaultGoals(), migrated: today, legacy: { start: MON, weeks: 26 } });
    expect(oldPlanNote(r.goals, today, 'today')).toBeNull();
    expect(keepEndDate(r.goals, today)).toMatchObject({ ok: false, reason: 'no-old-plan' });
  });
  it('choosing training’s goal in Settings answers it too', () => {
    const g = fromLegacy(old(), today);
    const a = setOngoing(g, 'training', today);
    if (!a.ok) throw new Error(a.problem);
    expect(oldPlanNote(a.goals, today, 'today')).toBeNull();
    const b = setOngoing(g, 'study', today);
    if (!b.ok) throw new Error(b.problem);
    expect(oldPlanNote(b.goals, today, 'today')).not.toBeNull();
  });
  it('the note survives storing, and a broken one is dropped', () => {
    const g = fromLegacy(old(), today);
    expect(loadGoals(JSON.parse(JSON.stringify(saveGoals(g))), old(), today).goals).toEqual(g);
    for (const bad of [{ start: 'x', weeks: 26 }, { start: MON, weeks: 0 }, { start: MON, weeks: 500 }, 'yes'])
      expect(cleanGoals({ ...g, oldPlan: bad })?.oldPlan).toBeUndefined();
  });
  it('the old plan’s lighter weeks up to the migration date, as Mondays (to seed the coach)', () => {
    expect(legacyLighterWeeks(fromLegacy(old(), addD(MON, 20 * 7)))).toEqual([addD(MON, 56), addD(MON, 119)]);
    expect(legacyLighterWeeks(fromLegacy(old(), addD(MON, 60)))).toEqual([addD(MON, 56)]);
    expect(legacyLighterWeeks(fromLegacy(old(), addD(MON, 55)))).toEqual([]);
    expect(legacyLighterWeeks(defaultGoals())).toEqual([]);
    // Read from the goals, never the live settings: editing the length afterwards changes nothing.
    const g = fromLegacy(old(), addD(MON, 20 * 7));
    expect(legacyLighterWeeks(g)).toEqual([addD(MON, 56), addD(MON, 119)]);
    expect(g.legacy).toEqual({ start: MON, weeks: 26 });
  });
});

describe('migration: past days keep the old plan’s phases (the integrated reader)', () => {
  afterEach(() => vi.useRealTimers());
  /** plan.ts exFor, reading trainingPhase as the README tells the UI to. */
  const exForK = (goals: Goals, c: Cfg, key: string, d: string) => {
    const ph = trainingPhase(goals, d);
    return (c.workouts[key]?.items ?? [])
      .filter((e) => !e.blk || e.blk.includes(ph.blk))
      .map((e) => ({ ...e, sets: ph.light || examFortnight(d) != null ? Math.max(1, e.sets - 1) : e.sets }));
  };
  const tag = (c: Cfg): void => {
    const k = c.order[0] ?? '',
      items = c.workouts[k]?.items ?? [];
    if (items[0]) items[0].blk = [1, 3];
    if (items[1]) items[1].blk = [2];
    c.settings.start = MON;
    c.settings.weeks = 26;
    c.settings.exam = '';
  };
  it('every past day reads exactly what plan.ts shows today: phase, exercises, sets and the Logbook’s name', () => {
    useDocs({}, tag);
    // In the repo plan.ts exFor reads the goals itself, moved over on the app's today: make that this test's today.
    vi.useFakeTimers();
    vi.setSystemTime(new Date(`${addD(MON, 7 * 15 + 2)}T10:00:00`));
    const today = addD(MON, 7 * 15 + 2),
      c = structuredClone(cfg()),
      g = goalsOf(c, today);
    expect(g.migrated).toBe(today);
    let blocks2 = 0;
    for (let d = addD(MON, -21); d < today; d = addD(d, 1)) {
      expect(trainingPhase(g, d), d).toEqual(phase(weekNo(d)));
      for (const k of c.order) expect(exForK(g, c, k, d), `${k} ${d}`).toEqual(exFor(k, d));
      const name = phase(weekNo(d)).name;
      expect(logPhaseName(g, d)).toBe(name.startsWith('Starts') ? LOG_NO_PHASE : name);
      if (name === 'Block 2') blocks2++;
    }
    expect(blocks2).toBeGreaterThan(30);
    // Stored, and read on a later day: the past is still the same.
    const later = addD(today, 40),
      kept = loadGoals(JSON.parse(JSON.stringify(saveGoals(g))), c, later);
    expect(kept.stored).toBe(true);
    for (let d = MON; d < today; d = addD(d, 1)) expect(trainingPhase(kept.goals, d)).toEqual(phase(weekNo(d)));
    // From the migration on, the plan is ongoing: block 1's exercises only (never both variants), no lighter weeks.
    for (let d = today; d < later; d = addD(d, 1)) {
      expect(trainingPhase(g, d)).toEqual(NO_PHASE);
      const k = c.order[0] ?? '',
        ids = exForK(g, c, k, d).map((e) => e.id),
        items = c.workouts[k]?.items ?? [];
      expect(ids).toContain(items[0]?.id);
      expect(ids).not.toContain(items[1]?.id);
      expect(logPhaseName(g, d)).toBe(LOG_NO_PHASE);
    }
  });
  it('a goal stopped or finished keeps its phases on the days it ran, and none after', () => {
    const d: Dated = { kind: 'dated', start: MON, end: addD(MON, 83), phases: { settleIn: 2, lighter: [6] } };
    const goals: Goals = { ...defaultGoals(), training: d };
    const stop = addD(MON, 45);
    const r = setOngoing(goals, 'training', stop);
    if (!r.ok) throw new Error(r.problem);
    expect(trainingPhase(r.goals, addD(MON, 36))).toEqual(phaseOn(d, addD(MON, 36)));
    expect(trainingPhase(r.goals, addD(MON, 36)).light).toBe(true);
    expect(trainingPhase(r.goals, stop)).toEqual(NO_PHASE);
    const f = finishWith(goals, 'training', 'ongoing', addD(MON, 90));
    if (!f.ok) throw new Error(f.problem);
    expect(trainingPhase(f.goals, addD(MON, 60))).toEqual(phaseOn(d, addD(MON, 60)));
    expect(trainingPhase(f.goals, addD(MON, 84))).toEqual(NO_PHASE);
    // A new plan has no migration date: nothing legacy, ever.
    expect(trainingPhase(defaultGoals(), addD(MON, -400))).toEqual(NO_PHASE);
  });
  it('Phase J names no odd fresh page on the first Monday after the migration', () => {
    useDocs({}, tag);
    const c = structuredClone(cfg()),
      g = goalsOf(c, addD(MON, 7 * 10 + 3));
    for (let t = addD(MON, 7 * 11); t < addD(MON, 7 * 30); t = addD(t, 7)) {
      const src = {
        today: t,
        allDays: () => [],
        dayCounts: () => ({ done: 0 }),
        phaseName: (x: string) => logPhaseName(g, x),
      };
      expect(freshStart(src as unknown as LogSource)).toBeNull();
    }
  });
});

describe('the past never changes', () => {
  it('migrated days read the start and length stored at the migration, not the live settings', () => {
    const c = defaultCfg();
    c.settings.start = MON;
    c.settings.weeks = 26;
    const g = fromLegacy(c, addD(MON, 7 * 12));
    const week9 = addD(MON, 7 * 8);
    expect(trainingPhase(g, week9)).toMatchObject({ name: 'Lighter week', light: true });
    // Settings edited afterwards (say the length to 12): stored goals, read again, say the same.
    const edited = structuredClone(c);
    edited.settings.weeks = 12;
    edited.settings.start = addD(MON, 21);
    const again = loadGoals(JSON.parse(JSON.stringify(saveGoals(g))), edited, addD(MON, 7 * 13)).goals;
    expect(trainingPhase(again, week9)).toMatchObject({ name: 'Lighter week', light: true });
    expect(logPhaseName(again, week9)).toBe('Lighter week');
    expect(legacyLighterWeeks(again)).toEqual([addD(MON, 56)]);
  });
  it('a dated goal set with a start in the past leaves the days before it was set as they were', () => {
    const today = addD(MON, 70);
    expect(trainingPhase(defaultGoals(), addD(MON, 40))).toEqual(NO_PHASE);
    const r = setDated(defaultGoals(), 'training', { start: MON, end: addD(MON, 7 * 12 - 1) }, today);
    if (!r.ok) throw new Error(r.problem);
    expect((r.goals.training as Dated).set).toBe(today);
    expect(trainingPhase(r.goals, addD(MON, 40))).toEqual(NO_PHASE);
    expect(logPhaseName(r.goals, addD(MON, 42))).toBe(LOG_NO_PHASE);
    expect(trainingPhase(r.goals, today)).toEqual(phaseOn(r.goals.training, today));
    // The same goal replaced later: its days stay with it.
    const next = setDated(r.goals, 'training', { start: addD(MON, 77), end: addD(MON, 7 * 20 - 1) }, addD(MON, 75));
    if (!next.ok) throw new Error(next.problem);
    expect(trainingPhase(next.goals, addD(MON, 72))).toEqual(phaseOn(r.goals.training, addD(MON, 72)));
    expect(trainingPhase(next.goals, addD(MON, 40))).toEqual(NO_PHASE);
  });
  it('every earlier goal is kept, however many: no cap ever drops a past day', () => {
    let g: Goals = defaultGoals();
    for (let k = 0; k < 25; k++) {
      const r = setDated(g, 'training', { start: addD(MON, k * 7), end: addD(MON, k * 7 + 27) }, addD(MON, k * 7));
      if (!r.ok) throw new Error(r.problem);
      g = r.goals;
    }
    expect(g.before?.training).toHaveLength(24);
    expect(g.before?.training?.[0]?.spans).toEqual([[MON, addD(MON, 7)]]);
    expect(trainingPhase(g, addD(MON, 3))).toMatchObject({ name: 'Settle in' });
    expect(cleanGoals(JSON.parse(JSON.stringify(g)))).toEqual(g);
    // A kept goal with no good span covers no days, so it is dropped.
    const bad = cleanGoals({
      ...g,
      before: { training: [{ kind: 'dated', start: MON, end: addD(MON, 27), spans: [[addD(MON, 9), MON]] }, 'x'] },
    });
    expect((bad as Goals).before).toBeUndefined();
  });
  it('fifty switches between ongoing and the same goal: one entry, and the first days keep their phase', () => {
    let today = MON;
    const r0 = setDated(defaultGoals(), 'training', { start: MON, end: addD(MON, 83) }, today);
    if (!r0.ok) throw new Error(r0.problem);
    let g = r0.goals;
    today = addD(today, 21);
    const day = addD(MON, 14),
      was = trainingPhase(g, day);
    expect(was.name).toBe('Block 1');
    for (let k = 0; k < 50; k++) {
      const r = k % 2 ? setDated(g, 'training', undefined, today) : setOngoing(g, 'training', today);
      if (!r.ok) throw new Error(String(k));
      g = r.goals;
      today = addD(today, 1);
    }
    expect(trainingPhase(g, day)).toEqual(was);
    expect(g.before?.training).toHaveLength(1);
    // Days it was away read no phase; days it was back read its phase.
    expect(trainingPhase(g, addD(MON, 21))).toEqual(NO_PHASE);
    expect(trainingPhase(g, addD(MON, 22))).toEqual(phaseOn(r0.goals.training, addD(MON, 22)));
  });
  it('a goal put away the day it was set, or set only after its end, keeps no entry', () => {
    const r = setDated(defaultGoals(), 'study', { start: MON, end: addD(MON, 27) }, addD(MON, 40));
    if (!r.ok) throw new Error(r.problem);
    const a = setOngoing(r.goals, 'study', addD(MON, 41));
    if (!a.ok) throw new Error(a.problem);
    expect(a.goals.before).toBeUndefined();
    const t = setDated(defaultGoals(), 'training', { start: MON, end: addD(MON, 27) }, MON);
    if (!t.ok) throw new Error(t.problem);
    const b = setOngoing(t.goals, 'training', MON);
    if (!b.ok) throw new Error(b.problem);
    expect(b.goals.before).toBeUndefined();
  });
  it('study keeps its own earlier goals: past labels and Logbook names stay after it is stopped or replaced', () => {
    const r = setDated(defaultGoals(), 'study', { start: MON, end: addD(MON, 83) }, MON);
    if (!r.ok) throw new Error(r.problem);
    const today = addD(MON, 70),
      d1 = addD(MON, 10),
      d2 = addD(MON, 66),
      names = [logPhaseName(r.goals, d1), logPhaseName(r.goals, d2)],
      labels = [todayLabel(r.goals, d1), todayLabel(r.goals, d2)];
    expect(names).toEqual(['Study weeks', 'Revision']);
    expect(labels).toEqual(['Week 2 of 12', 'Week 10 of 12']);
    const o = setOngoing(r.goals, 'study', today);
    const n = setDated(r.goals, 'study', { start: today, end: addD(today, 30) }, today);
    if (!o.ok || !n.ok) throw new Error('refused');
    for (const g of [o.goals, n.goals]) {
      expect([logPhaseName(g, d1), logPhaseName(g, d2)]).toEqual(names);
      expect([todayLabel(g, d1), todayLabel(g, d2)]).toEqual(labels);
      expect(areaLabel(g, 'study', d1)).toBe('Week 2 of 12');
    }
    expect(o.goals.before?.study?.[0]?.spans).toEqual([[MON, today]]);
    expect(o.goals.before?.training).toBeUndefined();
  });
  it('two goals with the same start but different ends are kept apart', () => {
    const a = setDated(defaultGoals(), 'training', { start: MON, end: addD(MON, 83), phases: 'none' }, MON);
    if (!a.ok) throw new Error(a.problem);
    const b = setDated(a.goals, 'training', { start: MON, end: addD(MON, 55), phases: 'none' }, addD(MON, 20));
    if (!b.ok) throw new Error(b.problem);
    const c = setOngoing(b.goals, 'training', addD(MON, 30));
    if (!c.ok) throw new Error(c.problem);
    expect(todayLabel(c.goals, addD(MON, 10))).toBe('Week 2 of 12');
    expect(todayLabel(c.goals, addD(MON, 25))).toBe('Week 4 of 8');
    expect(c.goals.before?.training).toHaveLength(2);
  });
  it('before the migration, the header reads as the old overline did, also past the old plan’s end', () => {
    const c = defaultCfg();
    c.settings.start = MON;
    c.settings.weeks = 4;
    const g = fromLegacy(c, addD(MON, 60));
    expect(todayLabel(g, addD(MON, 10))).toBe('Week 2 of 4');
    expect(todayLabel(g, addD(MON, 40))).toBe('Week 4 of 4');
    expect(todayLabel(g, addD(MON, 60))).toBeNull();
  });
  it('a stored study goal with no day set still has no phase before the migration', () => {
    const raw = {
      v: 1,
      training: { kind: 'ongoing' },
      study: { kind: 'dated', start: MON, end: addD(MON, 83), phases: { settleIn: 0, lighter: [], revision: 3 } },
      eating: { kind: 'ongoing' },
      migrated: addD(MON, 30),
    };
    const g = cleanGoals(raw) as Goals;
    expect(logPhaseName(g, addD(MON, 10))).toBe(LOG_NO_PHASE);
    expect(logPhaseName(g, addD(MON, 35))).toBe('Study weeks');
  });
  it('a goal stored with no day set, put away, keeps its past days after saving and loading', () => {
    // Goals stored before `set` existed have none: their span starts at '' ("always").
    const old: Goals = {
      ...defaultGoals(),
      training: { kind: 'dated', start: MON, end: addD(MON, 83), phases: { settleIn: 2, lighter: [4, 8] } },
    };
    const r = setOngoing(old, 'training', addD(MON, 40));
    if (!r.ok) throw new Error(r.problem);
    expect(r.goals.before?.training?.[0]?.spans).toEqual([['', addD(MON, 40)]]);
    const loaded = loadGoals(JSON.parse(JSON.stringify(saveGoals(r.goals))), defaultCfg(), addD(MON, 50)).goals;
    expect(loaded).toEqual(r.goals);
    expect(trainingPhase(loaded, addD(MON, 22))).toMatchObject({ name: 'Lighter week', light: true });
    expect(todayLabel(loaded, addD(MON, 22))).toBe('Week 4 of 12');
  });
  it('the header for a past day reads the training goal in place that day', () => {
    const r = setDated(defaultGoals(), 'training', { start: MON, end: addD(MON, 83) }, MON);
    if (!r.ok) throw new Error(r.problem);
    const o = setOngoing(r.goals, 'training', addD(MON, 30));
    if (!o.ok) throw new Error(o.problem);
    expect(todayLabel(o.goals, addD(MON, 15))).toBe('Week 3 of 12');
    expect(todayLabel(o.goals, addD(MON, 30))).toBeNull();
    expect(goalOn(o.goals, 'training', addD(MON, 15))?.start).toBe(MON);
    expect(goalOn(o.goals, 'training', addD(MON, 30))).toBeNull();
  });
});

describe('migration: a past exam is plain ongoing', () => {
  it('no dated study goal and no finished card for an exam already gone', () => {
    const c = defaultCfg();
    c.settings.start = MON;
    c.settings.exam = addD(MON, 30);
    const g = fromLegacy(c, addD(MON, 33));
    expect(g.study).toEqual({ kind: 'ongoing' });
    for (const where of ['today', 'train', 'study'] as const)
      expect(finishCard(g, 'study', addD(MON, 33), where)).toBeNull();
    // On the exam day itself it is still the exam's goal.
    expect(headerLabel(fromLegacy(c, addD(MON, 30)).study, addD(MON, 30), 'study')).toBe('Exam day');
  });
});

describe('switching between ongoing and dated loses nothing', () => {
  const dated: Dated = { kind: 'dated', start: MON, end: addD(MON, 83), phases: { settleIn: 2, lighter: [6] } };
  const g: Goals = { v: 1, training: dated, study: { kind: 'ongoing' }, eating: { kind: 'ongoing' } };
  it('dated → ongoing → dated gives back the same goal from today, and the days it ran keep their phases', () => {
    const a = setOngoing(freeze(structuredClone(g)), 'training', addD(MON, 20));
    if (!a.ok) throw new Error(a.problem);
    expect(a.goals.training).toEqual({ kind: 'ongoing', was: { ...dated, stopped: addD(MON, 20) } });
    expect(a.goals.before).toEqual({
      training: [{ kind: 'dated', start: MON, end: addD(MON, 83), phases: dated.phases, spans: [['', addD(MON, 20)]] }],
    });
    const b = setDated(a.goals, 'training', undefined, addD(MON, 30));
    if (!b.ok) throw new Error(b.problem);
    expect(b.goals.training).toEqual({ ...dated, set: addD(MON, 30) });
    // Before it stopped: its phases. While it was away: none. Back from today: its phases again.
    expect(trainingPhase(b.goals, addD(MON, 15))).toEqual(phaseOn(dated, addD(MON, 15)));
    expect(trainingPhase(b.goals, addD(MON, 25))).toEqual(NO_PHASE);
    expect(trainingPhase(b.goals, addD(MON, 30))).toEqual(phaseOn(dated, addD(MON, 30)));
  });
  it('the other areas are untouched', () => {
    const a = setOngoing(g, 'training', addD(MON, 20));
    if (!a.ok) throw new Error(a.problem);
    expect(a.goals.study).toEqual(g.study);
    expect(a.goals.eating).toEqual(g.eating);
  });
  it('dated with nothing to restore needs dates', () => {
    expect(setDated(defaultGoals(), 'training', undefined, MON)).toMatchObject({ ok: false, reason: 'bad-dates' });
  });
  it('every change gives an undo that puts back exactly what was there', () => {
    const a = setOngoing(g, 'training', addD(MON, 20));
    if (!a.ok) throw new Error(a.problem);
    expect(undoGoals(a.undo, MON, defaultCfg())).toEqual(g);
    // A legacy plan had no stored goals: undo removes them again, so the legacy reading comes back.
    const c = defaultCfg();
    c.settings.start = MON;
    const legacy = goalsOf(c, MON);
    const b = setOngoing(legacy, 'training', MON, false);
    if (!b.ok) throw new Error(b.problem);
    expect(b.undo).toBeNull();
    expect(undoGoals(b.undo, MON, c)).toEqual(legacy);
  });
  it('setting the same thing again is still a change with an undo (nothing is lost)', () => {
    const a = setOngoing(defaultGoals(), 'study', MON);
    if (!a.ok) throw new Error(a.problem);
    expect(a.goals).toEqual(defaultGoals());
    expect(a.undo).toEqual(defaultGoals());
  });
  it('inputs are never changed', () => {
    const frozen = freeze(structuredClone(g));
    expect(() => setOngoing(frozen, 'training', MON)).not.toThrow();
    expect(() => setDated(frozen, 'study', { start: MON, end: addD(MON, 30) }, MON)).not.toThrow();
    expect(() => finishWith(frozen, 'training', 'again', addD(MON, 100))).not.toThrow();
    expect(() => fromLegacy(freeze(defaultCfg()), MON)).not.toThrow();
    expect(frozen).toEqual(g);
  });
});

describe('eating is ongoing only, for now', () => {
  it('refuses a date for eating', () => {
    const r = setDated(defaultGoals(), 'eating', { start: MON, end: addD(MON, 30) }, MON);
    expect(r).toMatchObject({ ok: false, reason: 'eating-ongoing' });
  });
  it('a stored dated eating goal loads as ongoing', () => {
    const raw = {
      v: 1,
      training: { kind: 'ongoing' },
      study: { kind: 'ongoing' },
      eating: { kind: 'dated', start: MON, end: addD(MON, 30) },
    };
    expect(cleanGoals(raw)?.eating).toEqual({ kind: 'ongoing' });
  });
});

describe('bad dates are refused', () => {
  it.each([
    ['end before start', { start: MON, end: addD(MON, -1) }],
    ['not a date', { start: 'soon', end: addD(MON, 30) }],
    ['impossible date', { start: '2026-02-30', end: '2026-05-01' }],
    ['over two years', { start: MON, end: addD(MON, 7 * 105) }],
  ])('%s', (_, spec) => {
    expect(setDated(defaultGoals(), 'training', spec, MON)).toMatchObject({ ok: false, reason: 'bad-dates' });
  });
});

describe('fresh pages: phase starts, as Phase J’s fresh-start label words them', () => {
  it('the Mondays a new phase starts, with Phase J’s text', () => {
    const t: Dated = {
      kind: 'dated',
      start: MON,
      end: addD(MON, 26 * 7 - 1),
      phases: { settleIn: 2, lighter: [9, 18] },
    };
    expect(freshPages(t)).toEqual([
      { d: MON, text: 'New plan, fresh page' },
      { d: addD(MON, 14), text: 'New block, fresh page' },
      { d: addD(MON, 56), text: 'Lighter week, fresh page' },
      { d: addD(MON, 63), text: 'New block, fresh page' },
      { d: addD(MON, 119), text: 'Lighter week, fresh page' },
      { d: addD(MON, 126), text: 'New block, fresh page' },
    ]);
    for (const p of freshPages(t)) expect(dow(p.d)).toBe(1);
  });
  it('the words match Phase J’s mapping', () => {
    expect(freshText('Block 2')).toBe('New block, fresh page');
    expect(freshText('Settle in')).toBe('New plan, fresh page');
    expect(freshText('Lighter week')).toBe('Lighter week, fresh page');
    expect(freshText('Revision')).toBe('Revision, fresh page');
    expect(freshText('Plan complete')).toBeNull();
    expect(freshText('')).toBeNull();
  });
  it('the Logbook’s phase name is training’s, then study’s, and never changes for ongoing goals', () => {
    const g = defaultGoals();
    for (let d = MON; d < addD(MON, 60); d = addD(d, 1)) expect(logPhaseName(g, d)).toBe(LOG_NO_PHASE);
    const r = setDated(g, 'study', { start: MON, end: addD(MON, 83) }, MON);
    if (!r.ok) throw new Error(r.problem);
    expect(logPhaseName(r.goals, addD(MON, 63))).toBe('Revision');
    expect(logPhaseName(r.goals, addD(MON, 7))).toBe('Study weeks');
  });
  it('Phase J’s freshStart gives the same labels from logPhaseName', () => {
    const t: Dated = {
      kind: 'dated',
      start: MON,
      end: addD(MON, 26 * 7 - 1),
      phases: { settleIn: 2, lighter: [9, 18] },
    };
    const goals: Goals = { v: 1, training: t, study: { kind: 'ongoing' }, eating: { kind: 'ongoing' } };
    const pages = new Map(freshPages(t).map((p) => [p.d, p.text]));
    for (let d = wkStart(addD(MON, -14)); d <= addD(t.end, 14); d = addD(d, 7)) {
      const src = {
        today: d,
        allDays: () => [],
        dayCounts: () => ({ done: 0 }),
        phaseName: (x: string) => logPhaseName(goals, x),
      };
      expect(freshStart(src as unknown as LogSource)?.text ?? null).toBe(pages.get(d) ?? null);
    }
    const ongoing = defaultGoals();
    const src = {
      today: MON,
      allDays: () => [],
      dayCounts: () => ({ done: 0 }),
      phaseName: (x: string) => logPhaseName(ongoing, x),
    };
    expect(freshStart(src as unknown as LogSource)).toBeNull();
  });
});

describe('storing goals: versioned and junk-tolerant', () => {
  const c = defaultCfg();
  c.settings.start = MON;
  it('junk or nothing stored reads as the legacy goals, and can be saved', () => {
    for (const raw of [undefined, null, 3, 'x', [], {}, { v: 1 }]) {
      const r = loadGoals(raw, c, MON);
      expect(r.readOnly).toBe(false);
      expect(r.goals.eating).toEqual({ kind: 'ongoing' });
    }
    expect(loadGoals(undefined, c, MON)).toEqual({ goals: fromLegacy(c, MON), stored: false, readOnly: false });
  });
  it('a newer version is read as the legacy goals but marked read-only: never save over it', () => {
    const r = loadGoals({ v: 2, anything: true }, c, MON);
    expect(r.readOnly).toBe(true);
    expect(r.goals).toEqual(fromLegacy(c, MON));
    // Any version but 1 is unknown: read-only too.
    for (const v of ['2', 'one', null, 1.5]) expect(loadGoals({ v }, c, MON).readOnly).toBe(true);
  });
  it('validators keep another version exactly as it is, never downgraded', () => {
    const newer = { v: 2, training: { kind: 'x' }, future: [1, 2] };
    expect(cleanGoals(newer)).toBe(newer);
    expect(cleanGoals({ v: '2' })).toEqual({ v: '2' });
  });
  it('bad parts are cleaned one area at a time', () => {
    const raw = {
      v: 1,
      training: { kind: 'dated', start: MON, end: 'later', phases: { settleIn: 2, lighter: [9] } },
      study: {
        kind: 'dated',
        start: MON,
        end: addD(MON, 83),
        phases: { settleIn: -4, lighter: ['x', 3, 3, 99], revision: 2 },
      },
      eating: 'ongoing',
    };
    const g = cleanGoals(raw);
    expect(g?.training).toEqual({ kind: 'ongoing' });
    expect(g?.study).toEqual({
      kind: 'dated',
      start: MON,
      end: addD(MON, 83),
      phases: { settleIn: 0, lighter: [3], revision: 2 },
    });
    expect(g?.eating).toEqual({ kind: 'ongoing' });
  });
  it('an ongoing goal keeps a valid "was", and drops a broken one', () => {
    const was = { kind: 'dated', start: MON, end: addD(MON, 27) };
    expect(cleanGoals({ v: 1, training: { kind: 'ongoing', was } })?.training).toEqual({ kind: 'ongoing', was });
    expect(cleanGoals({ v: 1, training: { kind: 'ongoing', was: { kind: 'dated' } } })?.training).toEqual({
      kind: 'ongoing',
    });
  });
  it('save then load round-trips', () => {
    const r = setDated(defaultGoals(), 'study', { start: MON, end: '2027-03-03' }, MON);
    if (!r.ok) throw new Error(r.problem);
    expect(loadGoals(JSON.parse(JSON.stringify(saveGoals(r.goals))), c, MON)).toEqual({
      goals: r.goals,
      stored: true,
      readOnly: false,
    });
  });
});
