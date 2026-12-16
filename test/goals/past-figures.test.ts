// The past never changes, on screen (I-int r3): every figure and label shown for a day or week gone by must come from
// the day's record, the dated readers or the plan's ledger, never the plan as it is now. Each screen is rendered to
// HTML over a long random history and compared:
// - after a change to the plan made today (no day or week before this week may change; I-int r4 #3);
// - after a change to the plan that starts in a later week (the live plan differs; no day up to today may change at all);
// - after compaction (days and weeks still open must not change; a day frozen into the ledger is shown read only, its
//   rows from its record, so on it everything but those rows and the buttons that change a day must stay: Today's
//   hero, ring and tiles, Eat's hero, tiles and week, Train, and each habit shown done keeps its name);
// - after the plan is saved and loaded again, after a second compaction (a day frozen already stays exactly as it was
//   shown, rows and all), and after another later change.
// Screens: Today, Eat (Diet) and Train (Exercise), and the day pages of Exercise and Diet (L1 r1), for every day up to
// today, the week view (Week review) and Plan week
// for every week, Study, Trends (every range; Progress's charts since Phase L1), the You tab (its last 12 weeks, this
// week and the 12-week trends; the owner's navigation, 11 Dec), the top bar of each tab, and the Logbook (You's second view, each day's stamps, each week good or not, the line's points and the
// shelf; J-int r1b #1), with an exam gone by or to come. The plan's edits cover every dated part: each number target,
// the areas tracked, the rows shown, the weigh-in days, the habits (added, removed, renamed, counted), the weekly
// schedule, the exam date and easing before it, the exercise plan (a split and the cardio plan, Phase L4), the study
// plans (L5), the diet type and meal suggestions (L6) and the work hours and one-off days (L3), with cardio sessions,
// meal tick times and real workout and cardio times logged; the later
// change also changes every one of them at once, and renames
// the workouts and the class (names are not dated, by the owner's decision: screens are compared with them set aside). Today's good weeks line (back into the days frozen) and
// a first day with nothing logged have tests of their own. Several seeds and longer histories: SEED=n RUNS=n SPAN=n.
// Made-up data only.
import { fileURLToPath } from 'node:url';
import fc from 'fast-check';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { allDays, allDocs, cfg } from '../../src/app/lib/docs.ts';
import * as dated from '../../src/app/lib/dated.ts';
import { emit } from '../../src/app/lib/events.ts';
import { goodWeeks, momentum, shelf, stamps } from '../../src/app/lib/logbook.ts';
import { appSource } from '../../src/app/lib/logsource.ts';
import { cleanHistory, compactHistory, type DatedCfg, ledgerOf, withHistory } from '../../src/app/lib/history.ts';
import { planEnd } from '../../src/app/lib/plan.ts';
import { examLine } from '../../src/app/lib/today.ts';
import { setUi, ui } from '../../src/app/lib/ui.ts';
import { addD, wkStart } from '../../src/shared/model/dates.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { type StudyPlan, studyPlansOf, withStudyPlans } from '../../src/shared/model/studyplans.ts';
import { defaultCardio } from '../../src/shared/model/cardio.ts';
import {
  chooseSplit,
  clearSplit,
  exerciseOf,
  type PlanChange,
  saveCardio,
} from '../../src/shared/model/exerciseplan.ts';
import type { Diet } from '../../src/shared/model/prefs.ts';
import {
  type Block,
  type Cfg,
  type CardioLog,
  type Day,
  type Extra,
  type Food,
  type Kind,
  NUM_SETTINGS,
} from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';
import { dismissKey } from '../../src/app/lib/changes/goals.ts';
import { CHECK_KEY } from '../../src/app/lib/checkthese.ts';
import { fromBlocks, readWork, withOnce, type WorkHours } from '../../src/shared/model/work.ts';

const SPAN = Number(process.env.SPAN ?? 70); // days of history
const TODAY = addD(MON, SPAN);
/** The first day a later change applies: after this week, the plan's end and the exam (Study's banked line counts the
 *  study due up to the exam, or the end without one, so a change before it rightly moves that total). Nothing shown
 *  may read it. */
const later = (): string => {
  const next = addD(wkStart(TODAY), 7),
    end = addD(planEnd(), 7),
    exam = cfg().settings.exam ? addD(cfg().settings.exam, 7) : next;
  // The latest of the dates (as text: Math.max does not compare dates).
  return wkStart([next, end, exam].sort()[2] ?? next);
};

/** The screens, loaded by path: the test type-check has no JSX, and these are only rendered. */
type Screen = FunctionComponent;
const V: Record<
  | 'Today'
  | 'Food'
  | 'Study'
  | 'Week'
  | 'Trends'
  | 'Train'
  | 'TopBar'
  | 'YouTab'
  | 'PlanWeekPage'
  | 'ExerciseDayPage'
  | 'DietDayPage',
  Screen
