// Phase K integration: what the app keeps (validate.ts, shared with the Worker), the one-off move to goals, the plan
// readers that now read the goals (phases, the overline), target() no longer raising weights by itself, the coach's
// cards accepted through Phase I's history with Undo, and goal changes that never change a past day.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  acceptCard,
  changeGoals,
  dismissCard,
  followExam,
  keepEndDate,
  markShownToday,
  migrateGoals,
  noThanks,
  READ_ONLY,
  restoreDated,
  setOngoing,
  setStudyExam,
  setTrainingWeeks,
  applySplit,
} from '../../src/app/lib/changes/goals.ts';
import { coachCards, coachStore, goalLabel, goals, goalsState, phaseOn } from '../../src/app/lib/coaching.ts';
import { cfg, putPlan } from '../../src/app/lib/docs.ts';
import { exFor, setVals, target, weekStats } from '../../src/app/lib/plan.ts';
import { versionOn } from '../../src/app/lib/history.ts';
import { oldPlanNote, standardPhases, trainingPhase, type Goals } from '../../src/app/lib/goals.ts';
import { emptyStore } from '../../src/app/lib/coach.ts';
import { profileText, restoreFrom } from '../../src/app/lib/changes/files.ts';
import { mergePlan } from '../../src/shared/model/merge.ts';
import { addD, clone } from '../../src/shared/model/dates.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { cleanCfg, cleanDoc } from '../../src/shared/model/validate.ts';
import type { Cfg, Day, SetLog } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

/** Wednesday of the plan's fourth week (the plan starts on MON, 26 weeks). */
const TODAY = addD(MON, 23);
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(`${TODAY}T10:00:00`));
});
afterEach(() => vi.useRealTimers());

const sets = (w: number, ...r: number[]): SetLog[] => r.map((x) => ({ w, r: x }));
const gym = (choice: string, s: Record<string, SetLog[]>): Day => ({ gym: { choice, done: true, sets: s } });
const ongoing = (): Goals => ({
  v: 1,
  training: { kind: 'ongoing' },
  study: { kind: 'ongoing' },
  eating: { kind: 'ongoing' },
});

describe('what the app keeps when a plan loads (validate.ts, shared with the Worker)', () => {
  it('keeps the goals, the coach’s store and the trainer’s answers, cleaned', () => {
    const c = defaultCfg();
    c.goals = { v: 1, training: { kind: 'dated', start: MON, end: addD(MON, 55), junk: 1 }, study: 'x', eating: {} };
    c.coach = { v: 1, dismissed: { lighter: 'a', __proto__x: 'b' }, next: { squat: { w: 60, on: MON } }, lighter: [] };
    c.trainer = { days: 9, length: 60, level: 'new', aim: 'muscle', place: 'home', avoid: ['Lunge'] };
    const out = cleanCfg(JSON.parse(JSON.stringify(c)));
    expect(out.goals).toEqual({
      v: 1,
      training: { kind: 'dated', start: MON, end: addD(MON, 55) },
      study: { kind: 'ongoing' },
      eating: { kind: 'ongoing' },
    });
    expect(out.coach).toEqual({
      v: 1,
      dismissed: { lighter: 'a', __proto__x: 'b' },
      next: { squat: { w: 60, on: MON } },
      lighter: [],
    });
    expect(out.trainer).toEqual({ days: 6, length: 60, level: 'new', aim: 'muscle', place: 'home', avoid: ['lunge'] });
  });
  it('keeps another version of the goals and the coach’s store exactly as they are, through a saved document too', () => {
    const c = { ...defaultCfg(), goals: { v: 2, anything: [1] }, coach: { v: '2', x: 1 } };
    const out = cleanDoc('cfg', { t: 3, data: c }).data;
    expect(out.goals).toEqual({ v: 2, anything: [1] });
    expect(out.coach).toEqual({ v: '2', x: 1 });
  });
  it('drops junk goals, and old plans load exactly as before (no new fields)', () => {
    expect('goals' in cleanCfg({ ...defaultCfg(), goals: 'x' })).toBe(false);
    const plain = cleanCfg(defaultCfg());
    expect('goals' in plain || 'coach' in plain || 'trainer' in plain).toBe(false);
    expect(cleanCfg(JSON.parse(JSON.stringify(plain)))).toEqual(plain);
  });
});

