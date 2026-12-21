// Phase L2: Settings grouped by area, a short first run (a name and the areas), each area's own set-up on its tab,
// and the L1 round 2 review's carry-over (day pages, Plan week's week, the nits). Made-up data only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { areaOfTab, displayName, initialOf, needsSetup, toFinish } from '../../src/app/lib/areas.ts';
import { dayPageShown, timeline } from '../../src/app/lib/dated.ts';
import { setSuggestions, suggestionsOn } from '../../src/app/lib/diet.ts';
import { allDocs, cfg } from '../../src/app/lib/docs.ts';
import { shuffleIdea } from '../../src/app/lib/ideas.ts';
import { IDEAS } from '../../src/app/lib/storage.ts';
import { exerciseOf } from '../../src/shared/model/exerciseplan.ts';
import * as files from '../../src/app/lib/changes/files.ts';
import * as plan from '../../src/app/lib/changes/plan.ts';
import {
  answersNow,
  SET_UP,
  setCardio,
  setUpDiet,
  setUpExercise,
  setUpPlanner,
  setUpStudy,
} from '../../src/app/lib/changes/setup.ts';
import * as exCh from '../../src/app/lib/changes/exercise.ts';
import * as goalsCh from '../../src/app/lib/changes/goals.ts';
import { commit } from '../../src/app/lib/changes/dated.ts';
import { defaultCardio } from '../../src/shared/model/cardio.ts';
import { buildPlan, chosenAreas, defaultAnswers, plannerFrom, plannerSchedule } from '../../src/app/lib/setup.ts';
import { plansOn, studyPlans } from '../../src/app/lib/studyplans.ts';
import { followHash, hashOf, openDay, PAGES, parseHash, runUndo, setUi, toastMsg, ui } from '../../src/app/lib/ui.ts';
import { carryForward, FMT, unknownTo } from '../../src/shared/model/carry.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { versionOn } from '../../src/shared/model/history.ts';
import type { Block, Cfg, Setup, SetupArea } from '../../src/shared/model/types.ts';
import { cleanCfg, cleanName, cleanSetup } from '../../src/shared/model/validate.ts';
import { MON, useDocs } from '../fixtures.ts';

/* ----- the screens (rendered to HTML; the test type-check has no JSX, so they are loaded by path) ----- */
type Screen = FunctionComponent<Record<string, unknown>>;
const V: Record<string, Screen> = {};
async function load(file: string, name: string): Promise<void> {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
  )) as Record<string, Screen>;
  V[name] = m[name] as Screen;
}
const html = (name: string, props: Record<string, unknown> = {}): string =>
  renderToStaticMarkup(createElement(V[name] as Screen, props));

const WED = addD(MON, 9); // a Wednesday, the plan's second week
const MON2 = addD(MON, 7);
const ALL: Setup = { todo: ['exercise', 'study', 'diet', 'planner'], planner: true, nudge: true };
/** A new person's plan as first run leaves it: every area chosen and still to set up. */
const fresh = (more: (c: Cfg) => void = () => {}): void =>
  useDocs({}, (c) => {
    c.settings.setup = { ...ALL, todo: [...ALL.todo] };
    more(c);
  });

