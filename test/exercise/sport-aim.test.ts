// "Help with a sport" (21 Dec; the sport-aim research and its fact-check, the owner's Recommended answers to all 11
// questions, the approved mockups 1 to 6). The aim "Help my running" becomes "Help with a sport", with "Which sport?"
// asked on the same page: Running · Cycling · Team sport · Racket sport · Something else. The stored aim stays 'run'
// (an older app still reads it) with an optional `sport`; none is Running, so everyone who chose "Help my running"
// reads as Running. Built now (Q11): the question, the data, Cycling and Something else, and the shared core for Team
// and Racket (no new exercises yet). Q9: no bent-knee calf raise outside Running. Q7: the soft note for legs the day
// after a hard Other. Q8: one help line on Your programme. Made-up people only.
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { leftLine, pageGaps, pagesOf, registryOf } from '../../src/app/lib/pages.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { cleanExercise, loadExercise } from '../../src/shared/model/exercise.ts';
import { chooseSplit, exerciseOf, legsOfPlan } from '../../src/shared/model/exerciseplan.ts';
import { keyDays, placeGym, splitLegs } from '../../src/shared/model/gymdays.ts';
import { extraSessions, type CardioExtra } from '../../src/shared/model/cardio.ts';
import { EXERCISES, HOME_KITS } from '../../src/shared/model/library.ts';
import {
  AIM_SPORTS,
  type AimSport,
  type BuildOpts,
  buildSplit,
  cleanSport,
  SPLIT_KEYS,
} from '../../src/shared/model/splits.ts';
import { cleanAnswers, recommend, SPORT_CHOICES } from '../../src/shared/model/trainer.ts';
import { carryForward, FMT, unknownTo, FMT_PLANBY } from '../../src/shared/model/carry.ts';
import { MON, useDocs } from '../fixtures.ts';

const docs = useDocs;
// biome-ignore lint/suspicious/noExplicitAny: a saved plan's JSON, read loosely
type Loose = Record<string, any>;

const ids = (b: ReturnType<typeof buildSplit>): string[] =>
  b ? b.order.flatMap((k) => (b.workouts[k]?.items ?? []).map((e) => e.id)) : [];
const bent = (id: string): boolean => EXERCISES[id]?.pattern === 'calfbent';

describe('the data: the aim stays run, with an optional sport', () => {
  it('five sports, in the order asked', () => {
    expect(AIM_SPORTS).toEqual(['run', 'cycle', 'team', 'racket', 'other']);
  });
  it('the answers keep a sport only with the sport aim; none (or Running) is Running', () => {
    expect(cleanAnswers({ aim: 'run', sport: 'cycle' }).sport).toBe('cycle');
    expect(cleanAnswers({ aim: 'run', sport: 'other' })).toMatchObject({ aim: 'run', sport: 'other' });
    // Running is the sport an answer without one means: never stored, so a "Help my running" answer is unchanged.
    expect(cleanAnswers({ aim: 'run', sport: 'run' })).not.toHaveProperty('sport');
    expect(cleanAnswers({ aim: 'run' })).not.toHaveProperty('sport');
    // Another aim, or junk: dropped.
    expect(cleanAnswers({ aim: 'general', sport: 'cycle' })).not.toHaveProperty('sport');
    expect(cleanAnswers({ aim: 'run', sport: 'golf' })).not.toHaveProperty('sport');
    expect(cleanAnswers({ aim: 'run', sport: 3 })).not.toHaveProperty('sport');
    expect(cleanSport('team')).toBe('team');
    expect(cleanSport('swim')).toBeUndefined();
  });
  it('the stored split keeps it, through cleaning, and Your programme builds with it', () => {
    const c = defaultCfg();
    c.settings.start = MON;
    const r = chooseSplit(c, { id: 'ul4', aim: 'run', sport: 'cycle', level: 'some', place: 'gym' }, MON);
    if (!r.ok) throw new Error(r.problem);
    const plan = loadExercise(r.cfg.exercise).plan;
    expect(plan?.split).toMatchObject({ aim: 'run', sport: 'cycle' });
    const again = cleanExercise(JSON.parse(JSON.stringify(r.cfg.exercise))) as typeof plan;
    expect(again?.split?.sport).toBe('cycle');
    // The workouts written in have no bent-knee calf raise.
    expect(Object.values(r.cfg.workouts).flatMap((w) => w.items.map((e) => e.id))).not.toContain('seatedcalf');
    // A change of only its details keeps the sport; another aim drops it; Running is stored as none.
    const keep = chooseSplit(r.cfg, { id: 'ul4', level: 'experienced' }, MON);
    if (!keep.ok) throw new Error(keep.problem);
    expect(exerciseOf(keep.cfg).plan?.split?.sport).toBe('cycle');
    const gen = chooseSplit(r.cfg, { id: 'ul4', aim: 'general' }, MON);
    if (!gen.ok) throw new Error(gen.problem);
    expect(exerciseOf(gen.cfg).plan?.split).not.toHaveProperty('sport');
    const run = chooseSplit(r.cfg, { id: 'ul4', aim: 'run', sport: 'run' }, MON);
    if (!run.ok) throw new Error(run.problem);
    expect(exerciseOf(run.cfg).plan?.split).not.toHaveProperty('sport');
    // Junk in a stored choice is dropped; a sport under another aim too.
    for (const bad of ['golf', 5, null])
      expect(
        (cleanExercise({ v: 1, split: { ...JSON.parse(JSON.stringify(plan?.split)), sport: bad } }) as typeof plan)
          ?.split,
      ).not.toHaveProperty('sport');
    expect(
      (cleanExercise({ v: 1, split: { ...JSON.parse(JSON.stringify(plan?.split)), aim: 'muscle' } }) as typeof plan)
        ?.split,
    ).not.toHaveProperty('sport');
  });
});

