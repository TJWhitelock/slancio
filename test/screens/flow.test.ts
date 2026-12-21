// First run phase 1 (owner's decisions, 15 Dec 16:29; Fable's first-run review): one set-up flow after About you, in
// the order Exercise → Nutrition → Study → Your week, with nothing chosen for the person. Made-up people only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { proteinWeek } from '../../src/app/lib/dated.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { suggestTargets } from '../../src/app/lib/setup.ts';
import { loadIdeaPrefs } from '../../src/app/lib/mealweek.ts';
import { studyPlans } from '../../src/app/lib/studyplans.ts';
import * as A from '../../src/app/lib/actions.ts';
import * as files from '../../src/app/lib/changes/files.ts';
import { carryForward, unknownTo } from '../../src/shared/model/carry.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { useDocs } from '../fixtures.ts';
import { exerciseOf } from '../../src/shared/model/exerciseplan.ts';

const ALL = { exercise: true, study: true, diet: true, planner: true };
const run = (o: Partial<FirstRun> = {}): FirstRun => ({
  first: 'Sam',
  last: 'Kerr',
  handle: '',
  sex: 'female',
  born: '1996-03',
  areas: ALL,
  pic: null,
  ...o,
});
const deps = { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null };
const docs = useDocs;
async function fresh(areas: FirstRun['areas'] = ALL): Promise<void> {
  docs();
  F._resetFlowForTest();
  expect(await finishFirstRun(run({ areas }), false, deps)).toBe(true);
}

describe('a new plan holds nothing that was not answered', () => {
  beforeEach(() => fresh());
  it('no steps, brisk walking, targets, weigh-ins, habits, gym or study times, or assumed diet', () => {
    const s = cfg().settings;
    expect([s.steps > 0 && s.show.steps !== false, s.brisk, s.kcal, s.protein, s.carbs, s.fat, s.fibre]).toEqual([
      false,
      0,
      0,
      0,
      0,
      0,
      0,
    ]);
    expect(s.track.kcal).toBe(false);
    expect(s.weighDays).toEqual([]);
    expect(s.show.brisk).toBe(false);
    expect(cfg().habits ?? []).toEqual([]);
    expect(s.diet).toBe('any');
    for (let d = 0; d < 7; d++) expect(cfg().schedule[d] ?? [], String(d)).toEqual([]);
  });
});

describe('who goes through the flow', () => {
  it('a new plan, in the order Exercise, Nutrition, Study, Your week', async () => {
    await fresh();
    expect(F.inFlow()).toBe(true);
    expect(F.flowAreas()).toEqual(['exercise', 'diet', 'study', 'planner']);
    expect(F.flowAt()).toBe('exercise');
  });
  it('only the areas chosen', async () => {
    await fresh({ exercise: false, study: true, diet: false, planner: true });
    expect(F.flowAreas()).toEqual(['study', 'planner']);
    expect(F.flowAt()).toBe('study');
  });
  it('not a plan already set up (an import or an existing plan)', () => {
    useDocs();
    F._resetFlowForTest();
    expect(F.inFlow()).toBe(false);
  });
});