describe('the move to goals runs once', () => {
  it('stores the old plan’s goals with today as the move, seeds the coach, and never runs again', () => {
    useDocs();
    expect(cfg().goals).toBeUndefined();
    expect(migrateGoals()).toBe(true);
    const g = cfg().goals as Goals;
    expect(g.migrated).toBe(TODAY);
    expect(g.training).toEqual({ kind: 'ongoing' });
    expect(g.legacy).toEqual({ start: MON, weeks: 26 });
    expect(g.oldPlan).toEqual({ start: MON, weeks: 26 });
    // 26 weeks: the first lighter week is week 9, not yet reached, so nothing to seed.
    expect(coachStore()).toEqual(emptyStore());
    const stored = JSON.stringify(cfg());
    vi.setSystemTime(new Date(`${addD(TODAY, 30)}T10:00:00`));
    expect(migrateGoals()).toBe(false);
    expect(JSON.stringify(cfg())).toBe(stored);
  });
  it('leaves another version of the goals alone and refuses to change them', () => {
    useDocs({}, (c) => {
      c.goals = { v: 2, x: 1 };
    });
    expect(migrateGoals()).toBe(false);
    expect(goalsState().readOnly).toBe(true);
    expect(setTrainingWeeks(12)).toEqual({ ok: false, problem: READ_ONLY });
    expect(cfg().goals).toEqual({ v: 2, x: 1 });
  });
  it('past days keep the old plan’s phases after the move; today on is ongoing', () => {
    useDocs({}, (c) => {
      c.settings.weeks = 8; // lighter week 4: the week of MON + 21
    });
    migrateGoals();
    const wk4 = addD(MON, 21);
    expect(phaseOn(addD(wk4, 1)).light).toBe(true);
    expect(phaseOn(TODAY).light).toBeUndefined();
    expect(phaseOn(addD(TODAY, 7)).name).toBe('');
  });
});

describe('the readers read the goals', () => {
  it('the overline says the week only for a dated goal; a past day says what it said then', () => {
    useDocs({}, (c) => {
      c.goals = ongoing();
    });
    expect(goalLabel('today', TODAY)).toBeNull();
    expect(goalLabel('study', TODAY)).toBeNull();
    expect(goalLabel('gym', TODAY)).toBeNull();
    expect(setTrainingWeeks(12).ok).toBe(true);
    // The block starts this week (MON + 21), so today is in week 1 of 12.
    expect(goalLabel('today', TODAY)).toBe('Week 1 of 12');
    expect(goalLabel('today', addD(TODAY, 14))).toBe('Week 3 of 12');
    // Progress is no longer a tab (Phase L1; L1 r1a #17): it has no words of its own.
    expect(goalLabel('progress', addD(TODAY, 14))).toBeNull();
    expect(goalLabel('today', addD(TODAY, -7))).toBeNull();
  });
  it('a study goal counts down to the exam, and the exam date goes with it', () => {
    useDocs({}, (c) => {
      c.goals = ongoing();
    });
    expect(setStudyExam(addD(TODAY, 41)).ok).toBe(true);
    expect(cfg().settings.exam).toBe(addD(TODAY, 41));
    expect(goalLabel('study', TODAY)).toBe('41 days to your exam');
    expect(goalLabel('today', TODAY)).toBe('41 days to your exam');
    // Moving the exam in Targets and dates moves the goal's end with it; clearing it makes study ongoing.
    cfg().settings.exam = addD(TODAY, 50);
    followExam();
    expect(goalLabel('study', TODAY)).toBe('50 days to your exam');
    cfg().settings.exam = '';
    followExam();
    expect(goalLabel('study', TODAY)).toBeNull();
    expect(goals().study).toMatchObject({ kind: 'ongoing', was: { end: addD(TODAY, 50) } });
  });
  it('an ongoing goal has no lighter weeks; a dated one has them; an accepted lighter week counts too', () => {
    useDocs({}, (c) => {
      c.goals = ongoing();
    });
    const wk = (d: string): number[] => exFor('lowerA', d).map((e) => e.sets);
    const normal = wk(TODAY);
    // Week 9 was the old 26-week plan's lighter week; an ongoing goal has none.
    expect(wk(addD(MON, 7 * 8 + 2))).toEqual(normal);
    cfg().goals = {
      ...ongoing(),
      training: { kind: 'dated', start: MON, end: addD(MON, 7 * 26 - 1), phases: standardPhases(26), set: MON },
    };
    expect(wk(addD(MON, 7 * 8 + 2))).toEqual(normal.map((n) => Math.max(1, n - 1)));
    cfg().goals = ongoing();
    cfg().coach = { ...emptyStore(), lighter: [addD(MON, 21)] };
    expect(wk(TODAY)).toEqual(normal.map((n) => Math.max(1, n - 1)));
  });
});

