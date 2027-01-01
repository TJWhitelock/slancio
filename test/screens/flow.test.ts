// First run phase 1 (owner's decisions, 15 Dec 16:29; Fable's first-run review): one set-up flow after About you, in
// the order Exercise → Nutrition → Study → Your week, with nothing chosen for the person. Made-up people only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { proteinWeek } from '../../src/app/lib/dated.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { suggestTargets } from '../../src/app/lib/setup.ts';
import { studyPlans } from '../../src/app/lib/studyplans.ts';
import * as A from '../../src/app/lib/actions.ts';
import { useDocs } from '../fixtures.ts';
import { exerciseOf } from '../../src/shared/model/exerciseplan.ts';
import { ABLE, withAble } from '../setupd/helpers.ts';
import { runExp } from '../runexp.ts';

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
    expect([cfg().habits.length > 0, s.brisk, s.kcal, s.protein, s.carbs, s.fat, s.fibre]).toEqual([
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
  it('a new plan, in the order Your day, Exercise, Nutrition, Study (set-up audit C2)', async () => {
    await fresh();
    expect(F.inFlow()).toBe(true);
    expect(F.flowAreas()).toEqual(['planner', 'exercise', 'diet', 'study']);
    expect(F.flowAt()).toBe('planner');
  });
  it('only the areas chosen', async () => {
    await fresh({ exercise: false, study: true, diet: false, planner: true });
    expect(F.flowAreas()).toEqual(['planner', 'study']);
    expect(F.flowAt()).toBe('planner');
  });
  it('not a plan already set up (an import or an existing plan)', () => {
    useDocs();
    F._resetFlowForTest();
    expect(F.inFlow()).toBe(false);
  });
});