describe('Exercise', () => {
  beforeEach(() => fresh());
  it('asks workouts a week, where and experience, then a split or your own, saying what is missing', () => {
    const d = F.exDraft();
    // What do you want to plan? (18 Dec): Gym, Cardio or both, nothing picked.
    expect(F.exProblem(d)).toBe('Choose Gym, Cardio or both');
    d.gym = true;
    // The page order (onboarding redesign, 20 Dec): where, experience, aim, then workouts a week.
    expect(F.exProblem(d)).toBe('Choose where you train');
    d.place = 'home';
    // Home-kit plan (20 Dec): what there is at home, then experience.
    expect(F.exProblem(d)).toBe('Choose what you have at home');
    d.kit = [];
    expect(F.exProblem(d)).toBe('Choose your experience');
    d.level = 'new';
    // What you want from lifting (16 Dec), asked as Train asks it.
    expect(F.exProblem(d)).toBe('Choose what you want from training');
    d.aim = 'general';
    expect(F.exProblem(d)).toBe('Choose how many workouts a week');
    d.lifts = 3;
    expect(F.exProblem(d)).toBe('Choose a split or build your own');
    expect(F.suggested(d)).not.toBeNull();
    d.split = 'own';
    // Your week is planned too: the gym time, with the days.
    expect(F.exProblem(d)).toBe('Choose your gym time');
    d.gymTime = '18:00';
    expect(F.exProblem(d)).toBeNull();
  });
  it('cardio alone: which, sessions a week and a session length; no workouts', () => {
    const d = { ...F.exDraft(), cardio: 'yes' as const, cardioWay: 'suggest' as const, cardioSet: 'no' as const };
    expect(F.exProblem(d)).toBe('Choose at least one kind of cardio');
    d.cardioActs = ['run'];
    // C9: Run asks the running question first.
    expect(F.exProblem(d)).toBe('Choose how long you can run without stopping');
    d.cardioRun = '30';
    d.cardioRunFor = '1y';
    expect(F.exProblem(d)).toBe('Choose cardio sessions a week');
    d.cardioPer = 2;
    // C11: each activity's usual session, in place of one length.
    expect(F.exProblem(d)).toBe('Choose how long a run usually is');
    d.cardioUsual = { run: { mins: 45 } };
    expect(F.exProblem(d)).toBeNull();
    expect(F.saveArea('exercise', d)).toBeNull();
    expect(cfg().settings.lifts).toBe(0);
    expect(exerciseOf(cfg()).plan?.cardio).toMatchObject({ acts: ['run'], perWeek: 2, easyMins: 45, longMins: 45 });
  });
  it('saves the split chosen and moves on to Nutrition; no steps unless chosen', () => {
    const d = {
      ...F.exDraft(),
      gym: true,
      gymTime: '18:00',
      lifts: 3,
      place: 'gym' as const,
      equip: 'mix' as const,
      level: 'some' as const,
      aim: 'general' as const,
    };
    d.split = F.suggested(d);
    expect(F.saveArea('exercise', d)).toBeNull();
    expect((cfg().exercise as { split?: { id: string } } | undefined)?.split?.id).toBe(d.split);
    expect(cfg().settings.show.steps).toBe(false);
    expect(F.flowAt()).toBe('diet');
  });
  it('Full body 1 from set-up is saved as plan version 2', () => {
    const d = {
      ...F.exDraft(),
      gym: true,
      gymTime: '18:00',
      lifts: 1,
      place: 'gym' as const,
      equip: 'mix' as const,
      level: 'some' as const,
      aim: 'general' as const,
    };
    d.split = F.suggested(d);
    expect(d.split).toBe('fb1');
    expect(F.saveArea('exercise', d)).toBeNull();
    expect(cfg().exercise).toMatchObject({ v: 2, split: { id: 'fb1' } });
  });
  it('opened again from the last look, it leaves the steps Habits set', () => {
    const d = {
      ...F.exDraft(),
      gym: true,
      gymTime: '18:00',
      lifts: 2,
      place: 'home' as const,
      kit: ['dumbbells' as const, 'bench' as const],
      level: 'new' as const,
      aim: 'general' as const,
      split: 'own' as const,
    };
    expect(F.saveArea('exercise', d)).toBeNull();
    expect(cfg().settings.show.steps).toBe(false);
    expect(F.setStepGoal(7000)).toBeNull();
    expect(F.saveArea('exercise', d)).toBeNull();
    expect([cfg().settings.steps, cfg().settings.show.steps, cfg().settings.lifts]).toEqual([7000, true, 2]);
  });
});