describe('target() no longer raises the weight by itself', () => {
  const at = (w: number): Record<string, Day> => ({
    [addD(TODAY, -2)]: gym('lowerA', { hipthrust: sets(w, 12, 12, 12) }),
  });
  it('every set at the top shows and pre-fills last time’s weight and reps; nothing goes up', () => {
    useDocs(at(40), (c) => {
      c.goals = ongoing();
    });
    const e = exFor('lowerA', TODAY).find((x) => x.id === 'hipthrust');
    if (!e) throw new Error('no hip thrust');
    const tg = target(e, TODAY);
    expect(tg).toMatchObject({ w: 40, up: false, txt: 'Stay at 40 kg' });
    expect(setVals(e, 0, tg, { choice: 'lowerA' }, { sets: sets(40, 12, 12, 12) })).toEqual({
      w: 40,
      r: 12,
      done: false,
    });
  });
  it('a weight accepted from the coach after the last session is used, and the reps start from the bottom', () => {
    useDocs(at(40), (c) => {
      c.goals = ongoing();
      c.coach = { ...emptyStore(), next: { hipthrust: { w: 42.5, on: TODAY } } };
    });
    const e = exFor('lowerA', TODAY).find((x) => x.id === 'hipthrust');
    if (!e) throw new Error('no hip thrust');
    const tg = target(e, TODAY);
    expect(tg).toMatchObject({ w: 42.5, up: true, by: 2.5, coach: true, txt: 'Try 42.5 kg today' });
    expect(setVals(e, 0, tg, { choice: 'lowerA' }, { sets: sets(40, 12, 12, 12) }).r).toBe(e.lo);
    // Accepted before that session: it was used then, so it no longer applies.
    cfg().coach = { ...emptyStore(), next: { hipthrust: { w: 42.5, on: addD(TODAY, -3) } } };
    expect(target(e, TODAY)).toMatchObject({ w: 40, up: false });
  });
});