describe('Exercise', () => {
  beforeEach(() => fresh());
  it('asks what to plan, where, lifting so far, main aim, the days and each workout’s length, saying what is missing', () => {
    const d = F.exDraft();
    // What do you want to plan? (Your week, 27 Dec): Weight training, Cardio or both, nothing picked.
    expect(F.problemOf('exercise', d)).toBe('Choose Weight training, Cardio or both');
    d.gym = true;
    expect(F.problemOf('exercise', d)).toBe('Choose where you train');
    d.place = 'home';
    // H5 (F2): at home, what there is to train with, never taken to be Nothing.
    expect(F.problemOf('exercise', d)).toBe('Choose what you have at home');
    d.kit = [];
    expect(F.problemOf('exercise', d)).toBe('Choose how much lifting you’ve done');
    d.level = 'new';
    expect(F.problemOf('exercise', d)).toBe('Choose your main aim');
    d.aim = 'general';
    expect(F.problemOf('exercise', d)).toBe('Choose the days you could lift');
    d.liftAvail = [1, 3, 5];
    // L3 (F2): the sessions a week, not set to start with.
    expect(F.problemOf('exercise', d)).toBe('Choose how many weight training sessions a week');
    d.lifts = 3;
    expect(F.problemOf('exercise', d)).toBe('Choose how long each workout lasts');
    d.liftMins = 30;
    // Set-up audit F9 (1 Jan): weight training alone meets no set sessions question.
    expect(F.problemOf('exercise', d)).toBeNull();
    // The split comes from the sessions a week: suggested, never asked.
    expect(F.fillExercise(d).split).toBe(F.suggested({ ...d, lifts: 3 }));
  });
  it('cardio alone: which, the run question, the days, the length and the longer one; no workouts', () => {
    const d: F.ExDraft = { ...F.exDraft(), ...ABLE, cardioSet: 'no' as const, cardio: 'yes' };
    expect(F.problemOf('exercise', d)).toBe('Choose at least one kind of cardio');
    d.cardioActs = ['run'];
    // C9: Run asks the running question first.
    expect(F.problemOf('exercise', d)).toBe('Choose your running experience');
    d.cardioExp = { ...d.cardioExp, run: runExp('30', '1y') };
    // G5 (Q2): the days you could do cardio, just above the sessions a week.
    expect(F.problemOf('exercise', d)).toBe('Choose the days you could do cardio');
    d.cardioAvail = [2, 4, 6];
    // L3 (F2): the sessions a week, not set to start with.
    expect(F.problemOf('exercise', d)).toBe('Choose how many cardio sessions a week');
    d.cardioPer = 2;
    expect(F.problemOf('exercise', d)).toBe('Choose how long each cardio session lasts');
    d.cardioMins = 45;
    expect(F.problemOf('exercise', d)).toBe('Choose a day for the longer one, or None');
    d.cardioLong = 6;
    expect(F.problemOf('exercise', d)).toBeNull();
    expect(F.saveArea('exercise', d)).toBeNull();
    expect(cfg().settings.lifts).toBe(0);
    // Two a week before it is changed; the longer one 1.5 times the usual, to 5 minutes (D10).
    expect(exerciseOf(cfg()).plan?.cardio).toMatchObject({
      acts: ['run'],
      perWeek: 2,
      easyMins: 45,
      longMins: 65,
      longDay: 6,
    });
  });
  it('saves the split chosen and moves on to Nutrition; no steps unless chosen', () => {
    const d = {
      ...F.exDraft(),
      ...ABLE,
      cardioSet: 'no' as const,
      gym: true,
      liftAvail: [0, 1, 2, 3, 4, 5, 6],
      cardioAvail: [0, 1, 2, 3, 4, 5, 6],
      liftMins: 45 as const,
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
    expect(cfg().habits).toEqual([]);
    expect(F.flowAt()).toBe('planner');
  });
  it('Full body 1 from set-up is saved as plan version 1', () => {
    const d = {
      ...F.exDraft(),
      ...ABLE,
      cardioSet: 'no' as const,
      gym: true,
      liftAvail: [0, 1, 2, 3, 4, 5, 6],
      cardioAvail: [0, 1, 2, 3, 4, 5, 6],
      liftMins: 45 as const,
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
    expect(cfg().exercise).toMatchObject({ v: 1, split: { id: 'fb1' } });
  });
  it('opened again from the last look, it leaves the Steps habit as it was', () => {
    const d = {
      ...F.exDraft(),
      ...ABLE,
      cardioSet: 'no' as const,
      gym: true,
      liftAvail: [0, 1, 2, 3, 4, 5, 6],
      cardioAvail: [0, 1, 2, 3, 4, 5, 6],
      liftMins: 45 as const,
      gymTime: '18:00',
      lifts: 2,
      place: 'home' as const,
      kit: ['dumbbells' as const, 'bench' as const],
      level: 'new' as const,
      aim: 'general' as const,
    };
    expect(F.saveArea('exercise', d)).toBeNull();
    // A Steps habit added since (the habits pages, or Settings › Habits).
    cfg().settings.track.habits = true;
    cfg().habits = [{ k: 'hs', label: 'Steps', start: 'steps', t: 'count', goal: 7000 }];
    expect(F.saveArea('exercise', d)).toBeNull();
    expect([cfg().habits, cfg().settings.lifts]).toEqual([
      [{ k: 'hs', label: 'Steps', start: 'steps', t: 'count', goal: 7000 }],
      2,
    ]);
  });
});

describe('Nutrition', () => {
  beforeEach(() => fresh());
  it('asks the diet, allergies, how you log and targets', () => {
    const d = F.dietDraft();
    expect(F.problemOf('diet', d)).toBe('Choose what you eat');
    d.diet = 'any';
    expect(F.problemOf('diet', d)).toBe('Choose your allergies, or None');
    d.allergens = [];
    expect(F.problemOf('diet', d)).toBe('Choose how you’ll log food');
    // "Tick it's done" asks nothing about calories or protein (18 Dec), nor weigh-ins (owner, 20 Dec: with the
    // calculator only).
    d.food = 'meals';
    expect(F.problemOf('diet', d)).toBeNull();
    d.food = 'day';
    expect(F.problemOf('diet', d)).toBe('Choose a calorie and protein goal, or No goal');
    d.targets = 'own';
    expect(F.problemOf('diet', d)).toBe('Enter your calories and protein');
    d.kcal = 2100;
    d.protein = 120;
    expect(F.problemOf('diet', d)).toBeNull();
    // Saved with "Tick it's done", no goal is kept whatever was typed before.
    expect(F.saveArea('diet', { ...d, food: 'meals' })).toBeNull();
    expect([cfg().settings.protein, cfg().settings.kcal, cfg().settings.track.food]).toEqual([0, 0, 'meals']);
  });
  it('weigh-ins (with the calculator): once a week on the day chosen, weight tracked; never leaves none', () => {
    const d = {
      ...F.dietDraft(),
      diet: 'any' as const,
      allergens: [],
      food: 'day' as const,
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
        food: 'day',
        targets: 'none',
        weigh: 'never',
      }),
    ).toBeNull();
    const s = cfg().settings;
    expect([s.diet, s.kcal, s.protein, s.track.kcal, s.track.food]).toEqual(['vegan', 0, 0, false, 'mfp']);
    expect(s.mealPrefs.allergens).toEqual(['peanuts']);
    expect(cfg().settings.setup?.todo).not.toContain('diet');
  });
  it('Work them out: the calculator from the sex in About you, with its result', () => {
    const d = {
      ...F.dietDraft(),
      diet: 'any' as const,
      allergens: [],
      food: 'day' as const,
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
    expect(F.problemOf('diet', d)).toBe('Choose Lose, Keep steady or Gain');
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
      food: 'day' as const,
      targets: 'calc' as const,
      age: 16,
      height: 170,
      weight: 60,
      day: 'sit' as const,
      sessions: 1 as const,
      aim: 'keep' as const,
    };
    expect(F.problemOf('diet', d)).toBe('The calculator is for adults. Enter your own numbers or choose No targets');
  });
});