describe('Nutrition', () => {
  beforeEach(() => fresh());
  it('asks the diet, allergies, how you log and targets', () => {
    const d = F.dietDraft();
    expect(F.dietProblem(d)).toBe('Choose what you eat');
    d.diet = 'any';
    expect(F.dietProblem(d)).toBe('Choose your allergies, or None');
    d.allergens = [];
    expect(F.dietProblem(d)).toBe('Choose how you’ll log food');
    // "Tick it's done" asks nothing about calories or protein (18 Dec), nor weigh-ins (owner, 20 Dec: with the
    // calculator only).
    d.food = 'meals';
    expect(F.dietProblem(d)).toBeNull();
    d.food = 'mfp';
    expect(F.dietProblem(d)).toBe('Choose a calorie and protein goal, or No goal');
    d.targets = 'own';
    expect(F.dietProblem(d)).toBe('Enter your calories and protein');
    d.kcal = 2100;
    d.protein = 120;
    expect(F.dietProblem(d)).toBeNull();
    // Saved with "Tick it's done", no goal is kept whatever was typed before.
    expect(F.saveArea('diet', { ...d, food: 'meals' })).toBeNull();
    expect([cfg().settings.protein, cfg().settings.kcal, cfg().settings.track.food]).toEqual([0, 0, 'meals']);
  });
  it('weigh-ins (with the calculator): once a week on the day chosen, weight tracked; never leaves none', () => {
    const d = {
      ...F.dietDraft(),
      diet: 'any' as const,
      allergens: [],
      food: 'mfp' as const,
      targets: 'calc' as const,
      age: 30,
      height: 170,
      weight: 70,
      day: 'sit' as const,
      sessions: 1 as const,
      aim: 'keep' as const,
      keep: false,
      weigh: 'weekly' as const,
      weighDays: [0],
    };
    expect(F.saveArea('diet', d)).toBeNull();
    expect([cfg().settings.weighDays, cfg().settings.track.weight, cfg().settings.show.weigh]).toEqual([
      [0],
      true,
      true,
    ]);
    fresh();
    expect(F.saveArea('diet', { ...d, weigh: 'never', weighDays: [] })).toBeNull();
    expect(cfg().settings.weighDays).toEqual([]);
  });
  it('No targets is a real empty state: calories off, no protein target', () => {
    expect(
      F.saveArea('diet', {
        ...F.dietDraft(),
        diet: 'vegan',
        allergens: ['peanuts'],
        food: 'mfp',
        targets: 'none',
        weigh: 'never',
      }),
    ).toBeNull();
    const s = cfg().settings;
    expect([s.diet, s.kcal, s.protein, s.track.kcal, s.track.food]).toEqual(['vegan', 0, 0, false, 'mfp']);
    expect(loadIdeaPrefs(cfg()).prefs.allergens).toEqual(['peanuts']);
    expect(cfg().settings.setup?.todo).not.toContain('diet');
  });
  it('Work them out: the calculator from the sex in About you, with its result', () => {
    const d = {
      ...F.dietDraft(),
      diet: 'any' as const,
      allergens: [],
      food: 'mfp' as const,
      targets: 'calc' as const,
      age: 30,
      height: 170,
      weight: 70,
      day: 'sit' as const,
      sessions: 1 as const,
      aim: null,
      weigh: 'daily' as const,
      keep: false,
    };
    expect(F.dietProblem(d)).toBe('Choose your aim');
    const r = suggestTargets({
      sex: 'female',
      age: 30,
      height: 170,
      weight: 70,
      day: 'sit' as const,
      sessions: 1 as const,
      aim: 'keep',
    });
    expect(F.calcResult({ ...d, aim: 'keep' })).toEqual(r);
    expect(F.saveArea('diet', { ...d, aim: 'keep' })).toBeNull();
    expect([cfg().settings.kcal, cfg().settings.protein, cfg().settings.track.kcal]).toEqual([
      r?.kcal,
      r?.protein,
      true,
    ]);
  });
  it('the calculator is for adults: under 18 says so', () => {
    const d = {
      ...F.dietDraft(),
      diet: 'any' as const,
      allergens: [],
      food: 'mfp' as const,
      targets: 'calc' as const,
      age: 16,
      height: 170,
      weight: 60,
      day: 'sit' as const,
      sessions: 1 as const,
      aim: 'keep' as const,
    };
    expect(F.dietProblem(d)).toBe('The calculator is for adults. Enter your own numbers or choose No targets');
  });
});