describe('Q9 and Q11: the shared core for every sport; the bent-knee calf raise for Running only', () => {
  const combos = (sport: AimSport): BuildOpts[] =>
    (['gym', 'home'] as const).flatMap((place) =>
      (['new', 'back', 'some', 'experienced'] as const).map((level) => ({
        aim: 'run' as const,
        level,
        place,
        ...(sport === 'run' ? {} : { sport }),
      })),
    );
  it('Running builds exactly as "Help my running" did (none and Running are the same)', () => {
    for (const id of SPLIT_KEYS)
      for (const o of combos('run'))
        expect(buildSplit(id, { ...o, sport: 'run' }), `${id} ${JSON.stringify(o)}`).toEqual(buildSplit(id, o));
  });
  it('Cycling, Team sport, Racket sport and Something else: no bent-knee calf raise added; Cycling and Something else change nothing else', () => {
    for (const sport of ['cycle', 'team', 'racket', 'other'] as const)
      for (const id of SPLIT_KEYS)
        for (const o of combos(sport)) {
          const b = buildSplit(id, o),
            run = buildSplit(id, { ...o, sport: undefined }),
            gen = buildSplit(id, { ...o, aim: 'general', sport: undefined });
          const at = `${sport} ${id} ${o.place} ${o.level}`;
          // A bent-knee raise only where the split itself has one (never added).
          expect(ids(b).filter(bent), at).toEqual(ids(gen).filter(bent));
          // The rest of the check is Running's: the squat, hinge, one-leg lift and calf raise, and the heavier sets.
          const core = (x: ReturnType<typeof buildSplit>) =>
            new Set(
              ids(x)
                .map((e) => EXERCISES[e]?.pattern)
                .filter((p) => p && p !== 'calfbent'),
            );
          // On one day a week, Running's calf raise takes the place of an accessory (owner, 21 Dec): the other sports
          // keep the plan as it was, so Running's calf raise is the one difference there.
          if (id === 'fb1')
            expect(
              [...core(run)].filter((p) => !core(b).has(p)),
              at,
            ).toEqual(['calf']);
          // Team and Racket sport add their own work (22 Dec, the team-racket plan): side lunges, inner-thigh work and
          // outward shoulder turns, beside Running's core (team-racket.test.ts has the rest). The weekly cap can then
          // take out an accessory for the same muscle (a leg extension at New), as it does for every aim.
          else if (sport === 'team' || sport === 'racket') {
            for (const p of ['squat', 'hinge', 'single', 'calf'] as const)
              if (core(run).has(p)) expect(core(b).has(p), `${at} ${p}`).toBe(true);
            expect(
              [...core(b)]
                .filter((p) => !core(run).has(p))
                .every((p) => ['sideways', 'adduct', 'cuff'].includes(p ?? '')),
              at,
            ).toBe(true);
          } else expect(core(b), at).toEqual(core(run));
          const heavy = (x: ReturnType<typeof buildSplit>) =>
            x?.order.flatMap((k) =>
              (x.workouts[k]?.items ?? []).filter((e) => e.lo === 5 && e.hi === 8).map((e) => e.id),
            );
          expect(heavy(b), at).toEqual(heavy(run));
        }
  });
  it('the mockup: Full body A for Cycling has no seated calf raise, the rest as Running', () => {
    const cyc = buildSplit('fb3', { aim: 'run', sport: 'cycle', level: 'some', place: 'gym' }),
      run = buildSplit('fb3', { aim: 'run', level: 'some', place: 'gym' });
    expect(ids(run)).toContain('seatedcalf');
    expect(ids(cyc)).not.toContain('seatedcalf');
  });
  it('no jump, hop, bound, Nordic or Copenhagen for any sport (Q6)', () => {
    for (const sport of AIM_SPORTS)
      for (const id of SPLIT_KEYS)
        for (const o of combos(sport))
          for (const e of ids(buildSplit(id, o)))
            expect(`${e} ${EXERCISES[e]?.n}`).not.toMatch(/jump|hop|bound|plyo|nordic|copenhagen/i);
  });
  it('the split cards and the legs days read the sport', () => {
    const a = cleanAnswers({ days: 3, aim: 'run', sport: 'cycle', level: 'some', place: 'gym' });
    const card = recommend(a).cards.find((c) => c.id === 'fb3');
    expect(card?.workouts.flatMap((w) => w.items)).not.toContain('Seated calf raise');
    expect(card?.heavier).toBe('Heavier sets of 5 to 8 reps: Back squat and Romanian deadlift.');
    const c = defaultCfg();
    c.settings.start = MON;
    const r = chooseSplit(c, { id: 'fb3', aim: 'run', sport: 'other', level: 'some', place: 'gym' }, MON);
    if (!r.ok) throw new Error(r.problem);
    expect(legsOfPlan(exerciseOf(r.cfg).plan)).toEqual(
      splitLegs('fb3', { aim: 'run', sport: 'other', level: 'some', place: 'gym' }, 3),
    );
  });
});

