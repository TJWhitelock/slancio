// Sex in About you (owner, 15 Dec): asked once, one tap, required; stored, used by the calorie calculator and its
// floors (nutrition reference, agreed rules: "Prefer not to say" uses the male floors), and by whether the period
// option is offered. Existing plans set it in Settings. Made-up people only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { finishFirstRun, firstRunProblem, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as files from '../../src/app/lib/changes/files.ts';
import { suggestTargets } from '../../src/app/lib/setup.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { carryForward, unknownTo } from '../../src/shared/model/carry.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { useDocs } from '../fixtures.ts';

const run = (o: Partial<FirstRun> = {}): FirstRun => ({
  first: 'Robin',
  last: 'Kerr',
  handle: 'robin_kerr',
  sex: 'female',
  born: '1996-03',
  areas: { exercise: true, study: false, diet: false, planner: false },
  pic: null,
  ...o,
});
const deps = { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null };

describe('About you asks Sex', () => {
  it('is required, after the names and before the username', () => {
    expect(firstRunProblem(run({ sex: '' }), true)).toEqual({ field: 'sex', why: 'Choose one' });
    expect(firstRunProblem(run({ sex: '', first: '' }), true)?.field).toBe('first');
    expect(firstRunProblem(run({ sex: '', handle: '' }), true)?.field).toBe('sex');
    expect(firstRunProblem(run(), true)).toBeNull();
  });
  it.each(['female', 'male', 'unsaid'] as const)('is stored with the new plan as given: %s', async (sex) => {
    useDocs();
    expect(await finishFirstRun(run({ sex }), false, deps)).toBe(true);
    expect(cfg().settings.sex).toBe(sex);
  });
});

describe('the stored sex', () => {
  beforeEach(() => useDocs());
  it('keeps the three answers and drops anything else', () => {
    for (const v of ['female', 'male', 'unsaid'] as const) {
      const c = cleanCfg({ ...cfg(), settings: { ...cfg().settings, sex: v } });
      expect(c.settings.sex).toBe(v);
    }
    for (const v of ['', 'Female', 'other', 1, null, '__proto__']) {
      const c = cleanCfg({ ...cfg(), settings: { ...cfg().settings, sex: v as never } });
      expect('sex' in c.settings, String(v)).toBe(false);
    }
  });
  it('is kept when an older app saves the plan without it', () => {
    useDocs({}, (c) => {
      c.settings.sex = 'male';
    });
    const stored = cfg(),
      old = JSON.parse(JSON.stringify(stored)) as Cfg;
    delete old.settings.sex;
    for (const f of [0, 9, 11])
      expect(cleanCfg(carryForward('cfg', old, stored, unknownTo('cfg', f)) as Cfg).settings.sex, String(f)).toBe(
        'male',
      );
  });
  it('can be set and changed in Settings, for plans made before it was asked', () => {
    expect(cfg().settings.sex).toBeUndefined();
    A.setSex('unsaid');
    expect(cfg().settings.sex).toBe('unsaid');
    A.setSex('female');
    expect(cfg().settings.sex).toBe('female');
    A.setSex('nonsense' as never);
    expect(cfg().settings.sex).toBe('female');
  });
});