describe('Study', () => {
  beforeEach(() => fresh());
  it('asks for at least one subject, each with what it is, a target by day, week or month, and its time', () => {
    const d = F.studyDraft();
    expect(F.studyProblem(d)).toBe('Add what you are studying');
    const x = F.subjectDraft();
    expect(F.subjectProblem(x)).toBe('Enter what you are studying');
    x.name = 'Course A';
    expect(F.subjectProblem(x)).toBe('Choose a target: a day, a week or a month');
    x.target = 'monthly';
    expect(F.subjectProblem(x)).toBe('Choose your study time a month');
    x.mins = 600;
    expect(F.subjectProblem(x)).toBeNull();
    x.target = 'daily';
    expect(F.subjectProblem(x)).toBe('Choose the days you study');
    x.days = F.PRESET_DAYS.weekdays;
    expect(F.subjectProblem(x)).toBeNull();
    expect(F.studyProblem({ subjects: [x, { ...F.subjectDraft(), name: 'AWS' }], gone: [] })).toBe(
      'AWS: Choose a target: a day, a week or a month',
    );
  });
  it('day presets: every day, weekdays, weekends, or custom', () => {
    expect(F.presetOf([1, 2, 3, 4, 5])).toBe('weekdays');
    expect(F.presetOf([0, 6])).toBe('weekends');
    expect(F.presetOf([0, 1, 2, 3, 4, 5, 6])).toBe('every');
    expect(F.presetOf([1, 3])).toBe('custom');
  });
  it('saves several subjects as study plans: 1 hour a day on DevOps, 3 hours a week and 12 a month', () => {
    const subjects: F.SubjectDraft[] = [
      { ...F.subjectDraft(), name: 'DevOps', target: 'daily', mins: 60, preset: 'weekdays', days: [1, 2, 3, 4, 5] },
      { ...F.subjectDraft(), name: 'AWS certification', target: 'weekly', mins: 180 },
      { ...F.subjectDraft(), name: 'Spanish', target: 'monthly', mins: 720 },
    ];
    expect(F.saveArea('study', { subjects, gone: [] })).toBeNull();
    const ps = studyPlans();
    expect(ps.map((p) => [p.name, p.target])).toEqual([
      ['DevOps', 'daily'],
      ['AWS certification', 'weekly'],
      ['Spanish', 'weekly'],
    ]);
    expect(ps[0]?.days).toEqual([0, 60, 60, 60, 60, 60, 0]);
    expect(ps[1]?.week).toBe(180);
    // A month is kept as its weekly share, the month beside it.
    expect(ps[2]?.week).toBe(166);
    expect(cfg().settings.studyMonth).toEqual({ [ps[2]?.id ?? '']: 720 });
    expect(cfg().settings.setup?.todo).not.toContain('study');
    // Opened again from the last look: the same plans are changed, and one taken off goes.
    const again = F.draftOf('study');
    expect(again.subjects.map((x) => x.id)).toEqual(ps.map((p) => p.id));
    const spanish = again.subjects[2];
    expect(
      F.saveArea('study', {
        subjects: [{ ...(again.subjects[0] as F.SubjectDraft), mins: 90 }, again.subjects[1] as F.SubjectDraft],
        gone: spanish?.id ? [spanish.id] : [],
      }),
    ).toBeNull();
    expect(studyPlans().map((p) => p.name)).toEqual(['DevOps', 'AWS certification']);
    expect(studyPlans()[0]?.days[1]).toBe(90);
    expect(cfg().settings.studyMonth).toBeUndefined();
  });
});

describe('Your week', () => {
  beforeEach(() => fresh());
  it('asks wake and bed and whether you work set hours (the gym is asked in Exercise, 20 Dec)', () => {
    const d = F.weekDraft();
    expect(F.weekProblem(d)).toBe('Choose when you wake up');
    d.wake = '07:00';
    expect(F.weekProblem(d)).toBe('Choose when you go to bed');
    d.bed = '23:00';
    expect(F.weekProblem(d)).toBe('Choose whether you work set hours');
    d.works = false;
    expect(F.weekProblem(d)).toBeNull();
    d.works = true;
    expect(F.weekProblem(d)).toBe('Add your work hours');
  });
  it('saves the week; the flow is then done', () => {
    for (const a of ['exercise', 'diet', 'study'] as const) F.dropArea(a);
    expect(F.saveArea('planner', { ...F.weekDraft(), wake: '06:30', bed: '22:00', works: false })).toBeNull();
    const mon = cfg().schedule[1] ?? [];
    expect(mon.map((b) => [b.label, b.s])).toEqual([
      ['Wake up', '06:30'],
      ['Go to bed', '22:00'],
    ]);
    expect(F.inFlow()).toBe(false);
  });
});

describe('Don’t plan an area', () => {
  beforeEach(() => fresh());
  it('switches it off and moves on; the last area can’t be dropped', () => {
    F.dropArea('exercise');
    expect(cfg().settings.track.train).toBe(false);
    expect(F.flowAt()).toBe('diet');
    F.dropArea('diet');
    F.dropArea('study');
    expect(F.canDrop()).toBe(false);
    F.dropArea('planner');
    expect(F.flowAreas()).toEqual(['planner']);
  });
});

describe('only a first run goes through the flow', () => {
  it('an area switched on later is set up with its card, not the flow', async () => {
    await fresh();
    for (const a of ['exercise', 'diet', 'study'] as const) F.dropArea(a);
    expect(F.saveArea('planner', { ...F.weekDraft(), wake: '07:00', bed: '23:00', works: false })).toBeNull();
    expect(cfg().settings.setup?.flow).toBeUndefined();
    A.setArea('study', true);
    expect(cfg().settings.setup?.todo).toContain('study');
    expect(F.inFlow()).toBe(false);
  });
  it('the flag survives an older app’s save of the plan (format 13), and is dropped by nothing else', async () => {
    await fresh();
    const stored = cfg(),
      old = JSON.parse(JSON.stringify(stored)) as Cfg;
    delete (old.settings.setup as { flow?: true }).flow;
    const back = cleanCfg(carryForward('cfg', old, stored, unknownTo('cfg', 13)) as Cfg);
    expect(back.settings.setup?.flow).toBe(true);
  });
});