> = {} as never;
async function load(file: string, name: keyof typeof V): Promise<void> {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(
      new URL(`../../src/app/${file.includes('/') ? '' : 'views/'}${file}`, import.meta.url),
    )
  )) as Record<string, Screen>;
  V[name] = m[name] as Screen;
}
beforeAll(async () => {
  await load('Today.tsx', 'Today');
  await load('Food.tsx', 'Food');
  await load('Study.tsx', 'Study');
  await load('Week.tsx', 'Week');
  // Phase L1: Progress's charts are Trends (a page of You); the lifts are on Exercise and the food by week on Diet,
  // which are rendered below with them. You and Plan week are new screens with figures of their own.
  await load('Progress.tsx', 'Trends');
  await load('You.tsx', 'YouTab');
  await load('PlanWeek.tsx', 'PlanWeekPage');
  await load('views/train/Home.tsx', 'Train');
  // L1 r1b #1: a day other than today has pages of its own in Exercise and Diet, opened from Today.
  await load('views/train/Home.tsx', 'ExerciseDayPage');
  await load('Food.tsx', 'DietDayPage');
  // The top bar of each tab (its name and shortcuts; the one line it had went with the owner's navigation, 11 Dec).
  await load('components/TopBar.tsx', 'TopBar');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T20:30:00`));
});
afterAll(() => {
  vi.useRealTimers();
});

const setCfg = (c: Cfg): void => {
  allDocs().cfg = { t: 1, data: structuredClone(c) };
};
function setDays(days: Record<string, Day>): void {
  const docs = allDocs();
  for (const [d, v] of Object.entries(days)) (docs[`m-${d.slice(0, 7)}`] ??= { t: 1, data: {} }).data[d] = v;
}

/* ----- random plans and days (as compact.test.ts) ----- */
const KINDS: Kind[] = ['routine', 'study', 'gym', 'optional', 'note', 'free'];
const blockArb = (w: number) =>
  fc.uniqueArray(fc.integer({ min: 0, max: KINDS.length - 1 }), { maxLength: 4 }).map((ks): Block[] =>
    ks.map((k, i) => ({
      id: `${KINDS[k]}${w}`,
      s: `${String(7 + i * 3).padStart(2, '0')}:00`,
      e: `${String(8 + i * 3).padStart(2, '0')}:00`,
      label: `Block ${k}`,
      kind: KINDS[k] as Kind,
    })),
  );
/** Phase L3: made-up work hours, one of each pattern. */
const W9 = { s: '09:00', e: '17:30' },
  WL = { s: '14:00', e: '22:00' };
const WORKS: WorkHours[] = [
  { v: 1, mode: 'same', week: [null, W9, W9, W9, W9, W9, null] },
  {
    v: 1,
    mode: 'rota',
    week: [],
    rota: {
      kind: 'cycle',
      from: MON,
      weeks: [
        [null, W9, W9, null, WL, WL, null],
        [WL, null, null, W9, W9, null, WL],
      ],
    },
  },
  {
    v: 1,
    mode: 'rota',
    week: [],
    rota: { kind: 'onoff', from: addD(MON, 2), on: 4, off: 3, shift: { s: '22:00', e: '06:00' } },
  },
  {
    v: 1,
    mode: 'weekly',
    week: [null, WL, WL, WL, null, null, null],
    weeks: { [addD(MON, 14)]: [W9, null, W9, null, W9, null, null] },
  },
];
type Edit = (c: Cfg) => void;
const editArb: fc.Arbitrary<Edit> = fc.oneof(
  fc.tuple(fc.constantFrom(...NUM_SETTINGS), fc.integer({ min: 0, max: 6 })).map(([k, n]) => (c: Cfg) => {
    c.settings[k] =
      k === 'protein'
        ? 60 + n * 20
        : k === 'kcal'
          ? 1500 + n * 100
          : k === 'studyMin'
            ? n * 2
            : k === 'brisk'
              ? n * 30
              : k === 'steps'
                ? n * 2000
                : n;
  }),
  fc
    .integer({ min: 0, max: 6 })
    .chain((w) => blockArb(w).map((b) => [w, b] as const))
    .map(([w, b]) => (c: Cfg) => {
      c.schedule[w] = b;
    }),
  fc
    .record({
      train: fc.boolean(),
      study: fc.boolean(),
      habits: fc.boolean(),
      weight: fc.boolean(),
      body: fc.boolean(),
      kcal: fc.boolean(),
      food: fc.constantFrom('meals' as const, 'mfp' as const, 'off' as const),
    })
    .map((t) => (c: Cfg) => {
      c.settings.track = { ...c.settings.track, ...t };
    }),
  fc.subarray([0, 1, 2, 3, 4, 5, 6]).map((w) => (c: Cfg) => {
    c.settings.weighDays = w;
  }),
  // Habits added, removed, renamed, and ticked or counted.
  fc
    .tuple(fc.subarray(['steps', 'read', 'water']), fc.constantFrom('', ' daily'), fc.boolean())
    .map(([ks, more, counted]) => (c: Cfg) => {
      c.habits = ks.map((k) => ({
        k,
        label: `Habit ${k}${more}`,
        sub: '',
        ...(counted && k === 'water' ? { t: 'count' as const, goal: 6 } : {}),
      }));
    }),
  // The exam moved or cleared, and easing before it switched (I-int r4 #1: both are dated).
  fc.integer({ min: -1, max: SPAN + 40 }).map((n) => (c: Cfg) => {
    c.settings.exam = n < 0 ? '' : addD(MON, n);
  }),
  fc.boolean().map((b) => (c: Cfg) => {
    c.settings.taper = b;
  }),
  // Phase L5: the study plans stored (two of them, a daily or weekly target, exams or none) or changed.
  fc.tuple(fc.integer({ min: -1, max: SPAN + 40 }), fc.boolean()).map(([n, daily]) => (c: Cfg) => {
    c.settings = withStudyPlans(c.settings, twoPlans(n < 0 ? '' : addD(MON, n), daily), MON);
  }),
  // Phase L4: a gym split chosen or dropped, the cardio plan set (sessions a week) or stopped.
  fc.constantFrom('fb2' as const, 'fb3' as const, 'ppl3' as const, 'ul4' as const, null).map((id) => (c: Cfg) => {
    exercise(c, (x) => (id ? chooseSplit(x, { id }, MON) : clearSplit(x, MON)));
  }),
  fc.integer({ min: 0, max: 5 }).map((n) => (c: Cfg) => {
    exercise(c, (x) => saveCardio(x, n ? { ...defaultCardio(MON), perWeek: n + 1 } : null, MON));
  }),
  // Phase L6: the diet type (which meal ideas a day offers).
  fc.constantFrom<Diet>('vegetarian', 'vegan', 'pescatarian', 'any').map((d) => (c: Cfg) => {
    setDiet(c, d);
  }),
  // Phase L3: the work hours (each pattern) stored or changed, and a one-off day (leave, another shift) set.
  fc.constantFrom(...WORKS).map((w) => (c: Cfg) => {
    c.settings.work = structuredClone(w);
  }),
  fc.tuple(fc.integer({ min: 0, max: SPAN + 10 }), fc.boolean()).map(([n, leave]) => (c: Cfg) => {
    const w = readWork(c.settings.work) ?? fromBlocks(c.schedule);
    c.settings.work = withOnce(w, addD(MON, n), leave ? { k: 'leave' } : { k: 'shift', s: '06:00', e: '14:00' });
  }),
  // The rows shown: brisk, the weigh-in, the period switch, each habit and meal suggestions (Phase L6).
  fc
    .tuple(fc.constantFrom('brisk', 'weigh', 'period', 'steps', 'read', 'water', 'mealIdeas'), fc.boolean())
    .map(([k, b]) => (c: Cfg) => {
      c.settings.show = { ...c.settings.show, [k]: b };
    }),
);
const dayArb: fc.Arbitrary<Day> = fc
  .record(
    {
      t: fc.dictionary(
        fc.constantFrom(...[0, 1, 2, 3, 4, 5, 6].flatMap((w) => KINDS.map((k) => `${k}${w}`))),
        fc.constant({ m: 30, k: 'study' as const, l: 'Study' }),
        { maxKeys: 3 },
      ),
      // Workouts with sets logged (finished, or left unfinished on a day gone by), none, or a class. A split chosen later
      // replaces the workouts (int r1 #3): the sets logged must still show as they were.
      gym: fc.constantFrom<NonNullable<Day['gym']>>(
        {
          choice: 'upper',
          done: true,
          s: '18:40',
          e: '19:45',
          sets: {
            latpull: [
              { w: 40, r: 10 },
              { w: 40, r: 9 },
            ],
            curl: [{ w: 8, r: 12 }],
          },
        },
        { choice: 'lowerA', sets: { hipthrust: [{ w: 60, r: 10 }], rdl: [{ w: 50, r: 8 }] } },
        { choice: 'none' },
        { choice: 'pilates', done: true },
        // Phase L3: real times on the class ("When did you go?"). (A timed workout's times are added to the finished
        // workout above, so the workouts logged and the coach's reading of them stay as they were.)
        { choice: 'pilates', done: true, s: '07:30', e: '08:30' },
      ),
      brisk: fc.integer({ min: 0, max: 60 }),
      hab: fc
        .subarray(['steps', 'read', 'water'], { minLength: 1 })
        .map((ks) => Object.fromEntries(ks.map((k) => [k, true]))),
      habn: fc.integer({ min: 1, max: 8 }).map((n) => ({ water: n })),
      w: fc.integer({ min: 650, max: 750 }).map((x) => x / 10),
      period: fc.constant(true),
      meals: fc.integer({ min: 0, max: 80 }).map((p) => ({
        lunch: { id: 'own', n: 'Bean chilli', kcal: 500, p, done: true, own: true, at: '12:40' },
      })),
      mfp: fc.integer({ min: 0, max: 150 }).map((p) => ({ kcal: 1800, p, c: null, f: 60, fi: null })),
      food: fc.constant<Food[]>([{ n: 'Yoghurt', kcal: 120, p: 10 }]),
      // Phase L4: cardio sessions ticked off, planned (s<weekday>) or not.
      cardio: fc.constantFrom<CardioLog[]>(
        [{ id: 's1', act: 'run', type: 'easy', mins: 30 }],
        [{ id: 'x1', act: 'cycle', km: 12 }],
        // Phase L3: when it was done.
        [{ id: 's3', act: 'run', type: 'easy', at: '06:15' }],
      ),
      // Phase L3: something at another time that day only (Plan week).
      at: fc.constantFrom(...KINDS.map((k) => ({ [`${k}2`]: { s: '05:30', e: '06:30' } }))),
      // Things added to the day (study done, a to-do), and a block skipped.
      extra: fc.constant<Extra[]>([
        { id: 'x1', label: 'Extra study', kind: 'study' as const, mins: 45, s: '20:00', e: '20:45', done: true },
        { id: 'x2', label: 'Call home', kind: 'routine' as const, mins: 0, s: '', e: '' },
      ]),
      skip: fc.constantFrom(...KINDS.map((k) => ({ [`${k}2`]: { to: '' } }))),
    },
    { requiredKeys: [] },
  )
  .chain((day) =>
    // A day off now and then: most days are lived, so their rows and figures show.
    fc
      .oneof(
        { arbitrary: fc.constant(undefined), weight: 5 },
        { arbitrary: fc.constantFrom('Holiday' as const, 'Sick day' as const), weight: 1 },
      )
      .map((off): Day => (off ? { ...day, off: off } : day)),
  );
const historyArb = fc.record({
  edits: fc.array(fc.tuple(fc.integer({ min: 1, max: SPAN - 1 }), editArb), { minLength: 15, maxLength: 50 }),
  days: fc.dictionary(
    fc.integer({ min: -3, max: SPAN }).map((i) => addD(MON, i)),
    dayArb,
    { minKeys: Math.floor(SPAN / 3), maxKeys: SPAN },
  ),
  later: fc.array(editArb, { minLength: 1, maxLength: 4 }),
  // The exam: gone by (its fortnight eased the weeks before it) or still to come.
  exam: fc.integer({ min: 20, max: SPAN + 40 }),
});
function useHistory(h: { edits: [number, Edit][]; days: Record<string, Day>; exam?: number }): void {
  useDocs({});
  setDays(h.days);
  let c = structuredClone(cfg());
  // An exam, so Today's exam line shows on the days that tracked study, and its fortnight eases training and adds study.
  c.settings.exam = addD(MON, h.exam ?? SPAN + 40);
  c.settings.examName = 'Practice Exam';
  for (const [i, edit] of [...h.edits].sort((a, b) => a[0] - b[0])) {
    const next = structuredClone(c);
    edit(next);
    c = withHistory(c, next, addD(MON, i));
  }
  setCfg(c);
  // Today's one-off check of a plan's old defaults (first run phase 2) is about the plan now, not a figure of a day:
  // answered, so a later change can't add or take it away.
  dismissKey(CHECK_KEY, 'test');
}
/** Every dated part of the plan changed at once: each number target (to none, or from none), each area tracked and
 *  row shown switched over, the other weigh-in days, each habit renamed (and ticked or counted the other way), and
 *  each weekday given another's blocks. */
const everything: Edit = (c) => {
  for (const k of NUM_SETTINGS) c.settings[k] = c.settings[k] ? 0 : k === 'protein' ? 90 : k === 'kcal' ? 1900 : 3;
  const t = c.settings.track;
  c.settings.track = {
    train: !t.train,
    study: !t.study,
    habits: !t.habits,
    weight: !t.weight,
    body: !t.body,
    kcal: !t.kcal,
    food: t.food === 'meals' ? 'mfp' : t.food === 'mfp' ? 'off' : 'meals',
  };
  for (const k of ['brisk', 'weigh', 'period', 'steps', 'read', 'water', 'mealIdeas'])
    c.settings.show = { ...c.settings.show, [k]: c.settings.show[k] === false };
  // Phase L4: the exercise plan changed the other way: a split dropped for a cardio plan, or a split chosen and the
  // cardio plan stopped (their easier weeks and planned sessions are dated).
  if (exerciseOf(c).plan?.split) {
    exercise(c, (x) => clearSplit(x, MON));
    exercise(c, (x) => saveCardio(x, { ...defaultCardio(MON), perWeek: 4 }, MON));
  } else {
    exercise(c, (x) => chooseSplit(x, { id: 'ppl3' }, MON));
    exercise(c, (x) => saveCardio(x, null, MON));
  }
  // Phase L3: the work hours to the next pattern (each day's work differs), with a one-off day of leave.
  const wi = WORKS.findIndex((w) => JSON.stringify(w) === JSON.stringify(c.settings.work ?? null));
  c.settings.work = withOnce(structuredClone(WORKS[(wi + 1) % WORKS.length] as WorkHours), TODAY, { k: 'leave' });
  // Phase L6: the diet type, to the next one.
  const diets: Diet[] = ['vegetarian', 'vegan', 'pescatarian', 'any'];
  setDiet(c, diets[(diets.indexOf(c.settings.diet) + 1) % diets.length] as Diet);
  c.settings.weighDays = [0, 1, 2, 3, 4, 5, 6].filter((w) => !c.settings.weighDays.includes(w));
  c.habits = c.habits.map((h) => ({
    k: h.k,
    label: `${h.label} again`,
    sub: '',
    ...(h.t ? {} : { t: 'count' as const, goal: 2 }),
  }));
  c.schedule = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((w) => [w, c.schedule[(w + 1) % 7] ?? []]));
  // The exam moved (a fortnight gone by included) or cleared, and easing before it switched (I-int r4 #1).
  c.settings.exam = c.settings.exam ? (c.settings.exam > TODAY ? '' : addD(c.settings.exam, 30)) : addD(TODAY, 10);
  c.settings.taper = !c.settings.taper;
  // Phase L5: the study plans stored, or their targets and exams changed (switching daily and weekly too).
  // The plans' exam is moved when gone by (kept by its id, so its rename below reaches the days before), else cleared.
  const sp = c.settings.studyPlans,
    was = sp?.[0]?.exams[0]?.date ?? '';
  c.settings = withStudyPlans(
    c.settings,
    sp
      ? twoPlans(was ? (was > TODAY ? '' : addD(was, 30)) : addD(TODAY, 12), sp[1]?.target !== 'daily')
      : twoPlans(addD(TODAY, 9), true),
    TODAY,
  );
  // And renamed, plans and exams (L5 r2 #1): names show as they are now on every day, compacted or not (renamesShown).
  c.settings = withStudyPlans(
    c.settings,
    (c.settings.studyPlans ?? []).map((p) => ({
      ...p,
      name: `${p.name}${RENAMED}`,
      exams: p.exams.map((e) => ({ ...e, name: e.name ? `${e.name}${RENAMED}` : '' })),
    })),
    TODAY,
  );
  // Names are not dated (the owner's decision, 9 Dec): a workout or the class renamed shows by its new name on days gone
  // by too. Renamed here, so the screens are compared with names set aside (norm): every figure must stay.
  for (const w of Object.values(c.workouts)) w.name = `${w.name}${RENAMED}`;
  c.settings.className = c.settings.className === 'Barre' ? 'Class' : 'Barre';
};
/** A change to the exercise plan (Phase L4) made in place, as the plan's other edits are (the test dates every edit
 *  itself): the exercise plan (the split, its easier weeks, the cardio plan), the lift target, and the workouts the
 *  split writes. Workouts are not dated (the owner's decision: names and the list of workouts follow the plan as it
 *  is), so their names and the plan's own lists are set aside in the comparison (normTrain), but every figure logged
 *  on a day gone by must stay (int r1 #3). */
function exercise(c: Cfg, f: (x: Cfg) => PlanChange): void {
  const r = f(structuredClone(c));
  if (!r.ok) return;
  if (r.cfg.exercise === undefined) delete c.exercise;
  else c.exercise = r.cfg.exercise;
  c.settings.lifts = r.cfg.settings.lifts;
  c.settings.prog = r.cfg.settings.prog;
  c.workouts = r.cfg.workouts;
  c.order = r.cfg.order;
  c.retired = r.cfg.retired;
}
/** The diet type (Phase L6), with the answers' diet kept the same, as every writer keeps it. */
function setDiet(c: Cfg, d: Diet): void {
  c.settings.diet = d;
  c.settings.mealPrefs = { ...c.settings.mealPrefs, diet: d };
}
/** Two made-up study plans (Phase L5): a weekly one with an exam (none for ''), and one daily or weekly. */
function twoPlans(exam: string, daily: boolean): StudyPlan[] {
  return [
    {
      id: 'p1',
      name: 'Practice Exam',
      shade: 0,
      target: 'weekly',
      week: daily ? 180 : 300,
      days: [0, 30, 30, 30, 30, 30, 0],
      exams: exam ? [{ id: 'a', name: 'Part A', date: exam }] : [],
    },
    {
      id: 'sp',
      name: 'Spanish',
      shade: 1,
      target: daily ? 'daily' : 'weekly',
      week: 90,
      days: [0, 20, 0, 20, 0, 20, 0],
      exams: [],
    },
  ];
}
/** Whether a random edit stores study plans (tried on a copy of a plan without them). */
function storesPlans(e: Edit): boolean {
  const c = defaultCfg();
  e(c);
  return c.settings.studyPlans !== undefined;
}
/** What a rename adds to a workout's name. */
const RENAMED = ' (renamed)';
/** A screen with the names that may change on days gone by (workouts, the class) set aside. */
const norm = (s: string): string =>
  s
    .replaceAll(RENAMED, '')
    .replace(/Barre [cC]lass/g, 'class')
    .replace(/Barre/g, 'class')
    .replace(/Class/g, 'class')
    // Which workout a day gone by had planned (not logged) follows the workouts as they are: they are not dated (the
    // owner's decision; dating them is for later). What was logged must stay.
    .replace(/Planned: [^,<]+/g, 'Planned: workout')
    // And a workout's name on a schedule row (names are not dated).
    .replace(/(<li class="row gym[^"]*">(?:(?!<\/li>).)*?<span class="what">)[^<]*/g, '$1workout')
    .replace(/Volume per [^<]* session/g, 'Volume per workout session')
    // And on Today's row for the day's Exercise page (L1 r1).
    .replace(/(data-opener="day-gym-[^"]*">(?:(?!<\/button>).)*?<small>)[^<·]*( · )/g, '$1workout$2');
/** A change to the plan from a later week: the live plan is now different from the one every shown day had, in
 *  everything dated as well as in the random edits. */
function editFromNextWeek(edits: Edit[]): void {
  const next = structuredClone(cfg());
  for (const e of [...edits, everything]) e(next);
  // Workouts are not dated: the app only ever changes them from today (a split, Pick a programme), so a change from a
  // later week keeps today's.
  next.workouts = cfg().workouts;
  next.order = cfg().order;
  next.retired = cfg().retired;
  setCfg(withHistory(cfg(), next, later()));
}

/** The same, from today: the days and weeks before this week must stay as they were (I-int r4 #3: last week is never
 *  frozen by compaction). This week's days are left out: the week is still open, so its week figures (the day strip,
 *  the week's lifts) rightly follow a change made today. */
function editFromToday(edits: Edit[]): void {
  const next = structuredClone(cfg());
  for (const e of [...edits, everything]) e(next);
  setCfg(withHistory(cfg(), next, TODAY));
}
/** The screens of the days and weeks before this week. */
const gone = (s: Record<string, string>): Record<string, string> =>
  Object.fromEntries(Object.entries(s).filter(([k]) => /^\d{4}-/.test(k) && k.slice(0, 10) < wkStart(TODAY)));

/* ----- the screens ----- */
const DAYS = Array.from({ length: SPAN + 1 }, (_, i) => addD(MON, i)).filter((d) => d <= TODAY);
const WEEKS = [...new Set(DAYS.map(wkStart))];
const html = (C: FunctionComponent): string => renderToStaticMarkup(createElement(C));
/** Every screen that shows a day or week, by name ("2026-11-16 Today"), as HTML. */
function screens(): Record<string, string> {
  const out: Record<string, string> = {};
  // Eat's carbs, fat and fibre tiles open, so they are compared too.
  ui.open['eat-more'] = true;
  for (const d of DAYS) {
    setUi({ date: d });
    out[`${d} Today`] = html(V.Today);
    // Today no longer shows the exam line (combined review, 14 Dec); the line for each day (lib/today.ts examLine) is
    // still compared, kept for Study's exam pace card (stage 7).
    out[`${d} Exam`] = `<p class="examline">${examLine(d) ?? ''}</p>`;
    out[`${d} Eat`] = html(V.Food);
    out[`${d} Train`] = trainView(html(V.Train));
    // The day pages (L1 r1): the Exercise one shows the day's workout card, compared as Train is.
    out[`${d} Exday`] = trainView(html(V.ExerciseDayPage));
    out[`${d} Dietday`] = html(V.DietDayPage);
  }
  for (const ws of WEEKS) {
    // Week review and Plan week have their own week since L1 r1 (ui.week), so Today's day stays put.
    setUi({ date: ws, week: ws });
    out[`${ws} Week`] = html(V.Week);
    out[`${ws} Plan week`] = html(V.PlanWeekPage);
  }
  setUi({ date: TODAY });
  out.Study = html(V.Study);
  for (const range of ['1m', '3m', 'all'] as const) {
    setUi({ range });
    out[`Trends ${range}`] = html(V.Trends);
  }
  setUi({ range: '1m' });
  setUi({ you: 'progress' });
  out.You = html(V.YouTab);
  for (const tab of ['today', 'gym', 'study', 'food', 'you'] as const) {
    setUi({ tab });
    out[`Head ${tab}`] = html(V.TopBar);
  }
  setUi({ tab: 'today' });
  delete ui.open['eat-more'];
  // The Logbook (J-int r1b #1). The page as a whole, then its parts by the day or week they belong to, so a change made
  // today is checked against every day and week gone by: each day's stamps, each week good or not, and the line's
  // points. The page keeps its good weeks for one version of the store: a new version, as every change makes.
  emit();
  // You's History (the Logbook view went on 14 Dec; its parts are still checked below).
  setUi({ tab: 'you', you: 'activity' });
  out.History = html(V.YouTab);
  setUi({ tab: 'today', you: 'progress' });
  const src = appSource(TODAY),
    gw = goodWeeks(src);
  for (const s of stamps(src, gw.weeks)) out[`${s.d} Stamps`] = `${out[`${s.d} Stamps`] ?? ''}${s.id} ${s.label}|`;
  for (const ws of WEEKS) out[`${ws} Good week`] = String(gw.weeks.includes(ws));
  for (const p of momentum(src).line) out[`${p.d} Momentum`] = String(p.v);
  out['Logbook shelf'] = JSON.stringify(shelf(src));
  return out;
}
/** The elements of a page whose opening tag matches `re` (each with everything inside it), as [start, end]. */
function elements(page: string, re: RegExp): [number, number][] {
  const out: [number, number][] = [];
  const open = /<(\w+)\b[^>]*>/g;
  for (let m = open.exec(page); m; m = open.exec(page)) {
    if (!re.test(m[0])) continue;
    const tag = m[1] ?? '';
    let end = m.index + m[0].length;
    if (!m[0].endsWith('/>')) {
      // The matching close tag, counting nested tags of the same name.
      const t = new RegExp(`<(/?)${tag}\\b[^>]*>`, 'g');
      t.lastIndex = m.index;
      let depth = 0;
      for (let x = t.exec(page); x; x = t.exec(page)) {
        depth += x[1] ? -1 : x[0].endsWith('/>') ? 0 : 1;
        if (depth === 0) {
          end = x.index + x[0].length;
          break;
        }
      }
    }
    out.push([m.index, end]);
    open.lastIndex = end;
  }
  return out;
}
const without = (page: string, re: RegExp): string => {
  let out = '',
    at = 0;
  for (const [a, b] of elements(page, re)) {
    out += page.slice(at, a);
    at = b;
  }
  return out + page.slice(at);
};
/** What is shown the same on a frozen day as before it was frozen: everything but, by design, its rows (listed from
 *  its record, read only: Today's schedule and habits, Eat's meals, with the "Saved as it was" lines), and the rows
 *  and buttons that change a day. */
const BY_DESIGN = new RegExp(
  [
    'aria-labelledby="(yd-h|hb-h|mp-h)"', // Today's schedule and habits, Eat's meals
    'class="fab"', // the add button
    'class="btn\\b[^"]*"', // buttons that change the day (Eat's add food, the snack buttons)
    'class="chips"', // Eat's quick add
    'class="iconbtn x"', // Remove on Eat's "Anything else" rows (I-int r3 leftover)
  ].join('|'),
);
const frozenView = (k: string, v: string): string =>
  / (Today|Eat|Dietday)$/.test(k)
    ? without(v, BY_DESIGN)
    : // Train on a frozen day is one card of what was logged (from the record), in place of the day's workout and
      // the week's plan: only the day strip is the same. On the day's Exercise page, its bar and the goal's week then.
      / (Train|Exday)$/.test(k)
      ? elements(v, /class="(daynav|navbar|m0 hsub num dayctx)\b/)
          .map(([a, b]) => v.slice(a, b))
          .join('')
      : v;
/** Train as compared (int r1 #3): the plan's own lists (its lift days, as the plan is now) set aside, and the
 *  workout's name, which follows the plan (names are not dated); every figure of what was logged stays. */
const trainView = (v: string): string =>
  without(v, /id="lifts-h"|aria-labelledby="h-pl-/)
    .replace(/(<h2 id="next-h" class="exn">)[^<]*(<\/h2>)/g, '$1Workout$2')
    .replace(/(aria-labelledby="done-h">.*?<p class="hsub num">)[^<·]*( · )/g, '$1Workout$2')
    // A workout only planned that day (nothing logged): its length is the workout's as it is now (not dated).
    .replace(/(<p class="over">Planned<\/p>.*?<p class="hsub">)About \d+ min(?:utes)?/g, '$1About a workout');
/** The first screen that differs, with the text around the first difference: short enough to read in a failure. */
function firstDiff(a: Record<string, string>, b: Record<string, string>, keys = Object.keys(a)): string | null {
  for (const k of keys) {
    const x = norm(a[k] ?? ''),
      y = norm(b[k] ?? '');
    if (x === y) continue;
    let i = 0;
    while (i < x.length && x[i] === y[i]) i++;
    const at = (s: string) => s.slice(Math.max(0, i - 300), i + 200);
    return `${k}:\n  was ${at(x)}\n  now ${at(y)}`;
  }
  return null;
}
/** Each exam line a day showed for a study plan's exam ("Practice Exam …", "Part A …") now shows its new name, on
 *  every day, frozen or not (L5 r2 #1: renames reach every day gone by, never only some of them). */
let renamedSeen = 0,
  examsSeen = 0;
function renamesShown(before: Record<string, string>, now: Record<string, string>): string | null {
  const line = (page: string): string => /class="examline[^"]*">([^<]*)</.exec(page)?.[1] ?? '';
  for (const k of Object.keys(before)) {
    if (!/ Exam$/.test(k)) continue;
    const was = line(before[k] ?? ''),
      name = /^(Practice Exam|Part A)\b/.exec(was)?.[1];
    // An exam removed since keeps the name it had that day (it can't be looked up); its plan's rename still shows.
    const gone = name === 'Part A' && !studyPlansOf(cfg().settings).some((p) => p.exams.some((e) => e.id === 'a'));
    if (name && !gone) {
      renamedSeen++;
      if (name === 'Part A') examsSeen++;
    }
    if (name && !gone && !line(now[k] ?? '').startsWith(`${name}${RENAMED}`))
      return `${k}: "${was}" now "${line(now[k] ?? '')}"`;
  }
  return null;
}
/** Every Today that showed an exam line before now shows it by this name (the one exam renamed). */
function allNamed(before: Record<string, string>, name: string): string | null {
  const line = (page: string): string => /class="examline[^"]*">([^<]*)</.exec(page)?.[1] ?? '';
  const now = screens();
  let seen = 0;
  for (const k of Object.keys(before)) {
    if (!/ Exam$/.test(k) || !line(before[k] ?? '')) continue;
    seen++;
    if (!line(now[k] ?? '').startsWith(`${name} `))
      return `${k}: "${line(before[k] ?? '')}" now "${line(now[k] ?? '')}"`;
  }
  return seen ? null : 'no exam line shown';
}
/** Whether a screen's day is frozen in the ledger now. */
function isFrozen(k: string): boolean {
  const l = ledgerOf(cfg());
  return !!l && k.slice(0, 10) >= l.from && k.slice(0, 10) < l.until;
}
/** The screens as they may be compared with the ledger as it is now: a frozen day's by its frozenView, unless it was
 *  frozen already in `was` (then exactly). */
const view = (s: Record<string, string>, was: Set<string> = new Set()): Record<string, string> =>
  Object.fromEntries(Object.entries(s).map(([k, v]) => [k, isFrozen(k) && !was.has(k) ? frozenView(k, v) : v]));
const frozenKeys = (s: Record<string, string>): Set<string> => new Set(Object.keys(s).filter(isFrozen));
/** The names of the habits Today shows done (its Habits section, and a weigh-in in the schedule). */
function habitsDone(page: string): string[] {
  const out: string[] = [];
  for (const [a, b] of elements(page, /aria-labelledby="(yd-h|hb-h)"/)) {
    const sec = page.slice(a, b);
    for (const [c, e] of elements(sec, /<li class="row done"/)) {
      const what = /<span class="what">([^<]*)<\/span>/.exec(sec.slice(c, e))?.[1];
      // Every row of the habits; in the schedule, only the weigh-in is a habit.
      if (what && (sec.includes('id="hb-h"') || what === 'Morning weigh-in')) out.push(what);
    }
  }
  return out;
}
/** Each habit Today showed done on a day now frozen is still shown, by the same name. */
function namesKept(before: Record<string, string>, now: Record<string, string>): string | null {
  for (const k of Object.keys(before))
    if (/ Today$/.test(k) && isFrozen(k))
      for (const n of habitsDone(before[k] ?? ''))
        if (!(now[k] ?? '').includes(`<span class="what">${n}</span>`)) return `${k}: habit "${n}" not shown`;
  return null;
}
/** Compacts as the app does (changes/dated.ts compactIfDue): from the plan's start or the first day logged. */
function compact(target: number): Cfg {
  const first = allDays()[0] ?? '',
    start = cfg().settings.start,
    from = first && first < start ? first : start;
  return compactHistory(cfg(), dated.ledgerJudge(TODAY), { from, today: TODAY, target });
}
function saveAndLoad(): void {
  const saved = JSON.parse(JSON.stringify(cfg())) as DatedCfg;
  setCfg({ ...cleanCfg(saved), history: cleanHistory(saved.history) } as Cfg);
}

describe('every figure shown for a past day stays as it was (I-int r3)', () => {
  const tally = { runs: 0, frozen: 0, names: 0 };
  it('over long random histories: a later change, compaction, save and load and a second compaction', () => {
    fc.assert(
      fc.property(historyArb, (h) => {
        useHistory(h);
        const before = screens();
        // The plan changes from today: the days and weeks before this week stay as they were.
        const base = structuredClone(cfg());
        editFromToday(h.later);
        expect(firstDiff(gone(before), gone(screens()))).toBeNull();
        setCfg(base);
        // The live plan changes from a later week: nothing shown up to today may change.
        editFromNextWeek(h.later);
        const renamed = screens();
        expect(firstDiff(before, renamed)).toBeNull();
        expect(renamesShown(before, renamed)).toBeNull();
        // Compaction: open days unchanged; frozen days keep everything but their rows, and their habits' names.
        setCfg(compact(1500));
        const after = screens(),
          once = frozenKeys(after);
        tally.runs++;
        tally.frozen += [...once].filter((k) => / Today$/.test(k)).length;
        tally.names += Object.keys(before).filter((k) => once.has(k) && habitsDone(before[k] ?? '').length).length;
        expect(firstDiff(view(before), view(after))).toBeNull();
        expect(namesKept(before, after)).toBeNull();
        expect(renamesShown(before, after)).toBeNull();
        // Saved and loaded again: exactly the same.
        saveAndLoad();
        expect(firstDiff(after, screens())).toBeNull();
        // Compacted to nothing: days frozen before stay exactly as they were shown, rows and all; days frozen now
        // keep everything but their rows.
        setCfg(compact(0));
        const again = screens();
        expect(firstDiff(view(before), view(again))).toBeNull();
        expect(firstDiff(view(after, once), view(again, once))).toBeNull();
        expect(namesKept(before, again)).toBeNull();
        // Another later change: nothing shown moves.
        const compacted = structuredClone(cfg());
        editFromNextWeek(h.later.slice().reverse());
        expect(firstDiff(again, screens())).toBeNull();
        // And a change from today, which replaces the workouts (a split chosen): every day before this week, frozen
        // ones included, keeps what was logged on it (int r1 #3).
        setCfg(compacted);
        editFromToday(h.later);
        expect(firstDiff(gone(again), gone(screens()))).toBeNull();
      }),
      { numRuns: Number(process.env.RUNS ?? 6), seed: Number(process.env.SEED ?? 5), endOnFailure: true },
    );
    // The runs really froze days, with habits done on them.
    expect(tally.frozen).toBeGreaterThan(tally.runs * 10);
    expect(tally.names).toBeGreaterThan(tally.runs);
    // And exam lines were shown by a study plan's name, so the renames were really checked.
    expect(renamedSeen).toBeGreaterThan(tally.runs);
    expect(examsSeen).toBeGreaterThan(0);
  }, 600_000);

  it('storing the study plans as they are (Phase L5) changes no screen, on any day, compacted or saved and loaded', () => {
    fc.assert(
      // The exam named, unnamed ('' and missing: "Your exam") or named as the default plan is (L5 r1 #1).
      fc.property(historyArb, fc.constantFrom('Practice Exam', '', 'missing', ' Study ', 'Study'), (h, name) => {
        // Plans from before Phase L5 only: the random edits that store study plans are left out.
        useHistory({ ...h, edits: h.edits.filter(([, e]) => !storesPlans(e)) });
        const named = structuredClone(cfg());
        if (name === 'missing') delete (named.settings as Partial<Cfg['settings']>).examName;
        else named.settings.examName = name;
        setCfg({ ...cleanCfg(named), history: (named as DatedCfg).history } as Cfg);
        expect(cfg().settings.studyPlans).toBeUndefined();
        const before = screens();
        const c = cfg();
        setCfg(
          withHistory(
            c,
            { ...structuredClone(c), settings: withStudyPlans(c.settings, studyPlansOf(c.settings), TODAY) },
            TODAY,
          ),
        );
        expect(cfg().settings.studyPlans).toHaveLength(1);
        expect(firstDiff(before, screens())).toBeNull();
        saveAndLoad();
        expect(firstDiff(before, screens())).toBeNull();
        setCfg(compact(0));
        expect(firstDiff(view(before), view(screens()))).toBeNull();
        // Then the plan renamed (L5 r2 #1, the reviewer's case): every day that showed the exam, frozen or not, shows
        // it by the new name, never "Study" or the old name on some days.
        const was = cfg();
        setCfg(
          withHistory(
            was,
            {
              ...structuredClone(was),
              settings: withStudyPlans(
                was.settings,
                studyPlansOf(was.settings).map((p) => ({ ...p, name: `Practice Exam${RENAMED}` })),
                TODAY,
              ),
            },
            TODAY,
          ),
        );
        expect(allNamed(before, `Practice Exam${RENAMED}`)).toBeNull();
        saveAndLoad();
        expect(allNamed(before, `Practice Exam${RENAMED}`)).toBeNull();
      }),
      { numRuns: Number(process.env.RUNS ?? 5), seed: Number(process.env.SEED ?? 7), endOnFailure: true },
    );
  }, 600_000);

  it('a plan with nothing logged yet: Today, with its getting-started list, stays as it was after a later change', () => {
    useHistory({ edits: [[3, (c) => void (c.settings.lifts = 4)]], days: {} });
    setUi({ date: TODAY });
    const was = html(V.Today);
    expect(was).toContain('Start here');
    editFromNextWeek([]);
    expect(norm(html(V.Today))).toBe(norm(was));
  });

  // The owner's navigation (11 Dec): the line moved from the top of Today to the profile row of the You tab.
  it('the good weeks on You count weeks gone by as they were, frozen or not (Phase L1)', () => {
    // Every day for ten weeks a habit done, on days with nothing else planned: the plan's own habit then, removed from
    // the plan three weeks ago (and since then some study done too). You's line counts the good weeks, back into
    // the days compacted. (It replaced the streak, which counted the same days.)
    const days: Record<string, Day> = {};
    for (const d of DAYS)
      days[d] = {
        hab: { read: true },
        ...(d >= addD(MON, SPAN - 20) ? { t: { s: { m: 30, k: 'study' as const, l: 'Study' } } } : {}),
      };
    useHistory({
      edits: [
        [
          1,
          (c) => {
            c.habits = [{ k: 'read', label: 'Read', sub: '' }];
            for (const k of Object.keys(c.schedule)) c.schedule[Number(k)] = [];
            // Only habits counted, so a day with its habit done is a day on plan.
            c.settings.track = { ...c.settings.track, train: false, food: 'off', weight: false, body: false };
            c.settings.show = { ...c.settings.show, steps: false, brisk: false, weigh: false };
          },
        ],
        [SPAN - 20, (c) => void (c.habits = [])],
      ],
      days,
    });
    const head = (): string => {
      setUi({ tab: 'today', date: TODAY });
      emit();
      return /<span class="gw num">[^<]*<\/span>/.exec(html(V.YouTab))?.[0] ?? '';
    };
    const was = head();
    // Since 14 Dec the weekly score decides (habits ticked alone don't make a good week); the line is the same either way.
    expect(was).toMatch(
      />(\d+ good weeks?( · \d+ in a row)?|\d+% this week · a good week is 75%|Your first good week is on its way)</,
    );
    setCfg(compact(0));
    expect(dated.isFrozen(addD(MON, 7))).toBe(true);
    expect(head()).toBe(was);
    editFromNextWeek([]);
    expect(norm(head())).toBe(norm(was));
  });
});
