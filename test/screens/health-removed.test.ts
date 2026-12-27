// The health answers are gone (owner, 22 Dec: "Remove completely. I want these choices to be a conscious choice from
// the user, not one we are prompting or steering down."). No "Your health" step in the first run, no health questions
// anywhere, and no Health answers row in Settings. The protections worked out from what the person already entered (the calorie floors; no loss target under 18 or under
// BMI 18.5) stay. Made-up plans only.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cfg } from '../../src/app/lib/docs.ts';
import { dayTargets } from '../../src/app/lib/dated.ts';
import { floorDue, raiseFloor } from '../../src/app/lib/noloss.ts';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import * as P from '../../src/app/lib/pages.ts';
import { PAGES } from '../../src/app/lib/ui.ts';
import { today } from '../../src/shared/model/dates.ts';
import { defaultGoals } from '../../src/shared/model/goals.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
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
  it('no app file reads or keeps the answers', () => {
    const readers = CODE.filter(({ s }) => /settings\.health\b|\bs\.health\b|\.health\b|healthanswers/.test(s)).map(
      ({ f }) => f,
    );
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
      planBy: 'days',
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
