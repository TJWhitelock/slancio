// Ranked list 1 (17 Dec): easing training before an exam is an offer, never applied by itself, and an eased week adds
// nothing to study from the week of 21 Dec 2026 (weeks before read as they did). Made-up plans only.
import { beforeEach, describe, expect, it } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { storedCoach } from '../../src/app/lib/coaching.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { runUndo } from '../../src/app/lib/ui.ts';
import { FREED_STUDY_UNTIL } from '../../src/app/lib/dated.ts';
import { freedGym, freedStudy, taperWeek, weekStats } from '../../src/app/lib/plan.ts';
import { planWeekTargets } from '../../src/app/lib/studyplans.ts';
import { OFFER_FROM_DAYS, taperKey, taperOffer } from '../../src/app/lib/taperoffer.ts';
import { addD } from '../../src/shared/model/dates.ts';
import type { StudyPlan } from '../../src/shared/model/studyplans.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

const plan = (id: string, name: string, exams: { id: string; name: string; date: string }[]): StudyPlan => ({
  id,
  name,
  shade: 0,
  target: 'weekly',
  week: 300,
  days: [0, 0, 0, 0, 0, 0, 0],
  exams,
});
/** A plan with study plans and their exams, training tracked unless told otherwise. */
function useWithPlans(plans: StudyPlan[], tweak: (c: Cfg) => void = () => {}): void {
  useDocs({}, (c) => {
    c.settings.studyPlans = plans;
    c.settings.studyMin = 5;
    c.settings.exam = plans.flatMap((p) => p.exams.map((e) => e.date)).sort()[0] ?? '';
    c.settings.lifts = 3;
    tweak(c);
  });
}

describe('an eased week adds nothing to study, from the week of 21 Dec 2026', () => {
  const gyms = (c: Cfg) => {
    c.settings.taper = true;
    c.schedule[3] = [{ id: 'g2', s: '18:00', e: '19:00', label: 'Gym session', kind: 'gym' }];
    c.schedule[5] = [{ id: 'g3', s: '18:00', e: '19:00', label: 'Gym session', kind: 'gym' }];
  };
  it('still drops a gym session, but the week’s study target stays as it was, and no plan gets the time', () => {
    const mon = FREED_STUDY_UNTIL;
    useWithPlans([plan('p1', 'Maths', [{ id: 'e1', name: '', date: addD(mon, 11) }])], (c) => {
      c.settings.start = mon;
      gyms(c);
    });
    expect(taperWeek(mon)).toBe(true);
    expect(freedGym(mon)).toBeGreaterThan(0);
    expect(freedStudy(mon)).toBe(0);
    expect(weekStats(mon).liftTarget).toBe(2);
    expect(weekStats(mon).studyTarget).toBe(5);
    expect(planWeekTargets(mon)).toEqual({ p1: 300 });
  });
  it('a week before then reads as it always did: the freed hour went to study', () => {
    useWithPlans([plan('p1', 'Maths', [{ id: 'e1', name: '', date: addD(MON, 11) }])], gyms);
    expect(MON < FREED_STUDY_UNTIL).toBe(true);
    expect(freedStudy(MON)).toBe(freedGym(MON));
    expect(weekStats(MON).studyTarget).toBe(6);
  });
});