beforeAll(async () => {
  await load('views/setup/AreaSetup.tsx', 'AreaSetup');
  await load('views/settings/index.tsx', 'More');
  await load('views/You.tsx', 'YouTab');
  await load('components/Tabs.tsx', 'Tabs');
  await load('views/PlanWeek.tsx', 'PlanWeekPage');
  await load('views/Today.tsx', 'Today');
  await load('views/train/Home.tsx', 'ExerciseDayPage');
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${WED}T10:00:00`));
  useDocs();
  setUi({ date: WED, tab: 'today', settings: false, morePage: null, workout: false, sheet: null });
});
afterEach(() => vi.useRealTimers());

describe('the stored name and set-up state', () => {
  it('reads a plan from before as fully set up, with Planner on and no name (existing users never re-run set-up)', () => {
    const old = JSON.parse(JSON.stringify(defaultCfg())) as { settings: Record<string, unknown> };
    delete old.settings.name;
    delete old.settings.setup;
    const c = cleanCfg(old);
    expect(c.settings.setup).toEqual({ todo: [], planner: true, nudge: true });
    expect(c.settings.name).toBe('');
    expect(toFinish(c)).toEqual([]);
    for (const a of ['exercise', 'study', 'diet', 'planner'] as const) expect(needsSetup(a, c), a).toBe(false);
  });
  it('keeps only known areas, each once, in order; a name is one trimmed line of at most 40', () => {
    expect(cleanSetup({ todo: ['diet', 'nope', 'exercise', 'diet', 7], planner: false, nudge: 0 })).toEqual({
      todo: ['exercise', 'diet'],
      planner: false,
      nudge: true,
    });
    expect(cleanSetup('junk')).toEqual({ todo: [], planner: true, nudge: true });
    expect(cleanName('  Sam\u0000 \n')).toBe('Sam');
    expect(cleanName('x'.repeat(60))).toHaveLength(40);
    expect(cleanName(42)).toBe('');
  });
  it('never cuts a name inside an emoji or letter, and keeps it to one line (L2 r1 #6)', () => {
    const family = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}', // one emoji of 8 UTF-16 units
      flag = '\u{1F1EC}\u{1F1E7}'; // one flag, 4 units
    // 38 letters and a 2-unit emoji would be cut in half at 40 units: the emoji goes whole.
    expect(cleanName(`${'a'.repeat(39)}\u{1F600}`)).toBe('a'.repeat(39));
    expect(cleanName(`${'b'.repeat(36)}${family}`)).toBe('b'.repeat(36));
    expect(cleanName(`${'c'.repeat(36)}${flag}x`)).toBe(`${'c'.repeat(36)}${flag}`);
    // An accent typed as its own character stays with its letter.
    expect(cleanName(`${'d'.repeat(39)}e\u0301`)).toBe('d'.repeat(39));
    for (const x of ['Sam', `Sam${family}`, 'Zoë']) expect(cleanName(x)).toBe(x);
    // Line and paragraph separators and control characters are not part of a name.
    expect(cleanName('Sam\u2028Lee\u2029x\u0085y\u009b\u202ez')).toBe('Sam Lee x y z');
    // With no Intl.Segmenter (an older phone), a cut still never splits a pair.
    const Seg = Intl.Segmenter;
    try {
      // biome-ignore lint/suspicious/noExplicitAny: removing the API on purpose
      (Intl as any).Segmenter = undefined;
      expect(cleanName(`${'a'.repeat(39)}\u{1F600}`)).toBe('a'.repeat(39));
      expect(cleanName('Sam\u2028Lee')).toBe('Sam Lee');
    } finally {
      // biome-ignore lint/suspicious/noExplicitAny: putting it back
      (Intl as any).Segmenter = Seg;
    }
  });
  it('is carried over an older app’s save (format 6), which never knew it', () => {
    const s = cleanCfg({ ...defaultCfg(), settings: { ...defaultCfg().settings, name: 'Sam', setup: ALL } });
    const old = JSON.parse(JSON.stringify(s)) as { settings: Record<string, unknown> };
    delete old.settings.name;
    delete old.settings.setup;
    // Phase L3 (format 8) adds the work hours and set-up's food (screens r1), and the follow-ups (format 9) the set-up's
    // history entries, which a format 6 save can't know either.
    expect(unknownTo('cfg', 6)).toEqual([
      'name',
      'setup',
      'work',
      'lastName',
      'tint',
      'sex',
      'festive',
      'units',
      'calc',
      'born',
      'hideNumbers',
      'pausedPlans',
      'studyMonth',
      'macroBy',
      'health',
      'homeKit',
      'homeDbMax',
      'setup.food',
      'setup.past',
      'setup.flow',
      'habit.when',
      'trainer.sport',
      'trainer.kit',
      'split.kit',
      'health.asthma',
    ]);
    expect(FMT).toBe(24);
    const back = cleanCfg(carryForward('cfg', old, s, unknownTo('cfg', 6)));
    expect(back.settings.name).toBe('Sam');
    expect(back.settings.setup).toEqual(ALL);
  });
  it('leaves the name out of a profile file, and a profile loaded over a plan keeps the person’s own', () => {
    useDocs({}, (c) => {
      c.settings.name = 'Sam';
      c.settings.setup = { todo: ['diet'], planner: false, nudge: false };
    });
    const prof = JSON.parse(files.profileText(WED)) as { docs: { cfg: { data: Cfg } } };
    expect(prof.docs.cfg.data.settings.name).toBe('');
    expect(prof.docs.cfg.data.settings.setup).toEqual({ todo: [], planner: false, nudge: true });
    const other = cleanCfg({ ...defaultCfg(), settings: { ...defaultCfg().settings, name: 'Alex', setup: ALL } });
    const txt = JSON.stringify({ app: 'plan-tracker', kind: 'setup', v: 1, docs: { cfg: { t: 9, data: other } } });
    expect(files.restoreFrom(txt, WED).ok).toBe(true);
    expect(cfg().settings.name).toBe('Sam');
    expect(cfg().settings.setup).toEqual({ todo: ['diet'], planner: false, nudge: false });
  });
});

describe('first run: a name and the areas', () => {
  it('stores the name and every area chosen as still to set up', () => {
    const c = buildPlan({ ...defaultAnswers(), name: ' Sam ' });
    expect(c.settings.name).toBe('Sam');
    expect(c.settings.setup).toEqual({ ...ALL, flow: true });
    expect(cleanCfg(c)).toEqual(c);
  });
  it('leaves areas not chosen off, and with no Planner puts no waking, work or bedtime on the schedule', () => {
    const a = { ...defaultAnswers(), planner: false };
    a.track = { ...a.track, study: false, food: 'off' };
    expect(chosenAreas(a)).toEqual(['exercise']);
    const c = buildPlan(a);
    expect(c.settings.setup).toEqual({ todo: ['exercise'], planner: false, nudge: true, flow: true });
    expect(c.settings.track).toMatchObject({ train: true, study: false, food: 'off' });
    const labels = Object.values(c.schedule).flatMap((d) => d.map((b) => b.label));
    for (const x of ['Wake up', 'Work', 'Go to bed']) expect(labels, x).not.toContain(x);
    expect(labels).toContain('Gym session');
  });
  it('starts a new plan at 7,000 steps a day (the owner’s default for new people)', () => {
    const c = buildPlan(defaultAnswers());
    expect(c.settings.steps).toBe(7000);
    expect(c.habits[0]?.label).toBe('7,000 steps');
  });
});

describe('each area’s set-up, in place on its tab', () => {
  it('shows a tab’s card only while its area is on and still to set up', () => {
    fresh();
    expect(areaOfTab('gym')).toBe('exercise');
    expect(areaOfTab('today')).toBeNull();
    expect(needsSetup('diet')).toBe(true);
    expect(html('AreaSetup', { area: 'exercise' })).toContain('>Set up Exercise</h2>');
    expect(html('AreaSetup', { area: 'study' })).toContain('>Set up Study</h2>');
    expect(html('AreaSetup', { area: 'diet' })).toContain('>Set up Nutrition</h2>');
    // Planner's is on Plan week.
    expect(html('PlanWeekPage')).toContain('>Set up Planner</h2>');
    expect(html('PlanWeekPage')).not.toContain('Plan the week as');
    // Switched off: no card, nothing to finish.
    fresh((c) => {
      c.settings.track.food = 'off';
    });
    expect(needsSetup('diet')).toBe(false);
    expect(toFinish()).toEqual(['exercise', 'study', 'planner']);
  });
  it('starts each card from the plan as it is (the class too)', () => {
    fresh((c) => {
      c.settings.lifts = 4;
      c.settings.className = 'Spin';
      c.settings.pilates = 2;
    });
    const h = html('AreaSetup', { area: 'exercise' });
    expect(h).toMatch(/Workouts a week<input[^>]*value="4"/);
    expect(h).toMatch(/Class name<input[^>]*value="Spin"/);
    // A class still called "Class" (the default plan's, once a week) is a class, not none.
    fresh();
    expect(answersNow(WED)).toMatchObject({ className: 'Class', classes: 1 });
  });
  it('Exercise: workouts a week, the class, steps (0 leaves them out) and a cardio plan, from today', () => {
    fresh();
    const a = {
      ...defaultAnswers(),
      lifts: 4,
      className: 'Spin',
      classes: 1,
      steps: 0,
      cardio: 3,
      cardioAct: 'cycle' as const,
    };
    expect(setUpExercise(a, WED).ok).toBe(true);
    const s = cfg().settings;
    // 0 steps hides the row and keeps the target, so it comes back as it was.
    expect(s).toMatchObject({ lifts: 4, className: 'Spin', pilates: 1, steps: 8000 });
    expect(s.show.steps).toBe(false);
    // Set up again with the card as it starts (steps hidden: 0), nothing about steps changes.
    plan.setTrack({ train: false });
    plan.setTrack({ train: true });
    expect(setUpExercise({ ...a, steps: 0 }, WED).ok).toBe(true);
    expect(cfg().settings.steps).toBe(8000);
    expect(exerciseOf(cfg()).plan?.cardio).toMatchObject({ perWeek: 3, acts: ['cycle'] });
    expect(s.setup?.todo).toEqual(['study', 'diet', 'planner']);
    // The past never changes.
    expect(versionOn(cfg(), MON).settings.lifts).toBe(3);
  });
  it('Study: the plan’s name, a daily target on chosen days, and the exam', () => {
    fresh();
    const exam = addD(WED, 60),
      a = {
        ...defaultAnswers(),
        planName: 'Course A',
        studyTarget: 'daily' as const,
        dailyMins: 45,
        studyDays: [1, 3, 5],
        exam,
        examName: 'Practice Exam',
      };
    expect(setUpStudy(a, WED).ok).toBe(true);
    const p = studyPlans()[0];
    expect(p).toMatchObject({ name: 'Course A', target: 'daily', days: [0, 45, 0, 45, 0, 45, 0] });
    expect(p?.exams).toMatchObject([{ name: 'Practice Exam', date: exam }]);
    expect(needsSetup('study')).toBe(false);
    // Set up again with the exam a day later: moved in place, never added twice.
    expect(setUpStudy({ ...a, exam: addD(exam, 1) }, WED).ok).toBe(true);
    expect(studyPlans()[0]?.exams).toMatchObject([{ name: 'Practice Exam', date: addD(exam, 1) }]);
  });
  // L5's Plans and exams page replaced L2's list: a daily plan whose days differ shows its weekly figure (L5 r1 #11),
  // still never one day's minutes as if every day had them (L2 r1 #5).
  it('Plans and exams: a daily plan with different minutes on each day shows its week, not one day (L2 r1 #5)', () => {
    useDocs({}, (c) => {
      c.settings.studyPlans = [
        { id: 'p1', name: 'Spanish', shade: 0, target: 'daily', week: 0, days: [0, 60, 30, 60, 30, 60, 0], exams: [] },
        { id: 'p2', name: 'Part A', shade: 1, target: 'daily', week: 0, days: [0, 45, 0, 45, 0, 0, 0], exams: [] },
      ];
    });
    setUi({ settings: true, morePage: 'studyset' });
    const h = html('More');
    expect(h).toContain('Daily · 4 h a week');
    expect(h).not.toContain('1 h a day');
    expect(h).toContain('Daily · 45 min · Mon, Wed');
  });
  it('Study: the old exam row shows the plan’s exam by its name, and its sheet moves the date without renaming', () => {
    fresh();
    const exam = addD(WED, 60);
    setUpStudy({ ...defaultAnswers(), planName: 'Course A', exam, examName: 'Practice Exam' }, WED);
    // Plans and exams lists each plan's exams (Targets and dates went on 14 Dec).
    setUi({ settings: true, morePage: 'studyset' });
    expect(html('More')).toContain('Practice Exam');
    // The sheet shows the exam's own name; saved as shown, only the date moves.
    A.saveExam('Practice Exam', addD(exam, 7), 'Practice Exam');
    expect(studyPlans()[0]).toMatchObject({
      name: 'Course A',
      exams: [{ name: 'Practice Exam', date: addD(exam, 7) }],
    });
  });
  it('Diet: the diet type, meal suggestions, MyFitnessPal and the targets', () => {
    fresh();
    const a = { ...defaultAnswers(), diet: 'vegan' as const, mealIdeas: false, protein: 120 };
    a.track = { ...a.track, food: 'mfp' };
    expect(setUpDiet(a, WED).ok).toBe(true);
    expect(cfg().settings).toMatchObject({ diet: 'vegan', protein: 120 });
    expect(cfg().settings.track.food).toBe('mfp');
    expect(suggestionsOn(cfg(), WED)).toBe(false);
    expect(needsSetup('diet')).toBe(false);
  });
  it('Planner: waking, work, bedtime and the gym’s times, keeping what is ticked', () => {
    fresh();
    const p = {
      ...plannerFrom(cfg().schedule),
      wake: '06:30',
      bed: '23:00',
      workDays: [2],
      workStart: '08:00',
      workEnd: '16:00',
      gymDays: [1, 6],
      gymWeekday: '17:30',
      gymWeekend: '09:00',
      gymMins: 45,
    };
    expect(setUpPlanner(p).ok).toBe(true);
    const mon = cfg().schedule[1] ?? [];
    expect(mon[0]).toMatchObject({ label: 'Wake up', s: '06:30' });
    expect(mon[mon.length - 1]).toMatchObject({ label: 'Go to bed', s: '23:00' });
    // The gym block keeps its id (and so its ticks), at the new time and length; Monday's work went to Tuesday.
    expect(mon.find((b) => b.kind === 'gym')).toMatchObject({ id: 'g', s: '17:30', e: '18:15' });
    expect(mon.some((b) => b.label === 'Work')).toBe(false);
    expect((cfg().schedule[2] ?? []).find((b) => b.label === 'Work')).toMatchObject({ s: '08:00', e: '16:00' });
    expect((cfg().schedule[6] ?? []).find((b) => b.kind === 'gym')).toMatchObject({ s: '09:00', e: '09:45' });
    // Study and the rest stay as they were.
    expect(mon.find((b) => b.id === 's')).toMatchObject({ s: '19:30', e: '21:00' });
    expect(needsSetup('planner')).toBe(false);
  });
  it('pre-fills Planner from the schedule, and drops the gym on days no longer chosen', () => {
    const sc: Record<number, Block[]> = {
      3: [
        { id: 'w', s: '07:15', e: '', label: 'Wake up', kind: 'note' },
        { id: 'x', s: '10:00', e: '16:00', label: 'Work', kind: 'note' },
        { id: 'g', s: '19:00', e: '20:15', label: 'Legs', kind: 'gym' },
        { id: 'b', s: '00:30', e: '', label: 'Go to bed', kind: 'note' },
      ],
    };
    const p = plannerFrom(sc);
    expect(p).toMatchObject({ wake: '07:15', bed: '00:30', workDays: [3], workStart: '10:00', gymDays: [3] });
    expect(p.gymMins).toBe(75);
    const next = plannerSchedule(sc, { ...p, gymDays: [4] }, true, () => 'n');
    expect(next[3]?.map((b) => b.label)).toEqual(['Wake up', 'Work', 'Go to bed']);
    expect(next[4]?.find((b) => b.kind === 'gym')).toMatchObject({ id: 'n', s: '19:00', e: '20:15' });
    // Bedtime after midnight stays last.
    expect(next[3]?.at(-1)).toMatchObject({ id: 'b', s: '00:30' });
  });
  it('has one Undo for the whole set-up, which brings the card back', () => {
    fresh();
    expect(A.finishSetup('diet', { ...defaultAnswers(), diet: 'pescatarian' })).toBe(true);
    expect(toastMsg).toBe('Nutrition is set up');
    expect(cfg().settings.diet).toBe('pescatarian');
    runUndo();
    expect(cfg().settings.diet).toBe('vegetarian');
    expect(needsSetup('diet')).toBe(true);
  });
});

/* Done with the answers as the card starts must leave the plan, and its dated history, exactly as they were. */
describe('Done with nothing changed keeps the plan as it is', () => {
  /** Everything stored (the plan with its dated history, the ideas, the days) but the set-up list, which Done is
   *  meant to change, and its entry in the dated history (follow-ups, 14 Dec: the set-up is dated). */
  const plain = (): string => {
    const all = JSON.parse(JSON.stringify(allDocs())) as Record<string, { data: unknown }>,
      c = all.cfg?.data as Cfg & { history?: { changes: { before: { settings?: Record<string, unknown> } }[] } };
    delete c.settings.setup;
    if (c.history) {
      for (const ch of c.history.changes) {
        delete ch.before.settings?.setup;
        if (ch.before.settings && !Object.keys(ch.before.settings).length) delete ch.before.settings;
      }
      c.history.changes = c.history.changes.filter((ch) => Object.keys(ch.before).length);
      if (!c.history.changes.length && !('ledger' in c.history)) delete c.history;
    }
    return JSON.stringify([Object.entries(all).map(([k, v]) => [k, v.data]), localStorage.getItem(IDEAS)]);
  };
  // The meal ideas chosen for the week live on the phone: Done must keep them (a shuffle included).
  beforeEach(() => {
    const m = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
    });
  });
  afterEach(() => vi.unstubAllGlobals());
  const withIdeas = (): void => {
    shuffleIdea(WED, 'dinner');
    expect(localStorage.getItem(IDEAS)).toContain('dinner');
  };
  const doneAsIs = (area: SetupArea): void => {
    const o = area === 'planner' ? setUpPlanner(plannerFrom(cfg().schedule)) : SET_UP[area](answersNow(WED), WED);
    expect(o.ok, area).toBe(true);
  };
  const AREAS: SetupArea[] = ['exercise', 'study', 'diet', 'planner'];
  /** Awkward plans: per-day study minutes, several cardio activities, a class called "Class", work hours that differ
   *  by day, steps and weigh-ins left out, MyFitnessPal, a dated training goal and an exam. Made up. */
  const awkward = (): void => {
    fresh((c) => {
      c.goals = { v: 1, training: { kind: 'ongoing' }, study: { kind: 'ongoing' }, eating: { kind: 'ongoing' } };
      c.settings.className = 'Class';
      c.settings.pilates = 1;
      c.settings.show.steps = false;
      c.settings.track.food = 'mfp';
      c.settings.track.kcal = false;
      c.settings.diet = 'vegan';
      c.settings.weighDays = [];
      c.settings.studyPlans = [
        {
          id: 'p1',
          name: 'Spanish',
          shade: 0,
          target: 'daily',
          week: 290,
          days: [0, 60, 30, 60, 30, 60, 0],
          exams: [
            { id: 'e0', name: 'Part A', date: addD(MON, 1) },
            { id: 'e1', name: 'Practice Exam', date: addD(WED, 40) },
          ],
        },
        { id: 'p2', name: 'Course B', shade: 1, target: 'weekly', week: 95, days: [0, 0, 0, 0, 0, 0, 0], exams: [] },
      ];
      c.schedule[2] = [
        { id: 'w2', s: '06:15', e: '', label: 'Wake up', kind: 'note' },
        { id: 'k2', s: '08:00', e: '16:00', label: 'Work', kind: 'note' },
        { id: 'g2', s: '17:00', e: '17:40', label: 'Legs', kind: 'gym' },
        { id: 'b2', s: '22:00', e: '', label: 'Go to bed', kind: 'note' },
      ];
      c.schedule[5] = [
        { id: 'w5', s: '07:30', e: '', label: 'Wake up', kind: 'note' },
        { id: 'k5', s: '09:00', e: '13:00', label: 'Work', kind: 'note' },
        { id: 'b5', s: '23:45', e: '', label: 'Go to bed', kind: 'note' },
      ];
      c.schedule[6] = [
        { id: 'g6', s: '10:00', e: '11:30', label: 'Gym session', kind: 'gym' },
        { id: 'b6', s: '00:30', e: '', label: 'Go to bed', kind: 'note' },
      ];
    });
    expect(
      exCh.saveCardio(
        {
          ...defaultCardio(MON),
          acts: ['run', 'swim'],
          perWeek: 4,
          fixed: [{ id: 'c1', day: 2, act: 'swim', type: 'easy', mins: 40 }],
        },
        MON,
      ).ok,
    ).toBe(true);
    expect(goalsCh.setTrainingWeeks(12, MON)).toEqual({ ok: true });
    commit(setSuggestions(cfg(), false, MON));
  };
  for (const area of AREAS) {
    it(`${area}: the default plan`, () => {
      fresh();
      withIdeas();
      const before = plain();
      doneAsIs(area);
      expect(plain()).toBe(before);
      expect(needsSetup(area)).toBe(false);
    });
    it(`${area}: an awkward plan`, () => {
      awkward();
      withIdeas();
      const before = plain();
      doneAsIs(area);
      expect(plain()).toBe(before);
      expect(needsSetup(area)).toBe(false);
    });
  }
  it('Study: per-day minutes stay when only the name changes, and new days get the most', () => {
    awkward();
    expect(setUpStudy({ ...answersNow(WED), planName: 'Spanish B' }, WED).ok).toBe(true);
    expect(studyPlans()[0]).toMatchObject({ name: 'Spanish B', days: [0, 60, 30, 60, 30, 60, 0] });
    expect(setUpStudy({ ...answersNow(WED), studyDays: [1, 2, 3, 6] }, WED).ok).toBe(true);
    expect(studyPlans()[0]?.days).toEqual([0, 60, 30, 60, 0, 0, 60]);
    expect(setUpStudy({ ...answersNow(WED), dailyMins: 45 }, WED).ok).toBe(true);
    expect(studyPlans()[0]?.days).toEqual([0, 45, 45, 45, 0, 0, 45]);
    // The past keeps the plan it had.
    expect(plansOn(MON)[0]?.days).toEqual([0, 60, 30, 60, 30, 60, 0]);
  });
  it('Cardio: the activities stay unless the activity changes; clearing the class stops it', () => {
    awkward();
    setCardio(5, 'run', WED);
    expect(exerciseOf(cfg()).plan?.cardio).toMatchObject({ perWeek: 5, acts: ['run', 'swim'] });
    setCardio(5, 'cycle', WED);
    expect(exerciseOf(cfg()).plan?.cardio).toMatchObject({ perWeek: 5, acts: ['cycle'] });
    expect(setUpExercise({ ...answersNow(WED), className: '' }, WED).ok).toBe(true);
    expect(cfg().settings.pilates).toBe(0);
  });
  it('Planner: work changed on the card keeps waking and bedtime as each day had them', () => {
    awkward();
    expect(setUpPlanner({ ...plannerFrom(cfg().schedule), workStart: '08:30' }).ok).toBe(true);
    const fri = cfg().schedule[5] ?? [];
    expect(fri.find((b) => b.label === 'Wake up')).toMatchObject({ id: 'w5', s: '07:30' });
    expect(fri.find((b) => b.label === 'Go to bed')).toMatchObject({ id: 'b5', s: '23:45' });
    expect(fri.find((b) => b.label === 'Work')).toMatchObject({ s: '08:30' });
  });
});

describe('areas switched off and on again', () => {
  it('brings an area’s set-up card back when it is switched on again, Planner too', () => {
    useDocs();
    expect(toFinish()).toEqual([]);
    plan.setTrack({ study: false });
    expect(needsSetup('study')).toBe(false);
    plan.setTrack({ study: true });
    expect(needsSetup('study')).toBe(true);
    plan.setTrack({ food: 'off' });
    plan.setTrack({ food: 'mfp' });
    expect(needsSetup('diet')).toBe(true);
    plan.setPlanner(false);
    expect(cfg().settings.setup?.planner).toBe(false);
    plan.setPlanner(true);
    expect(toFinish()).toEqual(['study', 'diet', 'planner']);
    // Other switches bring nothing back.
    plan.setTrack({ habits: false });
    plan.setTrack({ habits: true });
    expect(toFinish()).toEqual(['study', 'diet', 'planner']);
  });
  it('hides Wake up, Work and Go to bed on Today while Planner is off, keeping them for when it is on (L2 r1 #2)', () => {
    useDocs();
    const TUE = addD(WED, -1),
      labels = (d: string): string[] => timeline(d).flatMap((x) => ('b' in x && x.b ? [x.b.label] : [])),
      planner = ['Wake up', 'Work', 'Go to bed'];
    for (const x of planner) expect(labels(WED), x).toContain(x);
    const kept = JSON.stringify(cfg().schedule);
    plan.setPlanner(false);
    // Today, a day gone by and a day to come: the Planner's blocks go; the gym and study stay.
    for (const d of [WED, TUE, addD(WED, 1)]) for (const x of planner) expect(labels(d), `${d} ${x}`).not.toContain(x);
    expect(labels(WED)).toEqual(expect.arrayContaining(['Gym session', 'Study']));
    expect(html('Today')).not.toContain('Go to bed');
    // Kept as they were, and back once Planner is on again.
    expect(JSON.stringify(cfg().schedule)).toBe(kept);
    // Back on, it is to set up again (its card starts from these times): until then nothing made up shows from today
    // (first-run review, 14 Dec); once done, they are back.
    plan.setPlanner(true);
    for (const x of planner) expect(labels(WED), x).not.toContain(x);
    plan.setUpDone('planner');
    for (const x of planner) expect(labels(WED), x).toContain(x);
    expect(html('Today')).toContain('Go to bed');
  });
  it('keeps how food is logged when Diet is switched off and on again (L2 r1 #4)', () => {
    useDocs({}, (c) => {
      c.settings.track.food = 'mfp';
    });
    A.setArea('diet', false);
    expect(cfg().settings.track.food).toBe('off');
    A.setArea('diet', true);
    expect(cfg().settings.track.food).toBe('mfp');
    // Off on one day and on again days later.
    A.setArea('diet', false);
    vi.setSystemTime(new Date(`${addD(WED, 3)}T10:00:00`));
    A.setArea('diet', true);
    expect(cfg().settings.track.food).toBe('mfp');
    // Ticking meals stays ticking meals.
    plan.setTrack({ food: 'meals' });
    vi.setSystemTime(new Date(`${addD(WED, 5)}T10:00:00`));
    A.setArea('diet', false);
    A.setArea('diet', true);
    expect(cfg().settings.track.food).toBe('meals');
    // With the changes compacted away, the frozen days' areas say how food was logged.
    const ledger = {
      from: MON,
      until: MON2,
      days: {},
      targets: { [MON]: [100, 2000, 250, 70, 30, 1 | 128, 150, 1] },
      weeks: {},
    };
    expect(plan.lastFood({ ...cfg(), history: { v: 1, changes: [], ledger } } as Cfg)).toBe('mfp');
  });
  it('hides Plan week, its row on Today and the Planner group while Planner is off', () => {
    useDocs({}, (c) => {
      c.settings.setup = { todo: [], planner: false, nudge: true };
    });
    expect(html('Today')).not.toContain('id="yd-week"');
    setUi({ settings: true, morePage: null });
    expect(html('More')).not.toContain('>Planner</h2>');
  });
});

describe('Today’s set-up card (combined review, 14 Dec)', () => {
  it('offers the first area to set up, the others as rows, and Later hides it for good', () => {
    fresh();
    const h = html('Today');
    expect(h).toMatch(/>Set up Exercise</);
    for (const x of ['Study', 'Nutrition', 'Your week']) expect(h, x).toContain(`>${x}<`);
    A.hideSetupNudge();
    expect(html('Today')).not.toContain('Set up Exercise');
    // The cards stay on their tabs.
    expect(needsSetup('diet')).toBe(true);
  });
});

describe('Settings: one row per area, each opening one page with all its settings (combined review, 14 Dec)', () => {
  it('has a row per area that is on, with its value, then the app and your data', () => {
    useDocs({}, (c) => {
      c.settings.className = 'Spin';
      c.settings.pilates = 1;
    });
    setUi({ settings: true, morePage: null });
    const h = html('More');
    const heads = [...h.matchAll(/<h2 class="over" id="st-[a-z]+">([^<]+)<\/h2>/g)].map((m) => m[1]);
    expect(heads).toEqual(['Your plan', 'App', 'Your data']);
    for (const [row, value] of [
      ['Exercise', '[^<]* · Spin, 1 a week'],
      // The protein target only with Track macros (18 Dec); this plan ticks meals.
      ['Nutrition', 'Vegetarian'],
      ['Study', '1 plan'],
      ['Your week', '[^<]+'],
      ['Habits', '\\d+ habits?'],
      ['What you track', '4 of 4 areas'],
      ['Appearance', 'Berry · Auto'],
      ['Your name', 'Not set'],
    ])
      expect(h, row).toMatch(new RegExp(`>${row}</span></span><span class="val num">${value}<`));
    for (const x of ['Notification settings', 'Add to Calendar', 'Backup, export and delete', 'Privacy', 'Sign out'])
      expect(h, x).toContain(`>${x}<`);
    // Seasonal fun is no longer a switch (festive mode, 15 Dec).
    expect(h).not.toContain('Seasonal fun');
    // One home each: Delete all my data only in Backup, export and delete; no Targets and dates or Goals rows.
    for (const x of ['Delete all my data', 'Targets and dates', 'Goals', 'Weight training'])
      expect(h, x).not.toContain(`>${x}<`);
    setUi({ settings: true, morePage: 'data' });
    expect(html('More')).toContain('>Delete all my data<');
  });
  it('shows an area’s row only while it is on', () => {
    useDocs({}, (c) => {
      c.settings.track.train = false;
      c.settings.track.study = false;
      c.settings.track.food = 'off';
    });
    setUi({ settings: true, morePage: null });
    const h = html('More');
    for (const x of ['Exercise', 'Study', 'Nutrition']) expect(h, x).not.toContain(`>${x}</span>`);
    expect(h).toContain('>Your week</span>');
    expect(h).toMatch(/>What you track<\/span><\/span><span class="val num">1 of 4 areas</);
  });
  it('each area’s page holds its settings, the old pages’ values included', () => {
    useDocs();
    const page = (k: string): string => {
      setUi({ settings: true, morePage: k });
      return html('More');
    };
    const ex = page('exercise');
    for (const x of ['Your programme', 'Cardio and classes', 'Activity minutes a week'])
      expect(ex, x).toContain(`>${x}<`);
    // Steps live on Habits; brisk minutes are in Exercise, and on Habits only while Exercise is off, so they can
    // still be reached (programme review H2; 15 Dec decisions).
    const hb = page('habits');
    expect(hb).toContain('>Steps<');
    expect(hb).not.toContain('Activity minutes a week');
    const nu = page('nutrition');
    for (const x of ['Diet', 'Meals']) expect(nu, x).toContain(`>${x}<`);
    // Targets only with Track macros (18 Dec).
    expect(nu).not.toContain('>Protein a day<');
    // Meal suggestions and preferences are on Diet's page only (one home each).
    expect(nu).not.toContain('Meal suggestions');
    expect(page('diettype')).toContain('Meal suggestions');
    const pg = page('programme');
    for (const x of ['Change programme', 'Workouts', 'Rules for every session', 'How long it runs'])
      expect(pg, x).toContain(`>${x}<`);
    const st = page('studyset');
    for (const x of ['Add an exam', 'Add a plan', 'How long study runs', 'Study subjects'])
      expect(st, x).toContain(`>${x}<`);
    expect(page('schedule')).toContain('>Work<');
    // An old trainer address opens Change programme, from any of the tab's names (programme review M5).
    for (const h of ['#exercise/trainer', '#gym/trainer', '#train/trainer'])
      expect(parseHash(h)?.morePage, h).toBe('split');
    const tr = page('track');
    for (const x of ['Plan', 'Your goal']) expect(tr, x).toContain(`>${x}<`);
  });
  it('the old addresses still open a page: their own, or where their settings went', () => {
    for (const k of ['track', 'schedule', 'workouts', 'meals', 'mealprefs', 'habits'])
      expect(parseHash(`#more/${k}`)?.morePage, k).toBeTruthy();
    expect(parseHash('#more/look')?.morePage).toBe('habits');
    expect(parseHash('#more/trainer')?.morePage).toBe('split');
    expect(parseHash('#more/weights')?.morePage).toBe('programme');
    expect(PAGES.split).toBe('Change programme');
    expect(PAGES.targets).toBeUndefined();
    expect(PAGES.goals).toBeUndefined();
  });
  it('changes the diet type from its page, from today', () => {
    A.setDietType('pescatarian');
    expect(cfg().settings.diet).toBe('pescatarian');
    expect(toastMsg).toBe('Diet: Pescatarian');
    runUndo();
    expect(cfg().settings.diet).toBe('vegetarian');
  });
});