describe('review fixes (15 Dec)', () => {
  beforeEach(() => fresh());
  it('Back always goes to the step before (18 Dec), and an area already saved opens with its answers', () => {
    expect(F.backFrom('diet')).toBe('exercise');
    expect(F.backFrom('exercise')).toBeNull();
    const d = {
      ...F.exDraft(),
      gym: true,
      gymTime: '18:00',
      lifts: 2,
      place: 'gym' as const,
      equip: 'mix' as const,
      level: 'some' as const,
      aim: 'general' as const,
    };
    d.split = F.suggested(d);
    expect(F.saveArea('exercise', d)).toBeNull();
    // As after a reload: no draft kept, so the saved answers come back.
    F._resetFlowForTest();
    expect(F.draftOf('exercise')).toMatchObject({ gym: true, lifts: 2, level: 'some', aim: 'general', split: d.split });
  });
  it('an age the calculator can’t use says so', () => {
    const d = {
      ...F.dietDraft(),
      diet: 'any' as const,
      allergens: [],
      food: 'mfp' as const,
      targets: 'calc' as const,
      age: 110,
      height: 170,
      weight: 70,
      day: 'sit' as const,
      sessions: 1 as const,
      aim: 'keep' as const,
    };
    expect(F.dietProblem(d)).toBe('Check your age');
  });
  it('a first run’s flag left with nothing to set up never sends an area switched on later through the flow', () => {
    // Every area set up, but the flag left behind (an app closed between the two saves).
    cfg().settings.setup = { ...cfg().settings.setup, todo: [] } as never;
    expect(cfg().settings.setup?.flow).toBe(true);
    A.setArea('exercise', false);
    A.setArea('exercise', true);
    expect(cfg().settings.setup?.flow).toBeUndefined();
    expect(F.inFlow()).toBe(false);
  });
  it('a profile file never carries the flow', () => {
    const prof = JSON.parse(files.profileText('2026-12-15')) as { docs: { cfg: { data: Cfg } } };
    expect('flow' in (prof.docs.cfg.data.settings.setup ?? {})).toBe(false);
  });
});

describe('phase 2 (15 Dec)', () => {
  beforeEach(() => fresh());
  it('a new plan has no starter meals, meal rotation or exam taper', () => {
    expect(Object.values(cfg().meals).map((x) => x.length)).toEqual([0, 0, 0, 0]);
    for (const day of Object.values(cfg().picks)) expect(day).toEqual({});
    expect(cfg().settings.taper).toBe(false);
  });
  it.each(
    [1, 2, 3, 4, 5, 6].flatMap((n) =>
      (['new', 'some'] as const).flatMap((level) =>
        (['home', 'gym'] as const).map((place) => [n, level, place] as const),
      ),
    ),
  )('I’ll build my own: your own split from the suggestion, as many days as asked (%i, %s, %s)', (n, level, place) => {
    const d = {
      ...F.exDraft(),
      gym: true,
      lifts: n,
      place,
      ...(place === 'home' ? { kit: [] } : {}),
      equip: 'mix' as const,
      level,
      aim: 'general' as const,
      split: 'own' as const,
      gymTime: '18:00',
    };
    expect(F.saveArea('exercise', d)).toBeNull();
    const p = (cfg().exercise ?? {}) as { split?: { id: string }; own?: { days: unknown[] } };
    expect(p.split?.id).toBe('own');
    expect(p.own?.days).toHaveLength(n);
    expect(cfg().settings.lifts).toBe(n);
    expect(cfg().order).toHaveLength(n);
    expect(new Set(cfg().order).size).toBe(n);
  });
});

describe('answers in the flow count from the plan’s start', () => {
  it('a protein target answered mid-week is the whole week’s', async () => {
    vi.setSystemTime(new Date('2026-12-16T12:00:00Z'));
    await fresh();
    expect(
      F.saveArea('diet', {
        ...F.dietDraft(),
        diet: 'any',
        allergens: [],
        food: 'mfp',
        targets: 'own',
        kcal: 2000,
        protein: 110,
        weigh: 'never',
      }),
    ).toBeNull();
    expect(proteinWeek('2026-12-16').target).toBe(110);
    vi.useRealTimers();
  });
});