describe('the coach’s cards in the app', () => {
  const two = (): Record<string, Day> => ({
    [addD(TODAY, -5)]: gym('lowerA', { hipthrust: sets(40, 12, 12, 12) }),
    [addD(TODAY, -2)]: gym('lowerA', { hipthrust: sets(40, 12, 12, 12) }),
  });
  it('progression: Accept stores the weight for next time with Undo; Not now keeps it away', () => {
    useDocs(two(), (c) => {
      c.goals = ongoing();
    });
    const card = coachCards(TODAY).find((x) => x.kind === 'progression');
    if (!card) throw new Error('no card');
    const before = clone(cfg());
    const r = acceptCard(card);
    if (!r.ok) throw new Error(r.problem);
    expect(coachStore().next.hipthrust).toEqual({ w: 42.5, on: TODAY });
    expect(coachCards(TODAY).filter((x) => x.kind === 'progression')).toEqual([]);
    expect(r.undo()).toBeUndefined();
    expect(coachStore().next).toEqual({});
    expect(cfg().workouts).toEqual(before.workouts);
    expect(dismissCard(card).ok).toBe(true);
    expect(coachCards(TODAY).filter((x) => x.kind === 'progression')).toEqual([]);
  });
  it('an Undo after another change is refused and changes nothing', () => {
    useDocs(two(), (c) => {
      c.goals = ongoing();
    });
    const card = coachCards(TODAY).find((x) => x.kind === 'progression');
    if (!card) throw new Error('no card');
    const r = acceptCard(card);
    if (!r.ok) throw new Error(r.problem);
    const c = clone(cfg());
    c.coach = { ...emptyStore(), next: { hipthrust: { w: 45, on: TODAY } } };
    putPlan(c);
    expect(r.undo()).toBe("It has changed since, so it wasn't put back");
    expect(coachStore().next.hipthrust?.w).toBe(45);
  });
  it('days changed: Accept goes through Phase I’s history, so past weeks keep their target', () => {
    useDocs({}, (c) => {
      c.goals = ongoing();
      c.settings.prog = 'fb3';
      c.settings.progLen = 45;
      c.settings.progPlace = 'gym';
      c.settings.lifts = 5;
    });
    const card = coachCards(TODAY).find((x) => x.kind === 'days');
    if (!card) throw new Error('no card');
    const lastWeek = weekStats(addD(TODAY, -7)).liftTarget;
    const r = acceptCard(card);
    if (!r.ok) throw new Error(r.problem);
    expect(cfg().settings.prog).toBe('ul4');
    // Five days: Upper/Lower 4 and a day of walking, so four workouts a week from today; before today, five.
    expect(cfg().settings.lifts).toBe(4);
    expect(versionOn(cfg(), addD(TODAY, -1)).settings.lifts).toBe(5);
    expect(weekStats(addD(TODAY, -7)).liftTarget).toBe(lastWeek);
    expect(r.undo()).toBeUndefined();
    expect(cfg().settings.prog).toBe('fb3');
    expect((cfg() as Cfg & { history?: unknown }).history).toBeUndefined();
  });
  it('no cards when training isn’t tracked, or the coach’s store is another version', () => {
    useDocs(two(), (c) => {
      c.goals = ongoing();
      c.settings.track = { ...c.settings.track, train: false };
    });
    expect(coachCards(TODAY)).toEqual([]);
    useDocs(two(), (c) => {
      c.goals = ongoing();
      c.coach = { v: 2 };
    });
    expect(coachCards(TODAY)).toEqual([]);
  });
});

