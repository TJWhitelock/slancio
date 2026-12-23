// The health answers are gone (owner, 22 Dec: "Remove completely. I want these choices to be a conscious choice from
// the user, not one we are prompting or steering down."). No "Your health" step in the first run, no health questions
// anywhere, no Health answers row in Settings, and nothing the app offers or plans depends on answers stored before.
// The answers already stored are erased: on this phone on opening, and by the Worker on every save and read.
// The protections worked out from what the person already entered (the calorie floors; no loss target under 18 or under
// BMI 18.5) stay. Made-up plans only.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as ex from '../../src/app/lib/changes/exercise.ts';
import { cfg, getDoc, loadLocal } from '../../src/app/lib/docs.ts';
import { dayTargets } from '../../src/app/lib/dated.ts';
import { floorDue, raiseFloor } from '../../src/app/lib/noloss.ts';
import { LS } from '../../src/app/lib/storage.ts';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { liftDue, liftGates } from '../../src/app/lib/lift.ts';
import * as P from '../../src/app/lib/pages.ts';
import { PAGES } from '../../src/app/lib/ui.ts';
import { carrySave, FMT } from '../../src/shared/model/carry.ts';
import { defaultCardio, weekPlan } from '../../src/shared/model/cardio.ts';
import { addD, today } from '../../src/shared/model/dates.ts';
import { exerciseOf, exerciseOn } from '../../src/shared/model/exerciseplan.ts';
import { defaultGoals } from '../../src/shared/model/goals.ts';
import { mergePlan } from '../../src/shared/model/merge.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import { MON, useDocs } from '../fixtures.ts';

const ROOT = resolve(new URL('../..', import.meta.url).pathname);
const APP = join(ROOT, 'src/app');
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
  });
}
const SRC = files(APP).map((f) => ({ f: f.slice(ROOT.length + 1), s: readFileSync(f, 'utf8') }));
/** The code without its comments: what can reach the screen. */
const CODE = SRC.map(({ f, s }) => ({
  f,
  s: s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1'),
}));
/** Answers that used to stop training, hold the targets, hide tracking and add calories. */
/** The answers as they were stored (20 Dec), for plans that still hold them. */
type Health = { v: 1 } & Record<string, unknown>;
const EVERY: Health = { v: 1, chest: true, told: true, cond: true, meds: true, hyper: true, eat: 'now' };
const PREGNANT: Health = { v: 1, baby: 'pregnant', limit: true, due: '2027-03' };
const her =
  (h?: Health, born = '1996-03') =>
  (c: Cfg) => {
    Object.assign(c, { goals: defaultGoals() });
    c.settings.sex = 'female';
    c.settings.born = born;
    if (h) (c.settings as unknown as Record<string, unknown>).health = h;
  };

describe('nothing asks about health', () => {
  it('the step, the Settings page, the gates and their words are gone', () => {
    for (const f of [
      'src/app/views/setup/Health.tsx',
      'src/app/views/settings/health.tsx',
      'src/app/lib/health.ts',
      'src/app/lib/healthwords.ts',
    ])
      expect(existsSync(join(ROOT, f)), f).toBe(false);
  });
  it('no app file reads the stored answers (only the erasing on opening deletes them)', () => {
    const readers = CODE.filter(({ s }) =>
      /settings\.health\b|\bs\.health\b|healthanswers/.test(s.replace(/delete [\w.]*\.health;/g, '')),
    ).map(({ f }) => f);
    expect(readers).toEqual([]);
  });
  it('none of the questions, or the lines about them, is left in the app', () => {
    const asks =
      /Your health|Health answers|Have you been told|pregnan|breastfeed|had a baby|Hypermobility|ME\/CFS|about eating|chest pain|Stop just short of locking out|Due month/i;
    const left = CODE.filter(({ s }) => asks.test(s)).map(({ f, s }) => `${f}: ${s.match(asks)?.[0]}`);
    expect(left).toEqual([]);
  });
  it('Settings has no Health answers page', () => {
    expect(PAGES.health).toBeUndefined();
  });
});

describe('the first run', () => {
  it('goes from About you straight to the first area: no Your health step, part or Back', async () => {
    useDocs();
    F._resetFlowForTest();
    const run: FirstRun = {
      first: 'Sam',
      last: 'Kerr',
      handle: '',
      sex: 'female',
      born: '1996-03',
      areas: { exercise: true, diet: true, study: false, planner: false },
      pic: null,
    };
    const deps = {
      saveProfile: async () => true as const,
      savePic: async () => true as const,
      makePic: async () => null,
    };
    expect(await finishFirstRun(run, false, deps)).toBe(true);
    expect(F.flowView()).toBe('exercise');
    const all = { exercise: true, diet: true, study: true, planner: true };
    expect(P.aboutProgress(all).parts).toBe(7);
    expect(P.partsOf(['exercise', 'diet']).map((p) => p.name)).toEqual([
      'About you',
      'Exercise',
      'Nutrition',
      'Habits',
      'Your plan',
    ]);
    expect(F.backOf('exercise', F.exDraft())).toBeNull();
  });
});