describe('the question on Study', () => {
  const far = addD(MON, 40),
    near = addD(MON, 20);
  beforeEach(() =>
    useWithPlans([
      plan('p1', 'Maths', [{ id: 'e1', name: '', date: far }]),
      plan('p2', 'Law', [{ id: 'e2', name: 'Part A', date: near }]),
    ]),
  );
  it('asks about the nearest exam not yet answered, by its name', () => {
    expect(taperOffer(MON)).toEqual({
      key: taperKey('p2', 'e2'),
      date: near,
      label: 'Part A',
      days: 20,
      on: true,
      many: true,
    });
  });
  it('is not asked while training isn’t tracked', () => {
    useWithPlans([plan('p1', 'Maths', [{ id: 'e1', name: '', date: far }])], (c) => {
      c.settings.track.train = false;
    });
    expect(taperOffer(MON)).toBeNull();
  });
  it(`is not asked for an exam under ${OFFER_FROM_DAYS} days away, or gone by`, () => {
    useWithPlans([plan('p1', 'Maths', [{ id: 'e1', name: '', date: addD(MON, OFFER_FROM_DAYS - 1) }])]);
    expect(taperOffer(MON)).toBeNull();
    useWithPlans([plan('p1', 'Maths', [{ id: 'e1', name: '', date: addD(MON, OFFER_FROM_DAYS) }])]);
    expect(taperOffer(MON)?.days).toBe(OFFER_FROM_DAYS);
    useWithPlans([plan('p1', 'Maths', [{ id: 'e1', name: '', date: addD(MON, -1) }])]);
    expect(taperOffer(MON)).toBeNull();
  });
  it('says when easing is already on, from before it was an offer', () => {
    expect(taperOffer(MON)?.on).toBe(true);
    useWithPlans([plan('p1', 'Maths', [{ id: 'e1', name: '', date: far }])], (c) => {
      c.settings.taper = false;
    });
    expect(taperOffer(MON)).toMatchObject({ on: false, many: false });
  });
  it('Keep as it is: easing off, kept for that exam on every phone, then the next exam is asked', () => {
    const o = taperOffer(MON);
    if (!o) throw new Error('no offer');
    A.answerTaper(o, false);
    expect(cfg().settings.taper).toBe(false);
    expect(storedCoach().store.dismissed[o.key]).toBe(near);
    // The change counts from today (the plan's history), so asked as of that earlier Monday it still reads as on.
    expect(taperOffer(MON)).toMatchObject({ key: taperKey('p1', 'e1') });
  });
  it('Ease: easing on, and asked no more for that exam', () => {
    useWithPlans([plan('p1', 'Maths', [{ id: 'e1', name: '', date: far }])], (c) => {
      c.settings.taper = false;
    });
    const o = taperOffer(MON);
    if (!o) throw new Error('no offer');
    A.answerTaper(o, true);
    expect(cfg().settings.taper).toBe(true);
    expect(taperOffer(MON)).toBeNull();
  });
  it('Undo puts back both the switch and the question', () => {
    const o = taperOffer(MON);
    if (!o) throw new Error('no offer');
    A.answerTaper(o, false);
    expect(cfg().settings.taper).toBe(false);
    runUndo();
    expect(cfg().settings.taper).toBe(true);
    expect(storedCoach().store.dismissed[o.key]).toBeUndefined();
    expect(taperOffer(MON)?.key).toBe(o.key);
  });
  it('keeps each exam’s answer apart: answering one leaves the other still to ask', () => {
    const a = taperOffer(MON);
    if (!a) throw new Error('no offer');
    A.answerTaper(a, true);
    const b = taperOffer(MON);
    expect(b?.key).toBe(taperKey('p1', 'e1'));
    expect(storedCoach().store.dismissed[taperKey('p1', 'e1')]).toBeUndefined();
  });
  it('changes nothing when the coach’s store was saved by a newer app', () => {
    useWithPlans([plan('p1', 'Maths', [{ id: 'e1', name: '', date: far }])], (c) => {
      c.settings.taper = false;
      c.coach = { v: 2, dismissed: {} };
    });
    const o = taperOffer(MON);
    if (!o) throw new Error('no offer');
    A.answerTaper(o, true);
    expect(cfg().settings.taper).toBe(false);
    expect(taperOffer(MON)?.key).toBe(o.key);
  });
  it('asks again when the exam moves to another date', () => {
    useWithPlans([plan('p1', 'Maths', [{ id: 'e1', name: '', date: far }])]);
    const o = taperOffer(MON);
    if (!o) throw new Error('no offer');
    A.answerTaper(o, true);
    expect(taperOffer(MON)).toBeNull();
    const p = cfg().settings.studyPlans?.[0];
    if (!p?.exams[0]) throw new Error('no plan');
    p.exams[0].date = addD(far, 7);
    expect(taperOffer(MON)).toMatchObject({ key: o.key, date: addD(far, 7) });
  });
});