describe('"Which sport?": each line names only kinds of exercise its sport\'s plan has (owner, 21 Dec)', () => {
  // A kind of exercise a line might name, and the movement patterns the plan must then have (each inner list: any one
  // of them). A kind with no exercise in the library yet points at a pattern none has, so naming it fails.
  const KINDS: readonly (readonly [RegExp, readonly (readonly string[])[]])[] = [
    [/two kinds of calf raise/i, [['calf'], ['calfbent']]],
    [/calf/i, [['calf']]],
    [/leg lifts?/i, [['squat', 'single'], ['hinge']]],
    [/hamstring/i, [['kneeflex']]],
    [/inner[- ]thigh|adductor/i, [['adduct']]],
    [/outer[- ]thigh|abductor/i, [['abduct']]],
    [/side[- ]to[- ]side|agility|change of direction/i, [['sideways']]],
    [/shoulder/i, [['vpush', 'lateral', 'reardelt']]],
    [/trunk|core|\babs\b/i, [['trunk']]],
    [/glute/i, [['thrust']]],
    [/chest/i, [['hpush', 'fly']]],
    [/\bback\b|\brows?\b/i, [['hpull', 'vpull']]],
    [/\barms?\b|biceps|triceps/i, [['biceps'], ['triceps']]],
    [/jump|hop|bound|plyo|rotat|twist|grip|balance|mobility|stretch|sprint/i, [['none']]],
  ];
  // Every split, one day a week included, at the gym and at home (with no kit, some, all). On one day (fb1) Running's
  // calf raise takes the place of the session's last accessory (owner, 21 Dec), so the line holds there too.
  const places: readonly Pick<BuildOpts, 'place' | 'kit'>[] = [
    { place: 'gym' },
    { place: 'home' },
    { place: 'home', kit: [] },
    { place: 'home', kit: ['dumbbells'] },
    { place: 'home', kit: [...HOME_KITS] },
  ];
  const builds = (sport: AimSport, skip: readonly string[] = []): string[][] =>
    places.flatMap((pl) =>
      (['new', 'back', 'some', 'experienced'] as const).flatMap((level) =>
        SPLIT_KEYS.filter((id) => !skip.includes(id)).map((id) =>
          ids(buildSplit(id, { aim: 'run', level, ...pl, ...(sport === 'run' ? {} : { sport }) })).map(
            (e) => EXERCISES[e]?.pattern ?? '',
          ),
        ),
      ),
    );
  it('the Team and Racket sport lines name their own work (22 Dec, the team-racket plan), never a turn or a twist', () => {
    const meta = (v: AimSport) => SPORT_CHOICES.find((c) => c.v === v)?.meta;
    expect(meta('team')).toBe(SUB.team);
    expect(meta('racket')).toBe(SUB.racket);
    expect(meta('team')).toMatch(/hamstring, inner-thigh and side-to-side/);
    expect(meta('racket')).toMatch(/shoulder, trunk and side-to-side/);
    expect(meta('cycle')).not.toMatch(/hamstring|inner-thigh|side-to-side|shoulder|trunk/);
  });
  it('every kind of exercise a line names is in every plan built for that sport (one day a week: its card says so)', () => {
    for (const c of SPORT_CHOICES) {
      const own = c.v === 'team' || c.v === 'racket',
        plans = builds(c.v, own ? ['fb1'] : []);
      expect(plans.length).toBeGreaterThan(0);
      for (const [kind, needs] of KINDS) {
        if (!kind.test(c.meta)) continue;
        for (const [i, pats] of plans.entries())
          for (const any of needs)
            expect(
              pats.some((p) => any.includes(p)),
              `${c.l}: "${c.meta}" names ${kind}, plan ${i} has none of ${any.join('/')}`,
            ).toBe(true);
      }
    }
  });
  it('one day a week for Team or Racket sport: its card says it has room for the shared leg work only', () => {
    const LINE = 'One day a week has room for the shared leg work only.';
    for (const sport of ['team', 'racket'] as const)
      for (const pl of places) {
        const r = recommend(cleanAnswers({ days: 1, aim: 'run', sport, level: 'some', ...pl }));
        expect(r.cards.find((x) => x.id === 'fb1')?.sportNote, `${sport} ${JSON.stringify(pl)}`).toBe(LINE);
        for (const x of r.cards.filter((y) => y.id !== 'fb1')) expect(x.sportNote, x.id).toBeUndefined();
      }
    for (const sport of ['run', 'cycle', 'other'] as const)
      expect(
        recommend(cleanAnswers({ days: 1, aim: 'run', sport, level: 'some' })).cards.find((x) => x.id === 'fb1')
          ?.sportNote,
      ).toBeUndefined();
    expect(
      recommend(cleanAnswers({ days: 1, level: 'some' })).cards.find((x) => x.id === 'fb1')?.sportNote,
    ).toBeUndefined();
  });
});