describe('You shows the name', () => {
  // The owner's navigation (11 Dec): the initial is the You tab's icon (it was a button at the top of each tab).
  it('in place of the account, with its initial on the You tab', () => {
    useDocs({}, (c) => {
      c.settings.name = 'Sam';
    });
    expect(displayName()).toBe('Sam');
    expect(html('YouTab')).toContain('<b class="clip">Sam</b>');
    setUi({ tab: 'today' });
    expect(html('Tabs')).toMatch(/<span class="avt" aria-hidden="true">S<\/span>You<\/button>/);
    expect(initialOf('', 'alex@example.com')).toBe('A');
    expect(initialOf('élodie', '')).toBe('É');
    expect(initialOf('', '')).toBe('');
    plan.setName('  Alex  ');
    expect(cfg().settings.name).toBe('Alex');
  });
});

describe('L1 round 2 carry-over', () => {
  it('#1: refuses Diet for days to come, and both day pages before the plan began', () => {
    expect(dayPageShown('food', addD(WED, 2))).toBe(false);
    expect(dayPageShown('gym', addD(WED, 2))).toBe(true);
    expect(dayPageShown('food', MON2)).toBe(true);
    for (const t of ['gym', 'food'] as const) {
      expect(dayPageShown(t, '1999-01-01'), t).toBe(false);
      expect(dayPageShown(t, addD(MON, -1)), t).toBe(false);
    }
    // A day logged before a start moved later still opens.
    useDocs({ [addD(MON, -3)]: { food: [{ n: 'Testbar', kcal: 100, p: 10 }] } });
    expect(dayPageShown('food', addD(MON, -3))).toBe(true);
  });
  it('#2: a day page address for today opens the tab', () => {
    // The address bar, as the browser keeps it.
    const loc = { hash: '' };
    vi.stubGlobal('location', loc);
    vi.stubGlobal('history', {
      state: null,
      replaceState: (_s: unknown, _t: string, h: string) => {
        loc.hash = h;
      },
    });
    for (const [h, tab] of [
      [`#exercise/day/${WED}`, 'gym'],
      [`#diet/day/${WED}`, 'food'],
      [`#train/day/${WED}`, 'gym'],
    ] as const) {
      setUi({ tab: 'today', settings: false, morePage: null, date: MON2 });
      history.replaceState(null, '', h);
      followHash();
      expect(ui, h).toMatchObject({ tab, settings: false, morePage: null, date: WED });
      expect(location.hash, h).toBe(tab === 'gym' ? '#exercise' : '#diet');
    }
    // Another day still opens its page.
    history.replaceState(null, '', `#diet/day/${MON2}`);
    followHash();
    expect(ui).toMatchObject({ settings: true, morePage: 'dietday', date: MON2 });
    vi.unstubAllGlobals();
  });
  it('#3: a class not gone to on a day gone by says nothing was logged, and its toast says class', () => {
    useDocs({ [MON2]: { gym: { choice: 'pilates' } } });
    openDay('gym', MON2);
    A.train('');
    expect(toastMsg).toBe('Class cleared');
    const h = html('ExerciseDayPage');
    expect(h).toContain('>Nothing logged<');
    expect(h).not.toContain('No sets logged');
    expect(h).not.toMatch(/>Planned</);
  });
  it('#5: a workout chosen ahead reads "Planned" on its row, as the day’s row under it', () => {
    const FRI = addD(WED, 2);
    useDocs({ [FRI]: { gym: { choice: 'upper' } } }, (c) => {
      c.schedule[5] = [{ id: 'gf', s: '18:00', e: '19:00', label: 'Gym session', kind: 'gym' }];
    });
    setUi({ date: FRI });
    const h = html('Today');
    expect(h).not.toContain('Not finished');
    expect(h).toMatch(/Until 19:00 · Planned</);
  });
  it('#7: on day one, something on now keeps its button near the top: one step, and the old plan’s note under it', () => {
    const MON3 = addD(MON, 14);
    vi.setSystemTime(new Date(`${MON3}T19:40:00`));
    useDocs({}, (c) => {
      c.settings.start = MON3;
    });
    setUi({ date: MON3 });
    const h = html('Today');
    expect(h).toContain('>Start here<');
    expect(h.match(/<li class="[^"]*"><span class="tick/g) ?? []).toHaveLength(1);
    expect(h).toMatch(/>\d more</);
    // At another time, with nothing on now, two steps as before.
    vi.setSystemTime(new Date(`${MON3}T08:00:00`));
    expect(html('Today').match(/<li class="[^"]*"><span class="tick/g) ?? []).toHaveLength(2);
  });
  it('#6: Plan week keeps its week in its address', () => {
    const next = addD(MON2, 7);
    expect(parseHash(`#today/plan/${next}`)).toEqual({
      tab: 'today',
      settings: true,
      morePage: 'planweek',
      week: next,
    });
    // Any day of the week reads as its Monday; a bad date names nothing.
    expect(parseHash(`#today/plan/${addD(next, 3)}`)?.week).toBe(next);
    expect(parseHash('#today/plan/2026-02-30')).toBeNull();
    expect(hashOf({ tab: 'today', settings: true, morePage: 'planweek', week: next })).toBe(`#today/plan/${next}`);
    expect(hashOf({ tab: 'today', settings: true, morePage: 'planweek', week: MON2 })).toBe('#today/plan');
  });
});