describe('Study', () => {
  beforeEach(() => fresh());
  it('asks for at least one subject, each with what it is, a target by day, week or month, and its time', () => {
    const d = F.studyDraft();
    expect(F.studyGaps(d)[0]?.problem ?? null).toBe('Add what you are studying');
    const x = F.subjectDraft();
    expect(F.subjectProblem(x)).toBe('Enter what you are studying');
    x.name = 'Course A';
    expect(F.subjectProblem(x)).toBe('Choose a target: a day, a week or a month');
    x.target = 'monthly';
    expect(F.subjectProblem(x)).toBe('Choose your study time a month');
    x.mins = 600;
    // The days, for a month or a week too (set-up audit C12).
    expect(F.subjectProblem(x)).toBe('Choose the days you study');
    x.target = 'daily';
    expect(F.subjectProblem(x)).toBe('Choose the days you study');
    x.days = F.PRESET_DAYS.weekdays;
    expect(F.subjectProblem(x)).toBeNull();
    // An exam date asks whether study stops at it (set-up audit C13).
    x.exam = '2027-06-01';
    expect(F.subjectProblem(x)).toBe('Choose whether study stops at the exam');
    x.until = 'on';
    expect(F.subjectProblem(x)).toBeNull();
    expect(F.studyGaps({ subjects: [x, { ...F.subjectDraft(), name: 'AWS' }], gone: [] })[0]?.problem ?? null).toBe(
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
      {
        ...F.subjectDraft(),
        name: 'AWS certification',
        target: 'weekly',
        mins: 180,
        preset: 'every',
        days: [0, 1, 2, 3, 4, 5, 6],
      },
      { ...F.subjectDraft(), name: 'Spanish', target: 'monthly', mins: 720, preset: 'weekends', days: [0, 6] },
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
  it('asks wake and bed, and whether you work set hours, optional (the gym is asked in Exercise, 20 Dec)', () => {
    const d = F.weekDraft();
    expect(F.weekGaps(d)[0]?.problem ?? null).toBe('Choose when you wake up');
    d.wake = '07:00';
    expect(F.weekGaps(d)[0]?.problem ?? null).toBe('Choose when you go to bed');
    d.bed = '23:00';
    expect(F.weekGaps(d)[0]?.problem ?? null).toBeNull();
    d.works = false;
    expect(F.weekGaps(d)[0]?.problem ?? null).toBeNull();
    d.works = true;
    // G2: the Pattern is asked first, unanswered.
    expect(F.weekGaps(d)[0]?.problem ?? null).toBe('Choose your work pattern.');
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
  it('switches it off and moves on; Your day can’t be dropped, nor the last area', () => {
    F.dropArea('exercise');
    expect(cfg().settings.track.train).toBe(false);
    expect(F.flowAreas()).toEqual(['planner', 'diet', 'study']);
    F.dropArea('planner');
    expect(F.flowAt()).toBe('planner');
    F.dropArea('diet');
    F.dropArea('study');
    expect(F.canDrop()).toBe(false);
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
});

describe('review fixes (15 Dec)', () => {
  beforeEach(() => fresh());
  it('Back always goes to the step before (18 Dec), and an area already saved opens with its answers', () => {
    expect(F.backFrom('diet')).toBe('exercise');
    expect(F.backFrom('exercise')).toBe('planner');
    expect(F.backFrom('planner')).toBeNull();
    const d = {
      ...F.exDraft(),
      ...ABLE,
      cardioSet: 'no' as const,
      gym: true,
      liftAvail: [0, 1, 2, 3, 4, 5, 6],
      cardioAvail: [0, 1, 2, 3, 4, 5, 6],
      liftMins: 45 as const,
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
      food: 'day' as const,
      targets: 'calc' as const,
      age: 110,
      height: 170,
      weight: 70,
      day: 'sit' as const,
      sessions: 1 as const,
      aim: 'keep' as const,
    };
    expect(F.problemOf('diet', d)).toBe('Check your age');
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
});

describe('phase 2 (15 Dec)', () => {
  beforeEach(() => fresh());
  it('a new plan has no meal options or exam taper', () => {
    expect(cfg()).not.toHaveProperty('meals');
    expect(cfg().settings.taper).toBe(false);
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
        food: 'day',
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
      ...ABLE,
      cardioSet: 'no' as const,
      gym: true,
      liftAvail: [0, 1, 2, 3, 4, 5, 6],
      cardioAvail: [0, 1, 2, 3, 4, 5, 6],
      liftMins: 45 as const,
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
    // Change on the split line picks another: saved with it.
    expect(F.saveArea('exercise', F.pickQuickSplit(d, 'ppl3'))).toBeNull();
    expect((cfg().exercise as { split?: { id: string } }).split?.id).toBe('ppl3');
  });
  it('a split not on offer is refused; a new lifter isn’t offered one marked not for beginners', () => {
    const d = {
      ...F.exDraft(),
      ...ABLE,
      cardioSet: 'no' as const,
      gym: true,
      liftAvail: [0, 1, 2, 3, 4, 5, 6],
      cardioAvail: [0, 1, 2, 3, 4, 5, 6],
      liftMins: 45 as const,
      gymTime: '18:00',
      lifts: 6,
      place: 'gym' as const,
      equip: 'mix' as const,
      level: 'new' as const,
      aim: 'general' as const,
    };
    // A new lifter has up to 3 a week; a split not on offer for them is never used.
    const f = F.fillExercise(d);
    expect(f.lifts).toBe(3);
    for (const k of F.splitChoices(f)) expect(F.fillExercise({ ...d, splitPick: k }).split).toBe(k);
    expect(F.fillExercise({ ...d, splitPick: 'ulfb3' }).split).toBe(f.split);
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
    liftAvail: [0, 1, 2, 3, 4, 5, 6],
    cardioAvail: [0, 1, 2, 3, 4, 5, 6],
    liftMins: 45 as const,
    place: 'gym' as const,
    equip: 'mix' as const,
    level: 'some' as const,
    aim: 'general' as const,
  };
  it('cardio: nothing unless chosen; Yes needs the kinds, then saves just those', async () => {
    await fresh({ exercise: true, diet: false, study: false, planner: false });
    const d = { ...F.exDraft(), ...ABLE, cardioSet: 'no' as const, gym: true, ...ex };
    // C9: with Run picked, the running question is answered.
    const ran = { cardioExp: withAble({ run: runExp('30', '1y') }) };
    expect(d.cardio).toBeNull();
    expect(F.problemOf('exercise', { ...d, cardio: 'yes' })).toBe('Choose at least one kind of cardio');
    expect(F.problemOf('exercise', { ...d, cardio: 'yes', cardioActs: ['run', 'swim'] })).toBe(
      'Choose your running experience',
    );
    // Batch G: runs and swims, each with its own count (not set to start with, L3) and usual length (optional): then
    // the longer one's day.
    expect(F.problemOf('exercise', { ...d, cardio: 'yes', cardioActs: ['run', 'swim'], ...ran })).toBe(
      'Choose how many sessions a week for Run',
    );
    expect(
      F.problemOf('exercise', {
        ...d,
        cardio: 'yes',
        cardioActs: ['run', 'swim'],
        ...ran,
        cardioPerAct: { run: 1, swim: 1 },
      }),
    ).toBe('Choose a day for the longer one, or None');
    expect(F.problemOf('exercise', { ...d, cardio: 'yes', cardioActs: ['run'], ...ran, cardioPer: 2 })).toBe(
      'Choose how long each cardio session lasts',
    );
    expect(
      F.saveArea('exercise', {
        ...d,
        cardio: 'yes',
        cardioActs: ['run', 'swim'],
        ...ran,
        cardioPer: 2,
        cardioPerAct: { run: 1, swim: 1 },
        cardioMins: 30,
        cardioLong: 'none',
      }),
    ).toBeNull();
    expect(exerciseOf(cfg()).plan?.cardio).toMatchObject({
      acts: ['run', 'swim'],
      perWeek: 2,
      easyMins: 30,
      noLong: true,
    });
    // Opened again and Cardio unticked: the plan this flow made goes.
    expect(F.saveArea('exercise', { ...d, cardio: 'no' })).toBeNull();
    expect(exerciseOf(cfg()).plan?.cardio ?? null).toBeNull();
  });
  it('cardio: Not now (or unanswered) leaves no cardio plan', async () => {
    await fresh({ exercise: true, diet: false, study: false, planner: false });
    const d = { ...F.exDraft(), ...ABLE, cardioSet: 'no' as const, gym: true, ...ex };
    d.split = F.suggested(d);
    expect(F.saveArea('exercise', { ...d, cardio: 'no' })).toBeNull();
    expect(exerciseOf(cfg()).plan?.cardio ?? null).toBeNull();
  });
});

describe('passing back through an area changes nothing (review, 18 Dec)', () => {
  beforeEach(() => fresh());
  afterEach(() => vi.unstubAllGlobals());
  it('Exercise: the workouts as edited are kept; only what changed is saved', () => {
    // This phone's storage: the gym time waits there for Your week (onboarding redesign, 20 Dec).
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => kept.set(k, v),
      removeItem: (k: string) => kept.delete(k),
    });
    const d = {
      ...F.exDraft(),
      ...ABLE,
      cardioSet: 'no' as const,
      gym: true,
      liftAvail: [0, 1, 2, 3, 4, 5, 6],
      cardioAvail: [0, 1, 2, 3, 4, 5, 6],
      liftMins: 45 as const,
      gymTime: '18:00',
      lifts: 3,
      place: 'gym' as const,
      equip: 'mix' as const,
      level: 'some' as const,
      aim: 'general' as const,
    };
    expect(F.saveArea('exercise', d)).toBeNull();
    // The person edits a workout after set-up.
    const k = Object.keys(cfg().workouts)[0] ?? '';
    (cfg().workouts[k] as { name: string }).name = 'My own A';
    const before = JSON.stringify(cfg().workouts);
    F._resetFlowForTest();
    const back = F.draftOf('exercise');
    expect(back).toMatchObject({ gym: true, lifts: 3, split: F.fillExercise(d).split });
    expect(F.saveArea('exercise', back)).toBeNull();
    expect(JSON.stringify(cfg().workouts)).toBe(before);
    // Cardio added on the way through: saved, the workouts still as they were.
    expect(
      F.saveArea('exercise', {
        ...back,
        cardio: 'yes',
        cardioActs: ['run'],
        cardioExp: withAble({ run: runExp('30', '1y') }),
        cardioGoal: ABLE.cardioGoal,
        cardioPer: 2,
        cardioMins: 30,
        cardioLong: 6,
      }),
    ).toBeNull();
    expect(JSON.stringify(cfg().workouts)).toBe(before);
    expect(exerciseOf(cfg()).plan?.cardio).toMatchObject({ perWeek: 2, easyMins: 30 });
  });
  it('Study: an unchanged plan keeps its own minutes each day; one taken off goes, even the first; a cleared exam goes', () => {
    const subjects: F.SubjectDraft[] = [
      {
        ...F.subjectDraft(),
        name: 'A',
        target: 'daily',
        mins: 60,
        preset: 'custom',
        days: [1, 2],
        exam: '2027-03-01',
        until: 'on',
      },
      { ...F.subjectDraft(), name: 'B', target: 'weekly', mins: 180, preset: 'every', days: [0, 1, 2, 3, 4, 5, 6] },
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
        subjects: [{ ...F.subjectDraft(), name: 'C', target: 'weekly', mins: 60, days: [1] }, ...back.subjects],
        gone: [],
      }),
    ).toBeNull();
    expect(studyPlans().map((p) => p.name)).toEqual(['B', 'C']);
  });
});