describe('every split for the days asked for (owner, 16 Dec)', () => {
  beforeEach(() => fresh());
  it('3 a week offers Full body 3 (suggested), Upper, lower, full body and Push, pull, legs; any can be chosen', () => {
    const d = {
      ...F.exDraft(),
      gym: true,
      gymTime: '18:00',
      lifts: 3,
      place: 'gym' as const,
      equip: 'mix' as const,
      level: 'some' as const,
      aim: 'general' as const,
    };
    expect(F.splitChoices(d)).toEqual(['fb3', 'ulfb3', 'ppl3']);
    // Not offered to new lifters ("once you know the lifts").
    expect(F.splitChoices({ ...d, level: 'new' })).toEqual(['fb3', 'ppl3']);
    expect(F.exProblem({ ...d, split: 'ppl3' })).toBeNull();
    expect(F.saveArea('exercise', { ...d, split: 'ppl3' })).toBeNull();
    expect((cfg().exercise as { split?: { id: string } }).split?.id).toBe('ppl3');
  });
  it('a split not on offer is refused; a new lifter isn’t offered one marked not for beginners', () => {
    const d = {
      ...F.exDraft(),
      gym: true,
      gymTime: '18:00',
      lifts: 6,
      place: 'gym' as const,
      equip: 'mix' as const,
      level: 'new' as const,
      aim: 'general' as const,
    };
    for (const k of F.splitChoices(d).slice(1)) expect(F.exProblem({ ...d, split: k })).toBeNull();
    expect(F.exProblem({ ...d, split: 'fb2' })).toBe('Choose a split or build your own');
  });
});

describe('units (owner, 16 Dec)', () => {
  it('feet and inches, stone and pounds, as cm and kg', () => {
    expect(F.fromFeet(5, 10)).toBe(177.8);
    expect(F.fromFeet(6, 0)).toBe(182.9);
    expect(F.fromStone(12, 8)).toBe(79.8);
    expect(F.fromFeet(null, null)).toBeNull();
    expect(F.fromStone(0, 0)).toBeNull();
  });
});

