// Ranked list 7 (17 Dec, the study research): pause a study plan. From the day it's paused: no target, pace or
// reminders, and none of its study proposed; its exams, history and study logged are kept, and days gone by read as
// they did. Made-up data only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import * as S from '../../src/app/lib/changes/study.ts';
import { blocksFor, planOn, weekStats } from '../../src/app/lib/dated.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import * as P from '../../src/app/lib/studyplans.ts';
import { planCards } from '../../src/app/lib/studyview.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import { MON, useDocs } from '../fixtures.ts';

const D = (n: number): string => addD(MON, n);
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
/** Two plans from Monday: the first (the fixture's study block, 19:30 Mondays) weekly at 5 h, and Spanish daily. */
function useTwoPlans(): { first: string; spanish: string } {
  useDocs();
  const first = P.studyPlans()[0]?.id ?? '';
  S.editPlan(first, { target: 'weekly', week: 300 }, MON);
  const r = S.addPlan({ name: 'Spanish', target: 'daily', days: 30 }, MON);
  return { first, spanish: r.id ?? '' };
}

describe('pausing a study plan', () => {
  it('takes its minutes out of the week’s target from the day it’s paused, and gives it no share', () => {
    const { spanish } = useTwoPlans();
    const before = cfg().settings.studyMin;
    setNow(D(7));
    expect(S.setPaused(spanish, true, D(7)).ok).toBe(true);
    expect(cfg().settings.pausedPlans).toEqual([spanish]);
    expect(cfg().settings.studyMin).toBeCloseTo(before - 3.5, 2);
    expect(P.planWeekTargets(D(7))[spanish]).toBe(0);
    expect(P.planDayTarget(P.studyPlans()[1] as never, D(8))).toBe(0);
    // The week gone by reads as it did.
    expect(planOn(D(6)).settings.pausedPlans ?? []).toEqual([]);
    expect(P.planWeekTargets(D(0))[spanish] ?? 0).toBeGreaterThan(0);
    expect(weekStats(D(0)).studyTarget).toBeGreaterThan(weekStats(D(7)).studyTarget);
  });
  it('proposes none of its study, unless a block was already ticked', () => {
    const { first } = useTwoPlans();
    const study = (d: string): number => blocksFor(d).base.filter((b) => b.kind === 'study').length;
    expect(study(D(7))).toBe(1);
    setNow(D(7));
    S.setPaused(first, true, D(7));
    expect(study(D(7))).toBe(0);
    expect(study(D(0))).toBe(1);
  });
  it('says Paused on Study, with no target or pace, and picks up again', () => {
    const { spanish } = useTwoPlans();
    setNow(D(7));
    A.pauseStudyPlan(spanish, true);
    const card = planCards('12:00', D(7)).find((c) => c.plan.id === spanish);
    expect(card?.paused).toBe(true);
    expect(card?.line).toBe('Paused');
    expect(card?.progress).toBeNull();
    A.pauseStudyPlan(spanish, false);
    expect(cfg().settings.pausedPlans).toBeUndefined();
    expect(planCards('12:00', D(7)).find((c) => c.plan.id === spanish)?.paused).toBe(false);
  });
  it('is no longer paused once removed, and only stored plans can be paused', () => {
    const { spanish } = useTwoPlans();
    setNow(D(7));
    S.setPaused(spanish, true, D(7));
    S.removePlan(spanish, D(7));
    expect(cfg().settings.pausedPlans).toBeUndefined();
    const c = defaultCfg();
    c.settings.pausedPlans = ['nope'];
    expect(cleanCfg(c).settings.pausedPlans).toBeUndefined();
  });
});

describe('pause review fixes', () => {
  it('leaves study added to the day for a paused plan off it too, unless done', async () => {
    const { first } = useTwoPlans();
    const { putDay, readDay } = await import('../../src/app/lib/docs.ts');
    putDay(D(8), {
      ...readDay(D(8)),
      extra: [
        { id: 'x1', s: '10:00', e: '11:00', label: 'Study', kind: 'study', p: first, mins: 60 },
        { id: 'x2', s: '12:00', e: '13:00', label: 'Study', kind: 'study', p: first, done: true, mins: 60 },
      ],
    });
    setNow(D(7));
    S.setPaused(first, true, D(7));
    expect(blocksFor(D(8)).extra.map((x) => x.id)).toEqual(['x2']);
  });
});

describe('a paused plan’s exam eases nothing (owner, 18 Dec)', () => {
  it('leaves its exam out of the easing, while the exam is kept', async () => {
    const { examDatesOn } = await import('../../src/app/lib/dated.ts');
    const { examFortnight } = await import('../../src/app/lib/plan.ts');
    const { spanish } = useTwoPlans();
    const exam = D(17);
    S.saveExam(spanish, 'Oral', exam, undefined, MON);
    setNow(D(7));
    S.setPaused(cfg().settings.studyPlans?.find((p) => p.id !== spanish)?.id ?? '', false, D(7));
    cfg().settings.taper = true;
    expect(examDatesOn(D(8))).toContain(exam);
    expect(examFortnight(D(8))).toBe(9);
    S.setPaused(spanish, true, D(7));
    expect(examDatesOn(D(8))).not.toContain(exam);
    expect(examFortnight(D(8))).toBeNull();
    // Still an exam of the plan.
    expect(
      P.studyPlans()
        .find((p) => p.id === spanish)
        ?.exams.map((e) => e.date),
    ).toEqual([exam]);
  });
});