describe('Q7: legs the day after a match get the soft note a long run gets (never a block)', () => {
  const match: CardioExtra = { id: 'e1', act: 'other', name: 'Football', type: 'tempo', days: [6] };
  it('a hard Other is a key day with the day after noted', () => {
    expect(keyDays(extraSessions([match]))).toEqual([{ day: 6, long: true, name: 'football' }]);
    // An easy one is no key day at all; a hard class still counts nothing the day after.
    expect(keyDays(extraSessions([{ ...match, type: 'easy' }]))).toEqual([]);
    expect(keyDays([{ id: 'c', day: 2, act: 'class', type: 'easy', cls: 'hiit' }])[0]?.long).toBe(false);
  });
  it('legs on the Sunday after Saturday football: allowed and kept, with "Sunday follows the football"', () => {
    // Full body on the days chosen, Sunday and Wednesday, with "No hard session the day before legs" off.
    const legs = splitLegs('fb2', {}, 2),
      p = placeGym(legs, [0, 3], keyDays(extraSessions([match])), true, false);
    expect(p).toMatchObject({ fits: true, days: [0, 3], soft: [0], note: 'Sunday follows the football' });
    // Laid out by the app, a day without the note is preferred (Upper/lower: the lower days move off Sunday).
    const ul = placeGym(splitLegs('ul4', {}, 4), [1, 2, 4, 0], keyDays(extraSessions([match])), true, false);
    expect(ul.soft).toEqual([]);
    expect(ul.fits).toBe(true);
  });
});