describe('cardio and habits in set-up (owner, 17 Dec)', () => {
  const ex = {
    lifts: 3,
    place: 'gym' as const,
    equip: 'mix' as const,
    level: 'some' as const,
    aim: 'general' as const,
  };
  it('cardio: nothing unless chosen; Yes needs the kinds and the sessions, then saves just those', async () => {
    await fresh({ exercise: true, diet: false, study: false, planner: false });
    const d = { ...F.exDraft(), gym: true, ...ex };
    d.split = F.suggested(d);
    // C9: with Run picked, the running question is answered.
    const ran = { cardioRun: '30' as const, cardioRunFor: '1y' as const };
    expect(d.cardio).toBeNull();
    // Cardio's pages (20 Dec): what you do, sessions on set days, then whether Slancio suggests the rest.
    expect(F.exProblem({ ...d, cardio: 'yes' })).toBe('Choose at least one kind of cardio');
    expect(F.exProblem({ ...d, cardio: 'yes', cardioActs: ['swim'] })).toBe(
      'Choose whether you have sessions on set days',
    );
    expect(F.exProblem({ ...d, cardio: 'yes', cardioActs: ['swim'], cardioSet: 'no' })).toBe(
      'Choose how to plan your cardio',
    );
    expect(F.exProblem({ ...d, cardio: 'yes', cardioActs: ['swim'], cardioSet: 'no', cardioWay: 'own' })).toBe(
      'Add a session, or let Slancio suggest',
    );
    expect(F.exProblem({ ...d, cardio: 'yes', cardioWay: 'suggest', cardioSet: 'no' })).toBe(
      'Choose at least one kind of cardio',
    );
    expect(
      F.exProblem({ ...d, cardio: 'yes', cardioWay: 'suggest', cardioSet: 'no', cardioActs: ['run', 'swim'], ...ran }),
    ).toBe('Choose cardio sessions a week');
    expect(
      F.exProblem({
        ...d,
        cardio: 'yes',
        cardioWay: 'suggest',
        cardioSet: 'no',
        cardioActs: ['run', 'swim'],
        cardioPer: 2,
        ...ran,
      }),
    ).toBe('Choose how long a run usually is');
    expect(
      F.saveArea('exercise', {
        ...d,
        cardio: 'yes',
        cardioWay: 'suggest',
        cardioSet: 'no',
        cardioActs: ['run', 'swim'],
        ...ran,
        cardioPer: 2,
        cardioUsual: { run: { mins: 30 }, swim: { km: 1 } },
      }),
    ).toBeNull();
    expect(exerciseOf(cfg()).plan?.cardio).toMatchObject({ acts: ['run', 'swim'], perWeek: 2, easyMins: 30 });
    // Opened again and changed to Not now: the plan this flow made goes.
    expect(F.saveArea('exercise', { ...d, cardio: 'no' })).toBeNull();
    expect(exerciseOf(cfg()).plan?.cardio ?? null).toBeNull();
  });
  it('cardio: Not now (or unanswered) leaves no cardio plan', async () => {
    await fresh({ exercise: true, diet: false, study: false, planner: false });
    const d = { ...F.exDraft(), gym: true, ...ex };
    d.split = F.suggested(d);
    expect(F.saveArea('exercise', { ...d, cardio: 'no' })).toBeNull();
    expect(exerciseOf(cfg()).plan?.cardio ?? null).toBeNull();
  });
  it('habits: a step for everyone before the last look; each pick comes with a suggestion, and no time of day', async () => {
    await fresh({ exercise: true, diet: false, study: false, planner: false });
    const d = { ...F.exDraft(), gym: true, ...ex };
    d.split = F.suggested(d);
    F.flowView();
    expect(F.saveArea('exercise', d)).toBeNull();
    expect(F.flowView()).toBe('habits');
    // Steps are asked here now (18 Dec), not in Exercise; Stretch left set-up (the stretching research).
    expect(F.habitsOffered()).toEqual(['Steps', 'Water', 'Read', 'Meditate']);
    // Water from sex (the fixture's About you is unsaid: 6), Read 10 minutes and Meditate 5, all changeable.
    expect(F.habitPick('Water').amount).toBe(6);
    expect(F.habitPick('Read').amount).toBe(10);
    expect(F.habitPick('Meditate').amount).toBe(5);
    expect(
      F.saveHabits([
        { name: 'Water', amount: 7 },
        { name: 'Read', amount: 20 },
        { name: 'Meditate', amount: 5 },
        { name: 'Steps', amount: 6000, usual: 5000 },
      ]),
    ).toBeNull();
    const added = cfg().habits.filter((h) => h.k !== 'steps');
    // Meditate offers its techniques (yoga batch B).
    expect(added.map((h) => [h.label, h.sub, h.t ?? 'tick', h.goal ?? null, h.routine ?? null])).toEqual([
      ['Water', '', 'count', 7, null],
      ['Read', '20 min', 'tick', null, null],
      ['Meditate', '5 min', 'tick', null, 'meditate'],
    ]);
    // Steps is the steps row with its goal, not a habit of its own.
    expect([cfg().settings.steps, cfg().settings.show.steps]).toEqual([6000, true]);
    expect(F.flowView()).toBe('last');
  });
  it('step suggestions: a usual day plus 1,000, never above 10,000, or 8,000 at 60 and over', () => {
    expect(F.stepSuggestion(3000, 29)).toBe(4000);
    expect(F.stepSuggestion(7000, 29)).toBe(8000);
    expect(F.stepSuggestion(9000, 29)).toBe(10000);
    expect(F.stepSuggestion(9000, 64)).toBe(8000);
    expect(F.waterSuggestion('male')).toBe(8);
    expect(F.waterSuggestion('female')).toBe(6);
  });
  it('minutes in words and back', () => {
    expect([F.durWords(10), F.durWords(90), F.durWords(120), F.durWords(0)]).toEqual([
      '10 min',
      '1 h 30 min',
      '2 h',
      '',
    ]);
    expect([F.durOf('10 min'), F.durOf('1 h 30 min'), F.durOf('2 h'), F.durOf('after brushing teeth')]).toEqual([
      10, 90, 120, 0,
    ]);
  });
  it('habits: Not now adds nothing; every pick is checked before any is saved', async () => {
    await fresh({ exercise: false, diet: false, study: false, planner: true });
    F.flowView();
    const n = cfg().habits.length;
    expect(
      F.saveHabits([
        { name: 'Read', amount: 10 },
        { name: 'Steps', amount: 0 },
      ]),
    ).toBe('Steps: pick your usual day');
    expect(cfg().habits).toHaveLength(n);
    F.skipHabits();
    expect(cfg().habits).toHaveLength(n);
  });
  it('habits: asked once; opening an area again from the last look goes back to it, not to Habits', async () => {
    await fresh({ exercise: true, diet: false, study: false, planner: false });
    const d = {
      ...F.exDraft(),
      gym: true,
      gymTime: '18:00',
      lifts: 3,
      place: 'gym' as const,
      equip: 'mix' as const,
      level: 'some' as const,
      aim: 'general' as const,
    };
    d.split = F.suggested(d);
    F.flowView();
    expect(F.saveArea('exercise', d)).toBeNull();
    F.skipHabits();
    expect(F.flowView()).toBe('last');
    F.openArea('exercise');
    expect(F.saveArea('exercise', d)).toBeNull();
    expect(F.flowView()).toBe('last');
  });
});