describe('goal changes never change a past day', () => {
  /** Every day's phase, headers and (while the workouts are the same) sets, from the plan's start to yesterday. */
  const past = (sets = true): string =>
    JSON.stringify(
      Array.from({ length: 23 }, (_, i) => addD(MON, i)).map((d) => [
        trainingPhase(goals(), d),
        goalLabel('today', d),
        goalLabel('study', d),
        sets ? exFor('lowerA', d).map((e) => e.sets) : null,
      ]),
    );
  it('switching between ongoing and dated and back, the old plan’s note, the trainer and the exam', () => {
    useDocs({}, (c) => {
      c.settings.weeks = 8;
    });
    migrateGoals();
    const was = past();
    expect(oldPlanNote(goals(), TODAY, 'today')?.keep).toBe('Keep my end date');
    expect(keepEndDate().ok).toBe(true);
    expect(goalLabel('today', TODAY)).toBe('Week 4 of 8');
    expect(past()).toBe(was);
    expect(setOngoing('training').ok).toBe(true);
    expect(goalLabel('today', TODAY)).toBeNull();
    expect(restoreDated('training').ok).toBe(true);
    expect(goalLabel('today', TODAY)).toBe('Week 4 of 8');
    expect(setTrainingWeeks(16).ok).toBe(true);
    expect(goalLabel('today', TODAY)).toBe('Week 4 of 16');
    expect(setTrainingWeeks(0).ok).toBe(true);
    expect(setStudyExam(addD(TODAY, 20)).ok).toBe(true);
    expect(past()).toBe(was);
    // The trainer's split replaces the workouts (from today, as Pick a programme does); phases and headers stay.
    const noSets = past(false);
    expect(
      applySplit({ days: 3, length: 45, level: 'some', aim: 'general', place: 'gym', avoid: [] }, 'fb3', 12).ok,
    ).toBe(true);
    expect(goalLabel('today', TODAY)).toBe('Week 1 of 12');
    expect(past(false)).toBe(noSets);
  });
  it('No thanks keeps training ongoing and the note goes; marking it shown keeps it in Train only', () => {
    useDocs();
    migrateGoals();
    markShownToday('note');
    expect(oldPlanNote(goals(), TODAY, 'today')).not.toBeNull();
    vi.setSystemTime(new Date(`${addD(TODAY, 1)}T10:00:00`));
    expect(oldPlanNote(goals(), addD(TODAY, 1), 'today')).toBeNull();
    expect(oldPlanNote(goals(), addD(TODAY, 1), 'train')).not.toBeNull();
    expect(noThanks().ok).toBe(true);
    expect(oldPlanNote(goals(), addD(TODAY, 1), 'train')).toBeNull();
    expect(goals().training).toEqual({ kind: 'ongoing' });
  });
  it('a change refused by goals.ts stores nothing', () => {
    useDocs({}, (c) => {
      c.goals = ongoing();
    });
    const was = JSON.stringify(cfg());
    expect(changeGoals((g) => ({ ok: false, reason: 'bad-dates', problem: 'No', goals: g }) as never).ok).toBe(false);
    expect(JSON.stringify(cfg())).toBe(was);
  });
});

describe('goals belong to this account’s days: setup files and sync keep them', () => {
  it('a setup file carries no goals or coach’s store, and loading one keeps this plan’s', () => {
    useDocs({}, (c) => {
      c.settings.weeks = 8;
    });
    migrateGoals();
    expect(keepEndDate().ok).toBe(true);
    cfg().coach = { ...emptyStore(), lighter: [MON] };
    const was = JSON.stringify([cfg().goals, cfg().coach]);
    const prof = JSON.parse(profileText(TODAY)) as { docs: { cfg: { data: Cfg } } };
    expect('goals' in prof.docs.cfg.data || 'coach' in prof.docs.cfg.data).toBe(false);
    const other = { ...defaultCfg(), goals: { v: 1, training: { kind: 'ongoing' }, study: {}, eating: {} } };
    const text = JSON.stringify({ app: 'plan-tracker', kind: 'setup', v: 1, docs: { cfg: { t: 1, data: other } } });
    expect(restoreFrom(text, TODAY).ok).toBe(true);
    expect(JSON.stringify([cfg().goals, cfg().coach])).toBe(was);
    expect(goalLabel('today', TODAY)).toBe('Week 4 of 8');
  });
  it('sync: an older copy from before goals takes the other device’s goals, never moving over again', () => {
    useDocs();
    migrateGoals();
    const theirs = clone(cfg()),
      mine = defaultCfg();
    const out = mergePlan(mine, theirs, addD(TODAY, 3));
    expect(out.goals).toEqual(theirs.goals);
    // With goals on both, this phone's choice applies from today, and the other device's move to goals (with its old
    // plan) stays the truth for the days before it (K-int r1b #2). A copy with no note has answered it.
    const own = { ...defaultCfg(), goals: ongoing() };
    const g = theirs.goals as Goals;
    expect(mergePlan(own, theirs, TODAY).goals).toEqual({ ...ongoing(), migrated: g.migrated, legacy: g.legacy });
  });
});