describe('answers stored before change nothing', () => {
  const ownTarget = (kcal: number): F.DietDraft => ({
    ...F.dietDraft(),
    diet: 'any',
    allergens: [],
    food: 'mfp',
    targets: 'own',
    kcal,
    kcalOk: kcal,
    protein: 100,
  });
  const calc: F.DietDraft = {
    ...F.dietDraft(),
    diet: 'any',
    allergens: [],
    food: 'mfp',
    targets: 'calc',
    age: 30,
    height: 170,
    weight: 70,
    day: 'sit',
    sessions: 1,
    aim: 'lose',
    pace: 'gentle',
  };
  for (const [name, h] of [
    ['every training and eating answer', EVERY],
    ['pregnant, told to limit exercise', PREGNANT],
    ['breastfeeding, under six weeks', { v: 1, baby: 'had', ago: 'u6', agoOn: today(), feed: true } as Health],
  ] as const)
    it(`${name}: the full set-up, Lose fat, the plain floors`, () => {
      useDocs({}, her(h));
      const pages = P.pagesOf('exercise', { ...F.exDraft(), gym: true, cardio: 'yes' }).map((p) => p.key);
      expect(pages).not.toContain('ex-own');
      expect(pages).toContain('gym-level');
      // Lose fat is offered and worked out, with nothing added for the answers.
      expect(F.calcResult(calc)).not.toBeNull();
      useDocs({}, her());
      const without = F.calcResult(calc);
      useDocs({}, her(h));
      expect(F.calcResult(calc)).toEqual(without);
      // A typed 1,300 is the person's to choose (asked once), not refused.
      expect(F.dietGaps('diet-main', ownTarget(1300)).map((g) => g.q)).not.toContain('kcal');
    });
});

describe('protections from what the person entered stay', () => {
  const calc = (weight: number, age = 30): F.DietDraft => ({
    ...F.dietDraft(),
    diet: 'any',
    allergens: [],
    food: 'mfp',
    targets: 'calc',
    age,
    height: 170,
    weight,
    day: 'sit',
    sessions: 1,
    aim: 'lose',
    pace: 'gentle',
  });
  it('the plain floors: under 1,200 refused for women', () => {
    useDocs({}, her());
    const d = { ...F.dietDraft(), diet: 'any', allergens: [], food: 'mfp', targets: 'own', kcal: 1100, protein: 90 };
    expect(F.dietGaps('diet-main', d as F.DietDraft).map((g) => g.q)).toContain('kcal');
  });
  it('under 18 from Born: typed targets held at 1,400 with no "use anyway"', () => {
    useDocs({}, her(undefined, `${Number(today().slice(0, 4)) - 16}-01`));
    const d = { ...F.dietDraft(), diet: 'any', allergens: [], food: 'mfp', targets: 'own', kcal: 1300, kcalOk: 1300 };
    expect(F.dietGaps('diet-main', { ...d, protein: 90 } as F.DietDraft).map((g) => g.q)).toContain('kcal');
  });
  it('BMI under 18.5: no Lose fat', () => {
    useDocs({}, her());
    expect(F.calcResult(calc(52))).toBeNull();
    expect(F.calcResult(calc(70))).not.toBeNull();
  });
});

describe('the gates lift from today', () => {
  it('nothing hard suggested (set by an answer before) goes from today; the days gone by keep it', () => {
    useDocs({ [MON]: { t: {} } as never }, her(EVERY));
    expect(ex.saveCardio({ ...defaultCardio(MON), perWeek: 4, easyOnly: true }, MON).ok).toBe(true);
    expect(liftDue()).toBe(true);
    liftGates(today());
    expect(exerciseOf(cfg()).plan?.cardio?.easyOnly).toBeUndefined();
    expect(exerciseOn(cfg(), MON)?.cardio?.easyOnly).toBe(true);
    expect(liftDue()).toBe(false);
    // A week gone by with it still plans nothing hard.
    expect(weekPlan({ plan: { ...defaultCardio(MON), perWeek: 4, easyOnly: true }, date: MON }).hard).toBe(0);
  });
  it('a calorie target with calories added for an answer keeps its number', () => {
    useDocs({}, (c) => {
      her({ v: 1, baby: 'had', ago: 'o12', agoOn: addD(today(), -100), feed: true, added: 330 })(c);
      c.settings.kcal = 2330;
    });
    expect(liftDue()).toBe(false);
    liftGates(today());
    expect(cfg().settings.kcal).toBe(2330);
  });
});