describe('passing back through an area changes nothing (review, 18 Dec)', () => {
  beforeEach(() => fresh());
  afterEach(() => vi.unstubAllGlobals());
  it('Exercise: your own split and its workouts are kept; only what changed is saved', () => {
    // This phone's storage: the gym time waits there for Your week (onboarding redesign, 20 Dec).
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => kept.set(k, v),
      removeItem: (k: string) => kept.delete(k),
    });
    const d = {
      ...F.exDraft(),
      gym: true,
      gymTime: '18:00',
      lifts: 3,
      place: 'gym' as const,
      equip: 'mix' as const,
      level: 'some' as const,
      aim: 'general' as const,
      split: 'own' as const,
    };
    expect(F.saveArea('exercise', d)).toBeNull();
    // The person edits a workout after set-up.
    const k = Object.keys(cfg().workouts)[0] ?? '';
    (cfg().workouts[k] as { name: string }).name = 'My own A';
    const before = JSON.stringify(cfg().workouts);
    F._resetFlowForTest();
    const back = F.draftOf('exercise');
    expect(back).toMatchObject({ gym: true, lifts: 3, split: 'own' });
    expect(F.saveArea('exercise', back)).toBeNull();
    expect(JSON.stringify(cfg().workouts)).toBe(before);
    // Cardio added on the way through: saved, the workouts still as they were.
    expect(
      F.saveArea('exercise', {
        ...back,
        cardio: 'yes',
        cardioWay: 'suggest',
        cardioSet: 'no',
        cardioActs: ['run'],
        cardioRun: '30',
        cardioRunFor: '1y',
        cardioPer: 2,
        cardioUsual: { run: { mins: 30 } },
      }),
    ).toBeNull();
    expect(JSON.stringify(cfg().workouts)).toBe(before);
    expect(exerciseOf(cfg()).plan?.cardio).toMatchObject({ perWeek: 2, easyMins: 30 });
  });
  it('Study: an unchanged plan keeps its own minutes each day; one taken off goes, even the first; a cleared exam goes', () => {
    const subjects: F.SubjectDraft[] = [
      { ...F.subjectDraft(), name: 'A', target: 'daily', mins: 60, preset: 'custom', days: [1, 2], exam: '2027-03-01' },
      { ...F.subjectDraft(), name: 'B', target: 'weekly', mins: 180 },
    ];
    expect(F.saveArea('study', { subjects, gone: [] })).toBeNull();
    // Monday 60, Tuesday 30 (as Settings can make it).
    const a = studyPlans()[0];
    if (!a) throw new Error('no plan');
    a.days = [0, 60, 30, 0, 0, 0, 0];
    F._resetFlowForTest();
    let back = F.draftOf('study');
    expect(F.saveArea('study', back)).toBeNull();
    expect(studyPlans()[0]?.days).toEqual([0, 60, 30, 0, 0, 0, 0]);
    // The exam date cleared on A: that exam goes.
    F._resetFlowForTest();
    back = F.draftOf('study');
    const [sa, sb] = back.subjects as [F.SubjectDraft, F.SubjectDraft];
    expect(F.saveArea('study', { subjects: [{ ...sa, exam: '' }, sb], gone: [] })).toBeNull();
    expect(studyPlans()[0]?.exams.filter((e) => e.date >= '2026-12-01')).toEqual([]);
    // A, the first plan, taken off: only B is left, with its own id.
    F._resetFlowForTest();
    back = F.draftOf('study');
    const b = back.subjects[1] as F.SubjectDraft;
    expect(F.saveArea('study', { subjects: [b], gone: [sa.id ?? ''] })).toBeNull();
    expect(studyPlans().map((p) => p.name)).toEqual(['B']);
    // A new subject never takes over a plan that is someone else's.
    F._resetFlowForTest();
    back = F.draftOf('study');
    expect(
      F.saveArea('study', {
        subjects: [{ ...F.subjectDraft(), name: 'C', target: 'weekly', mins: 60 }, ...back.subjects],
        gone: [],
      }),
    ).toBeNull();
    expect(studyPlans().map((p) => p.name)).toEqual(['B', 'C']);
  });
});