describe('the calorie calculator', () => {
  const body = {
    age: 30,
    height: 165,
    weight: 55,
    day: 'sit' as const,
    sessions: 0 as const,
    aim: 'lose' as const,
    pace: 'standard' as const,
  };
  it('never suggests losing below the default floors: 1,400 (female), 1,900 (male, and Prefer not to say)', () => {
    const big = { ...body, height: 185, weight: 95, day: 'feet' as const, sessions: 2 as const };
    expect(suggestTargets({ ...big, sex: 'female' })?.kcal).toBeGreaterThanOrEqual(1400);
    expect(suggestTargets({ ...big, sex: 'male' })?.kcal).toBeGreaterThanOrEqual(1900);
    expect(suggestTargets({ ...big, sex: 'unsaid' })?.kcal).toBeGreaterThanOrEqual(1900);
  });
  it('never turns a floor into a surplus: losing or keeping is never above maintenance (review, 15 Dec)', () => {
    // Unless maintenance is under the hard floor (calorie floors, 17 Dec): then the answer is the floor, never a
    // target Slancio would refuse.
    const stop = { female: 1200, male: 1500, unsaid: 1500 };
    for (const sex of ['female', 'male', 'unsaid'] as const)
      for (const aim of ['lose', 'keep'] as const) {
        const r = suggestTargets({ ...body, height: 150, weight: 45, sex, aim });
        expect(r, `${sex} ${aim}`).not.toBeNull();
        expect(r?.kcal ?? 0, `${sex} ${aim}`).toBeLessThanOrEqual(
          Math.max(Math.ceil((r?.tdee ?? 0) / 50) * 50, stop[sex]),
        );
        expect(r?.kcal ?? 0, `${sex} ${aim}`).toBeGreaterThanOrEqual(stop[sex]);
      }
    // A small man losing: maintenance (about 1,500) is under the 1,900 floor, so the floor stops at maintenance.
    const small = suggestTargets({ ...body, height: 150, weight: 45, sex: 'male' });
    expect(small?.kcal).toBeLessThan(1900);
  });
  it('keeps a deficit to 600 kcal a day at most', () => {
    const big = suggestTargets({
      sex: 'male',
      age: 30,
      height: 190,
      weight: 120,
      day: 'manual' as const,
      sessions: 3 as const,
      aim: 'lose',
      pace: 'standard',
    });
    expect(big).not.toBeNull();
    expect((big?.tdee ?? 0) - (big?.kcal ?? 0)).toBeLessThanOrEqual(600);
  });
});

describe('profile files (review, 15 Dec)', () => {
  it('leave sex out of a file made for someone else, and a file loaded over a plan keeps the person’s own', () => {
    useDocs({}, (c) => {
      c.settings.sex = 'female';
    });
    const prof = JSON.parse(files.profileText('2026-12-16')) as { docs: { cfg: { data: Cfg } } };
    expect('sex' in prof.docs.cfg.data.settings).toBe(false);
    const other = cleanCfg({ ...defaultCfg(), settings: { ...defaultCfg().settings, sex: 'male' } });
    const txt = JSON.stringify({ app: 'plan-tracker', kind: 'setup', v: 1, docs: { cfg: { t: 9, data: other } } });
    expect(files.restoreFrom(txt, '2026-12-16').ok).toBe(true);
    expect(cfg().settings.sex).toBe('female');
    // Someone with none set gets none, not the file's.
    useDocs();
    expect(files.restoreFrom(txt, '2026-12-16').ok).toBe(true);
    expect(cfg().settings.sex).toBeUndefined();
  });
});

describe('the Settings sheet', () => {
  it('opens with the three answers (it once crashed, read as a number setting)', async () => {
    useDocs();
    const m = (await import(
      /* @vite-ignore */ fileURLToPath(new URL('../../src/app/components/sheets/settings.tsx', import.meta.url))
    )) as Record<string, FunctionComponent<Record<string, unknown>>>;
    const h = renderToStaticMarkup(
      createElement(m.SettingSheet as FunctionComponent<Record<string, unknown>>, { k: 'sex' }),
    );
    for (const n of ['Female', 'Male', 'Prefer not to say']) expect(h).toContain(`>${n}<`);
  });
});

describe('the calculator uses the stored sex', () => {
  let Suggest: FunctionComponent<Record<string, unknown>>;
  beforeAll(async () => {
    const m = (await import(
      /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/onboarding/fields.tsx', import.meta.url))
    )) as Record<string, FunctionComponent<Record<string, unknown>>>;
    Suggest = m.Suggest as FunctionComponent<Record<string, unknown>>;
  });
  it('asks Sex only when it is not known', () => {
    useDocs();
    expect(renderToStaticMarkup(createElement(Suggest, { onUse: () => {} }))).toContain('>Sex<');
    useDocs({}, (c) => {
      c.settings.sex = 'female';
    });
    expect(renderToStaticMarkup(createElement(Suggest, { onUse: () => {} }))).not.toContain('>Sex<');
  });
});
