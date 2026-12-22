// Yoga batch C, item 16 (owner, 19 Dec: Q9 recommended): "Stretch at the end of sessions?" No · 5 minutes · 10
// minutes, nothing selected. A page of its own at the end of Exercise set-up (once the sessions are known), skippable
// (no answer means no step), and the same choice in Settings › Exercise. Item 19's remembered answer ("Tick Stretch for
// today too?") is kept beside it. Both are new settings an older app would drop, so they are format 27 and carried
// (26 is the recipes branch's Meal preferences).
// Made-up people only.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { areaGaps, pageGaps, pagesOf, qOf, registryOf } from '../../src/app/lib/pages.ts';
import * as A from '../../src/app/lib/actions.ts';
import { carryForward, FMT, OWNED, unknownTo } from '../../src/shared/model/carry.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import { useDocs } from '../fixtures.ts';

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
const src = (p: string): string => readFileSync(fileURLToPath(new URL(`../../src/${p}`, import.meta.url)), 'utf8');

beforeAll(async () => {
  await load('views/setup/Flow.tsx', 'SetupFlow');
  await load('views/settings/areas.tsx', 'ExerciseSettings');
});

// Called under another name: Biome's hooks rule reads useDocs inside a plain function as a React hook.
const docs = useDocs;
async function fresh(): Promise<void> {
  docs();
  F._resetFlowForTest();
  const run: FirstRun = {
    first: 'Sam',
    last: 'Kerr',
    handle: '',
    sex: 'female',
    born: '1996-03',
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
const gym = (p: Partial<F.ExDraft> = {}): F.ExDraft => ({
  ...F.exDraft(),
  gym: true,
  lifts: 3,
  place: 'gym',
  equip: 'mix',
  level: 'some',
  aim: 'general',
  split: 'ppl3',
  ...p,
});
const ctx = { stop: false, noRun: false, planner: false };

describe('the set-up page', () => {
  it('is the Exercise flow’s last page, asked once the sessions are known, and only with gym or cardio', () => {
    const keys = registryOf('exercise').map((p) => p.key);
    expect(keys.at(-1)).toBe('ex-stretch');
    const p = registryOf('exercise').at(-1);
    if (!p) throw new Error('no page');
    expect(qOf(p, gym(), ctx)).toBe('Stretch at the end of sessions?');
    expect(pagesOf('exercise', gym(), ctx).at(-1)?.key).toBe('ex-stretch');
    expect(pagesOf('exercise', { ...F.exDraft(), cardio: 'yes' }, ctx).at(-1)?.key).toBe('ex-stretch');
    expect(pagesOf('exercise', F.exDraft(), ctx).map((x) => x.key)).not.toContain('ex-stretch');
    // A health stop: your own cardio week only, on one page.
    expect(pagesOf('exercise', gym(), { ...ctx, stop: true }).map((x) => x.key)).toEqual(['ex-own']);
  });
  it('needs no answer: nothing selected is no step', () => {
    const p = registryOf('exercise').find((x) => x.key === 'ex-stretch');
    if (!p) throw new Error('no page');
    expect(pageGaps(p, gym(), ctx)).toEqual([]);
    expect(pageGaps(p, gym({ stretch: 10 }), ctx)).toEqual([]);
  });
  it('shows No · 5 minutes · 10 minutes with none selected, “For flexibility. Optional.”, and Next', async () => {
    await fresh();
    F.keepDraft('exercise', gym());
    F.goPage('exercise', 'ex-stretch');
    const h = html('SetupFlow', { view: 'exercise' });
    expect(h).toContain('data-page="ex-stretch"');
    expect(h).toContain('Stretch at the end of sessions?');
    for (const l of ['No', '5 minutes', '10 minutes'])
      expect(h).toMatch(new RegExp(`role="radio" aria-checked="false"[^>]*>${l}<`));
    expect(h).not.toContain('aria-checked="true"');
    expect(h).toContain('For flexibility. Optional.');
    expect(h).toMatch(/>Next</);
  });
  it('saving Exercise keeps the answer in settings; no answer keeps none', async () => {
    await fresh();
    expect(F.saveArea('exercise', gym({ stretch: 5 }))).toBeNull();
    expect(cfg().settings.stretchEnd).toBe(5);
    await fresh();
    expect(F.saveArea('exercise', gym())).toBeNull();
    expect(cfg().settings.stretchEnd).toBeUndefined();
    await fresh();
    expect(F.saveArea('exercise', gym({ stretch: 0 }))).toBeNull();
    expect(cfg().settings.stretchEnd).toBe(0);
  });
  it('opened again, the page has the answer saved', () => {
    useDocs();
    F._resetFlowForTest();
    A.setStretchEnd(10);
    expect(F.draftOf('exercise').stretch).toBe(10);
  });
});

describe('Next before the stretch page (review: an earlier answer still missing)', () => {
  // Cardio only, every answer given: Run, sessions suggested, three a week.
  const cardioOnly = (p: Partial<F.ExDraft> = {}): F.ExDraft => ({
    ...F.exDraft(),
    gym: false,
    cardio: 'yes',
    cardioActs: ['cycle'],
    cardioSet: 'no',
    cardioWay: 'suggest',
    cardioPer: 3,
    cardioUsual: { cycle: { mins: 45 } },
    ...p,
  });
  it('the happy path: Next on “Your week” and on the gym days page opens the stretch page', async () => {
    await fresh();
    expect(areaGaps('exercise', cardioOnly())).toEqual([]);
    F.goPage('exercise', 'cardio-week');
    expect(F.nextFrom('exercise', cardioOnly())).toBeNull();
    expect(F.pageOf('exercise', cardioOnly())).toBe('ex-stretch');
    await fresh();
    const d = gym({ gymDays: F.usualGymDays(gym()) });
    expect(areaGaps('exercise', d)).toEqual([]);
    F.goPage('exercise', 'gym-days');
    expect(F.nextFrom('exercise', d)).toBeNull();
    expect(F.pageOf('exercise', d)).toBe('ex-stretch');
  });
  it('Next on “Your week” with an earlier answer cleared names it and opens its page, not the stretch page', async () => {
    await fresh();
    const d = cardioOnly({ cardioPer: null });
    F.goPage('exercise', 'cardio-week');
    const g = F.nextFrom('exercise', d);
    expect(g?.problem).toBe('Choose cardio sessions a week');
    expect(F.pageOf('exercise', d)).toBe('cardio-days');
  });
  it('the same on the gym days page (gym only)', async () => {
    await fresh();
    const d = gym({ gymDays: F.usualGymDays(gym()), equip: null });
    F.goPage('exercise', 'gym-days');
    const g = F.nextFrom('exercise', d);
    expect(g?.problem).toBe('Choose what your gym has');
    expect(F.pageOf('exercise', d)).toBe('gym-equip');
  });
});

describe('Settings › Exercise', () => {
  it('the same question, none selected until answered, with the library and the help screen', () => {
    useDocs();
    let h = html('ExerciseSettings');
    expect(h).toContain('Stretch at the end of sessions?');
    expect(h).toContain('For flexibility. Optional.');
    expect(h).not.toMatch(/aria-checked="true"[^>]*>(No|5 minutes|10 minutes)</);
    expect(h).toContain('Stretches');
    expect(h).toContain('What stretching does');
    A.setStretchEnd(5);
    h = html('ExerciseSettings');
    expect(h).toMatch(/aria-checked="true"[^>]*>5 minutes</);
  });
  it('“Tick Stretch for today too?” is there only with a Stretch habit, none selected until answered', () => {
    useDocs();
    expect(html('ExerciseSettings')).not.toContain('Tick Stretch for today too?');
    useDocs({}, (c) => {
      c.habits.push({ k: 'hs', label: 'Stretch', sub: '', routine: 'stretch' });
    });
    let h = html('ExerciseSettings');
    expect(h).toContain('Tick Stretch for today too?');
    expect(h).not.toMatch(/aria-checked="true"[^>]*>(Yes, always|No, keep them separate)</);
    A.setStretchTick('never');
    h = html('ExerciseSettings');
    expect(h).toMatch(/aria-checked="true"[^>]*>No, keep them separate</);
  });
});

describe('stored', () => {
  it('the size is No (0), 5 or 10; the tick answer is always or never; anything else is dropped', () => {
    const c = defaultCfg(),
      s = c.settings as unknown as Record<string, unknown>;
    s.stretchEnd = 5;
    s.stretchTick = 'always';
    expect(cleanCfg(c).settings.stretchEnd).toBe(5);
    expect(cleanCfg(c).settings.stretchTick).toBe('always');
    s.stretchEnd = 0;
    s.stretchTick = 'never';
    expect(cleanCfg(c).settings.stretchEnd).toBe(0);
    expect(cleanCfg(c).settings.stretchTick).toBe('never');
    s.stretchEnd = 7;
    s.stretchTick = 'sometimes';
    expect(cleanCfg(c).settings.stretchEnd).toBeUndefined();
    expect(cleanCfg(c).settings.stretchTick).toBeUndefined();
  });
  it('format 27: an older app’s save keeps both (carried forward)', () => {
    expect(FMT).toBe(29);
    for (const k of ['stretchEnd', 'stretchTick'])
      expect(OWNED.find((o) => o.k === k)).toEqual({ k, since: 27, path: ['settings', k] });
    // A save from an app before format 27 drops both; the stored answers come back. A format 25 save (the physio
    // list's) drops Meal preferences too, which come back; a format 26 save (Meal preferences') keeps its own.
    const stored = defaultCfg();
    stored.settings.stretchEnd = 10;
    stored.settings.stretchTick = 'always';
    stored.settings.foodPrefs = { lessSalt: true };
    for (const f of [25, 26]) {
      const older = structuredClone(stored);
      delete older.settings.stretchEnd;
      delete older.settings.stretchTick;
      if (f === 25) delete older.settings.foodPrefs;
      else older.settings.foodPrefs = { moderateProtein: true };
      const got = cleanCfg(carryForward('cfg', older, stored, unknownTo('cfg', f))) as Cfg;
      expect(got.settings.stretchEnd).toBe(10);
      expect(got.settings.stretchTick).toBe('always');
      expect(got.settings.foodPrefs).toEqual(f === 25 ? { lessSalt: true } : { moderateProtein: true });
    }
    // A save from this version is taken as it is: No (0) stays No.
    const now = structuredClone(stored);
    now.settings.stretchEnd = 0;
    expect((cleanCfg(carryForward('cfg', now, stored, unknownTo('cfg', FMT))) as Cfg).settings.stretchEnd).toBe(0);
  });
  it('No answer, no step, and nothing is set for the person', () => {
    expect(defaultCfg().settings.stretchEnd).toBeUndefined();
    expect(defaultCfg().settings.stretchTick).toBeUndefined();
    expect(src('shared/model/carry.ts')).toContain('FMT_STRETCH = 27');
  });
});
