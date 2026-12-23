// The health answers are gone (owner, 22 Dec: "Remove completely. I want these choices to be a conscious choice from
// the user, not one we are prompting or steering down."). No "Your health" step in the first run, no health questions
// anywhere, no Health answers row in Settings, and nothing the app offers or plans depends on answers stored before.
// The answers already stored are carried as they are (cleaning, merging, older apps), to be erased in a later release.
// The protections worked out from what the person already entered (the calorie floors; no loss target under 18 or under
// BMI 18.5) stay. Made-up plans only.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as ex from '../../src/app/lib/changes/exercise.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { liftDue, liftGates } from '../../src/app/lib/lift.ts';
import * as P from '../../src/app/lib/pages.ts';
import { PAGES } from '../../src/app/lib/ui.ts';
import { carrySave } from '../../src/shared/model/carry.ts';
import { defaultCardio, weekPlan } from '../../src/shared/model/cardio.ts';
import { addD, today } from '../../src/shared/model/dates.ts';
import { exerciseOf, exerciseOn } from '../../src/shared/model/exerciseplan.ts';
import { defaultGoals } from '../../src/shared/model/goals.ts';
import type { Health } from '../../src/shared/model/healthanswers.ts';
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
const EVERY: Health = { v: 1, chest: true, told: true, cond: true, meds: true, hyper: true, eat: 'now' };
const PREGNANT: Health = { v: 1, baby: 'pregnant', limit: true, due: '2027-03' };
const her =
  (h?: Health, born = '1996-03') =>
  (c: Cfg) => {
    Object.assign(c, { goals: defaultGoals() });
    c.settings.sex = 'female';
    c.settings.born = born;
    if (h) c.settings.health = h;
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
  it('no app file reads the stored answers', () => {
    const readers = SRC.filter(({ s }) => /settings\.health\b|\bs\.health\b|healthanswers/.test(s)).map(({ f }) => f);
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

describe('the answers already stored are carried until they are erased', () => {
  it('cleaned, merged and kept by an older save as before', () => {
    useDocs({}, her(PREGNANT));
    expect(cleanCfg(cfg()).settings.health).toEqual(PREGNANT);
    const none = JSON.parse(JSON.stringify(cfg())) as Cfg;
    delete none.settings.health;
    expect(mergePlan(none, cfg(), '2026-12-22').settings.health).toEqual(PREGNANT);
    expect((carrySave('cfg', none, cfg(), 22, '2026-12-22') as Cfg).settings.health).toEqual(PREGNANT);
  });
});