describe('older apps: the sport is carried when a save from before it drops it', () => {
  it('a format of its own', () => {
    // 25 is the physio list's, 26 Meal preferences for recipes', 27 the stretch step's and 28 race plans 6a's (21 Dec).
    expect(FMT).toBe(FMT_PLANBY);
    expect(unknownTo('cfg', 23)).toEqual([
      'homeKit',
      'homeDbMax',
      'physio',
      'foodPrefs',
      'stretchEnd',
      'stretchTick',
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'trainer.sport',
      'trainer.kit',
      'split.kit',
      'goal.more',
      'goal.6b',
      'own.sport',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
    expect(unknownTo('cfg', 24)).toEqual([
      'physio',
      'foodPrefs',
      'stretchEnd',
      'stretchTick',
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'goal.more',
      'goal.6b',
      'own.sport',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
  });
  const stored = (): Record<string, unknown> => {
    const c = defaultCfg();
    c.settings.start = MON;
    const r = chooseSplit(c, { id: 'fb3', aim: 'run', sport: 'cycle', level: 'some', place: 'gym' }, MON);
    if (!r.ok) throw new Error(r.problem);
    return JSON.parse(JSON.stringify({ ...r.cfg, trainer: cleanAnswers({ aim: 'run', sport: 'cycle' }) }));
  };
  const older = (s: Record<string, unknown>, edit: (x: Loose) => void = () => {}) => {
    const x = JSON.parse(JSON.stringify(s));
    delete x.trainer.sport;
    delete x.exercise.split.sport;
    edit(x);
    return x;
  };
  it('a save from format 23 without it gets the stored one back, in the answers and the split', () => {
    const s = stored(),
      out = carryForward('cfg', older(s), s, unknownTo('cfg', 23)) as Loose;
    expect(out.trainer.sport).toBe('cycle');
    expect(out.exercise.split.sport).toBe('cycle');
  });
  it('not when that app changed the aim, or chose another split', () => {
    const s = stored(),
      aim = carryForward(
        'cfg',
        older(s, (x) => {
          x.trainer.aim = 'muscle';
          x.exercise.split.aim = 'muscle';
        }),
        s,
        unknownTo('cfg', 23),
      ) as Loose;
    expect(aim.trainer).not.toHaveProperty('sport');
    expect(aim.exercise.split).not.toHaveProperty('sport');
    const other = carryForward(
      'cfg',
      older(s, (x) => {
        x.exercise.split.id = 'fb2';
      }),
      s,
      unknownTo('cfg', 23),
    ) as Loose;
    expect(other.exercise.split).not.toHaveProperty('sport');
  });
  it('a save from this format is taken as it is (back to Running stays Running)', () => {
    const s = stored(),
      out = carryForward('cfg', older(s), s, unknownTo('cfg', FMT)) as Loose;
    expect(out.trainer).not.toHaveProperty('sport');
    expect(out.exercise.split).not.toHaveProperty('sport');
  });
});

/* ---------- the screens ---------- */
type Screen = FunctionComponent<Record<string, unknown>>;
const V: Record<string, Screen> = {};
const text = (name: string, props: Record<string, unknown> = {}): string =>
  renderToStaticMarkup(createElement(V[name] as Screen, props))
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;| /g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/\s+/g, ' ');
const src = (p: string): string => readFileSync(fileURLToPath(new URL(`../../src/${p}`, import.meta.url)), 'utf8');
beforeAll(async () => {
  for (const [file, name] of [
    ['views/setup/Flow.tsx', 'SetupFlow'],
    ['views/settings/trainer.tsx', 'TrainerQuestions'],
    ['views/train/Programme.tsx', 'ProgrammePage'],
  ] as const) {
    const m = (await import(
      /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
    )) as Record<string, Screen>;
    V[name] = m[name] as Screen;
  }
});
async function fresh(): Promise<void> {
  docs();
  F._resetFlowForTest();
  const run: FirstRun = {
    first: 'Ada',
    last: 'Quill',
    handle: '',
    sex: 'female',
    born: '1994-05',
    areas: { exercise: true, study: false, diet: false, planner: false },
    pic: null,
  };
  const deps = {
    saveProfile: async () => true as const,
    savePic: async () => true as const,
    makePic: async () => null,
  };
  expect(await finishFirstRun(run, false, deps)).toBe(true);
}
const draft = (p: Partial<F.ExDraft> = {}): F.ExDraft => ({
  ...F.exDraft(),
  gym: true,
  lifts: 3,
  place: 'gym',
  equip: 'mix',
  level: 'some',
  ...p,
});
const aimPage = (d: F.ExDraft): string => {
  F.keepDraft('exercise', d);
  F.goPage('exercise', 'gym-aim');
  return text('SetupFlow', { view: 'exercise' });
};
const SUB = {
  run: 'General fitness reps, heavier sets on one or two leg lifts, calf raises',
  cycle: 'General fitness reps, heavier sets on one or two leg lifts',
  // Team and Racket sport name their own work once it is built (22 Dec, the team-racket plan 2.2).
  team: 'General fitness reps, heavier sets on one or two leg lifts, plus hamstring, inner-thigh and side-to-side work',
  racket: 'General fitness reps, heavier sets on one or two leg lifts, plus shoulder, trunk and side-to-side work',
  other: 'General fitness reps, heavier sets on one or two leg lifts. Not tailored to one sport.',
};

describe('set-up: "Help with a sport", then "Which sport?" on the same page (mockup 1)', () => {
  beforeEach(() => fresh());
  it('four aims, the fourth "Help with a sport", each with its line (23 Dec); no sport asked until it is picked', () => {
    const t = aimPage(draft());
    expect(t).toContain(
      'What’s your aim? Get stronger Lift heavier; fewer reps, longer rests Build muscle Bigger muscles; moderate weights, more sets General fitness A bit of everything Help with a sport Training around your matches or races',
    );
    expect(t).not.toContain('Help my running');
    expect(t).not.toContain('Which sport?');
  });
  it('picked: the five sports, none picked, each with its line, and "1 left: Which sport?"', () => {
    const d = draft({ aim: 'run', sport: null }),
      t = aimPage(d);
    expect(t).toContain(
      `Which sport? Running ${SUB.run} Cycling ${SUB.cycle} Team sport ${SUB.team} Racket sport ${SUB.racket} Something else ${SUB.other}`,
    );
    const page = registryOf('exercise').find((p) => p.key === 'gym-aim');
    if (!page) throw new Error('no page');
    expect(leftLine(pageGaps(page, d))).toBe('1 left: Which sport?');
    expect(F.exProblem(d)).toBe('Choose your sport');
    // It stays on the page with Next (a follow-up), and nothing is pressed.
    expect(page.follow?.(d as never)).toBe(true);
    expect(t).not.toMatch(/aria-pressed="true"/);
    expect(renderToStaticMarkup(createElement(V.SetupFlow as Screen, { view: 'exercise' }))).not.toMatch(
      /aria-pressed="true"[^>]*>\s*<span class="lbl"><span class="what">(Running|Cycling)/,
    );
  });
  it('Running, Cycling and Something else move on; Team and Racket sport stay, with the match-days link', () => {
    const page = registryOf('exercise').find((p) => p.key === 'gym-aim');
    for (const sport of ['run', 'cycle', 'other'] as const) {
      expect(page?.follow?.(draft({ aim: 'run', sport }) as never), sport).toBe(false);
      expect(aimPage(draft({ aim: 'run', sport }))).not.toContain('Add your match or training days');
    }
    for (const sport of ['team', 'racket'] as const) {
      expect(page?.follow?.(draft({ aim: 'run', sport }) as never), sport).toBe(true);
      expect(aimPage(draft({ aim: 'run', sport }))).toContain('Add your match or training days');
      expect(F.exProblem(draft({ aim: 'run', sport, split: 'fb3' }))).toBeNull();
    }
    // The link opens the session sheet at Something else (an Other), nothing else filled in.
    expect(src('app/views/setup/ExerciseStep.tsx')).toMatch(/sheet\.open\('x', [^)]*'other'\)/);
  });
  it('saved with the sport, in the answers and the split; opened again it comes back', async () => {
    const { exerciseOf } = await import('../../src/shared/model/exerciseplan.ts');
    const d = draft({ aim: 'run', sport: 'cycle' });
    d.split = F.suggested(d);
    expect(F.trainerOf(d)).toMatchObject({ aim: 'run', sport: 'cycle' });
    expect(F.saveArea('exercise', d)).toBeNull();
    expect(exerciseOf(cfg()).plan?.split).toMatchObject({ aim: 'run', sport: 'cycle' });
    expect(cfg().trainer).toMatchObject({ aim: 'run', sport: 'cycle' });
    expect(Object.values(cfg().workouts).flatMap((w) => w.items.map((e) => e.id))).not.toContain('seatedcalf');
    F._resetFlowForTest();
    expect(F.draftOf('exercise')).toMatchObject({ aim: 'run', sport: 'cycle' });
  });
  it('the first run’s plan keeps the sport with the split it builds', async () => {
    const { buildPlan, defaultAnswers } = await import('../../src/app/lib/setup.ts');
    const c = buildPlan({
      ...defaultAnswers(),
      trainer: cleanAnswers({ days: 3, aim: 'run', sport: 'other', level: 'some', place: 'gym' }),
      split: 'fb3',
    });
    expect(exerciseOf(c).plan?.split).toMatchObject({ aim: 'run', sport: 'other' });
    expect(Object.values(c.workouts).flatMap((w) => w.items.map((e) => e.id))).not.toContain('seatedcalf');
  });
  it('someone who chose "Help my running" reads as Running: nothing asked, nothing built again', () => {
    expect(F.trainerOf(draft({ aim: 'run', sport: 'run' }))).not.toHaveProperty('sport');
    // Mid-answer (Help with a sport tapped, no sport yet): asked.
    expect(F.exProblem(draft({ aim: 'run', sport: null, split: 'fb3' }))).toBe('Choose your sport');
    const d = draft({ aim: 'run', sport: 'run' });
    d.split = F.suggested(d);
    expect(F.saveArea('exercise', d)).toBeNull();
    F._resetFlowForTest();
    expect(F.draftOf('exercise')).toMatchObject({ aim: 'run', sport: 'run' });
  });
  it('another aim forgets the sport, so coming back asks again', () => {
    const page = pagesOf('exercise', draft({ aim: 'general' })).find((p) => p.key === 'gym-aim');
    expect(page?.follow?.(draft({ aim: 'general', sport: 'cycle' }) as never)).toBe(false);
    expect(F.trainerOf(draft({ aim: 'general', sport: 'cycle' }))).not.toHaveProperty('sport');
  });
});

describe('Settings › Change programme: "Which sport?" under the aim, only for that aim (mockup 2)', () => {
  beforeEach(() => fresh());
  const q = (a: Record<string, unknown>) =>
    text('TrainerQuestions', { a: cleanAnswers({ days: 3, level: 'some', place: 'gym', ...a }), set: () => {} });
  it('the new label, and the question with every line, Cycling ticked', () => {
    const t = q({ aim: 'run', sport: 'cycle' });
    expect(t).toContain('General fitness Help with a sport Which sport?');
    expect(t).toContain(`Racket sport ${SUB.racket} Something else ${SUB.other} Where you train`);
    const html = renderToStaticMarkup(
      createElement(V.TrainerQuestions as Screen, {
        a: cleanAnswers({ days: 3, aim: 'run', sport: 'cycle' }),
        set: () => {},
      }),
    );
    expect(html).toMatch(/aria-checked="true"[^>]*><span class="lbl"><span class="what">Cycling</);
  });
  it('"Help my running" from before: Help with a sport, Running ticked', () => {
    const html = renderToStaticMarkup(
      createElement(V.TrainerQuestions as Screen, { a: cleanAnswers({ days: 3, aim: 'run' }), set: () => {} }),
    );
    expect(html).toMatch(/aria-checked="true"[^>]*><span class="lbl"><span class="what">Running</);
  });
  it('no sport question for another aim', () => {
    expect(q({ aim: 'muscle' })).not.toContain('Which sport?');
  });
  it('a pick is kept with the answers (Running as none), and goes into the split chosen', async () => {
    const { applySplit } = await import('../../src/app/lib/changes/goals.ts');
    const { exerciseOf } = await import('../../src/shared/model/exerciseplan.ts');
    expect(applySplit(cleanAnswers({ days: 3, aim: 'run', sport: 'racket' }), 'fb3', 0).ok).toBe(true);
    expect(exerciseOf(cfg()).plan?.split?.sport).toBe('racket');
    expect(applySplit(cleanAnswers({ days: 3, aim: 'run' }), 'fb3', 0).ok).toBe(true);
    expect(exerciseOf(cfg()).plan?.split).not.toHaveProperty('sport');
  });
});

describe('Q8: one help line on Your programme, under Workouts, for the sport aim (mockup 6)', () => {
  const LINE =
    'During a season, one gym session a week is often enough to hold on to the strength you’ve built, as long as the weights stay heavy.';
  const page = (aim: 'run' | 'general') => {
    docs({}, (c) => {
      const r = chooseSplit(c, { id: 'ul4', aim, level: 'some', place: 'gym' }, MON);
      if (!r.ok) throw new Error(r.problem);
      Object.assign(c, r.cfg);
    });
    return text('ProgrammePage');
  };
  it('shown for the sport aim, between the workouts and Easier week', () => {
    const t = page('run');
    // In order: the workouts, then the line, then Easier week (plain positions: no pattern built from text).
    const at = t.indexOf(LINE);
    expect(at).toBeGreaterThan(t.indexOf('Lower B'));
    expect(t.indexOf('Easier week', at)).toBeGreaterThan(at);
  });
  it('not for another aim; no season switch anywhere', () => {
    expect(page('general')).not.toContain('During a season');
    expect(page('run')).not.toMatch(/season is on|in season|match ready|recovered/i);
  });
});

describe('wording: no performance or injury claim, none of the banned words, nothing on Today', () => {
  it('every new line', () => {
    const said = [
      ...Object.values(SUB),
      'Help with a sport',
      'Which sport?',
      'Add your match or training days',
      'Choose your sport',
      'During a season, one gym session a week is often enough to hold on to the strength you’ve built, as long as the weights stay heavy.',
      'Sunday follows the football',
      'One day a week has room for the shared leg work only.',
    ].join(' ');
    expect(said).not.toMatch(
      /\bsafe(r|ly)?\b|injur|prevent|protect|missed|nudge|heart-healthy|couch to 5k|faster|power|perform|recover|match ready|tennis elbow|groin|knee pain|keeps your strength/i,
    );
    expect(src('shared/model/trainer.ts')).not.toMatch(/use less energy|sprint a little faster/);
  });
  it('the sport aim adds nothing to Today', () => {
    const today = readdirSync(fileURLToPath(new URL('../../src/app/views/today', import.meta.url)))
      .map((f) => src(`app/views/today/${f}`))
      .join('\n');
    expect(today).not.toMatch(/sport|IN_SEASON|SPORT_CHOICES/);
  });
});