describe('an older app puts "nothing hard suggested" back: lifted again', () => {
  it('lifted from the day it is seen again; the days it was in the plan keep it', () => {
    useDocs({ [MON]: { t: {} } as never }, her());
    expect(ex.saveCardio({ ...defaultCardio(MON), perWeek: 4, easyOnly: true }, MON).ok).toBe(true);
    liftGates(addD(MON, 7));
    // An older app on another phone re-applies its gate later (a sync brings it back).
    expect(ex.saveCardio({ ...defaultCardio(MON), perWeek: 4, easyOnly: true }, addD(MON, 14)).ok).toBe(true);
    expect(liftDue()).toBe(true);
    liftGates(addD(MON, 21));
    expect(exerciseOf(cfg()).plan?.cardio?.easyOnly).toBeUndefined();
    expect(exerciseOn(cfg(), addD(MON, 14))?.cardio?.easyOnly).toBe(true);
    expect(exerciseOn(cfg(), addD(MON, 7))?.cardio?.easyOnly).toBeUndefined();
    expect(exerciseOn(cfg(), MON)?.cardio?.easyOnly).toBe(true);
  });
});

describe('no loss target raises a calorie target under its floor, for everyone, from today', () => {
  const young = `${Number(today().slice(0, 4)) - 16}-01`;
  const plan = (sex: 'female' | 'male', born: string, kcal: number, calc?: Cfg['settings']['calc']) =>
    useDocs({ [MON]: { t: {} } as never }, (c) => {
      Object.assign(c, { goals: defaultGoals() });
      c.settings.sex = sex;
      c.settings.born = born;
      c.settings.kcal = kcal;
      if (calc) c.settings.calc = calc;
    });
  it('under 18: 1,300 goes to 1,400 from today, with no answers stored; the days gone by keep 1,300; once only', () => {
    plan('female', young, 1300);
    expect(floorDue()).toBe(true);
    raiseFloor(today());
    expect(cfg().settings.kcal).toBe(1400);
    expect(dayTargets(MON).kcal).toBe(1300);
    expect(floorDue()).toBe(false);
    const was = JSON.stringify(cfg());
    raiseFloor(today());
    expect(JSON.stringify(cfg())).toBe(was);
  });
  it('BMI under 18.5 from the calculator: a man’s 1,600 goes to 1,900', () => {
    plan('male', '1996-03', 1600, { born: 1996, height: 180, weight: 58, day: 'sit', sessions: 0, aim: 'keep' });
    expect(floorDue()).toBe(true);
    raiseFloor(today());
    expect(cfg().settings.kcal).toBe(1900);
  });
  it('nobody else: an adult’s own 1,300, no target, or one at the floor stay as they are', () => {
    plan('female', '1996-03', 1300);
    expect(floorDue()).toBe(false);
    plan('female', young, 0);
    expect(floorDue()).toBe(false);
    plan('female', young, 1400);
    expect(floorDue()).toBe(false);
  });
});

describe('the answers already stored are erased', () => {
  const docs = useDocs;
  const older = (h: Health): Cfg => {
    docs({}, her(h));
    return JSON.parse(JSON.stringify(cfg())) as Cfg;
  };
  it('cleaning drops them, and merging never brings them back', () => {
    const c = older(PREGNANT);
    expect('health' in cleanCfg(c).settings).toBe(false);
    useDocs({}, her());
    expect('health' in mergePlan(cfg(), c, '2026-12-22').settings).toBe(false);
  });
  it('a save from an older app that still has them: gone, and nothing else in the plan changes', () => {
    const withIt = older(PREGNANT),
      without = JSON.parse(JSON.stringify(withIt)) as Cfg;
    delete (without.settings as unknown as Record<string, unknown>).health;
    for (const fmt of [22, 23, 30, FMT]) {
      const a = carrySave('cfg', withIt, withIt, fmt, '2026-12-22') as Cfg,
        b = carrySave('cfg', without, without, fmt, '2026-12-22') as Cfg;
      expect('health' in a.settings, String(fmt)).toBe(false);
      expect(a).toEqual(b);
    }
  });
  it('this phone’s stored copy loses them on opening; nothing else in it changes', () => {
    const store = new Map<string, string>();
    const ls = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      key: (i: number) => [...store.keys()][i] ?? null,
      get length() {
        return store.size;
      },
      clear: () => store.clear(),
    };
    const was = (globalThis as { localStorage?: unknown }).localStorage;
    (globalThis as { localStorage?: unknown }).localStorage = ls;
    try {
      const c = older(EVERY);
      store.set(`${LS}cfg`, JSON.stringify({ t: 5, data: c, fmt: 28 }));
      loadLocal();
      expect('health' in cfg().settings).toBe(false);
      const kept = JSON.parse(store.get(`${LS}cfg`) ?? '{}') as { t: number; fmt: number; data: Cfg };
      expect('health' in kept.data.settings).toBe(false);
      delete (c.settings as unknown as Record<string, unknown>).health;
      expect(kept).toEqual({ t: 5, data: c, fmt: 28 });
      expect(getDoc('cfg')?.t).toBe(5);
    } finally {
      (globalThis as { localStorage?: unknown }).localStorage = was;
    }
  });
});
