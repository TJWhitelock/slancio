// Onboarding redesign, part B (20 Dec; Fable's review M1, M2, S4 to S7, the owner's answers and the approved mockups):
// the gym as a page a question with its time, Cardio as short pages, and Nutrition with the calculator as pages.
// Made-up people only.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { areaGaps, pagesOf } from '../../src/app/lib/pages.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { useDocs as docs } from '../fixtures.ts';

type Mod = Record<string, unknown>;
const M: Record<string, Mod> = {};
const load = async (file: string): Promise<Mod> =>
  (await import(/* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url)))) as Mod;
const el = (file: string, name: string, p: Record<string, unknown>) =>
  createElement(M[file]?.[name] as FunctionComponent<Record<string, unknown>>, p);
beforeAll(async () => {
  for (const f of ['views/setup/Flow.tsx', 'components/sheets/cardio.tsx', 'views/onboarding/fields.tsx'])
    M[f] = await load(f);
});
const src = (p: string): string => readFileSync(fileURLToPath(new URL(`../../src/${p}`, import.meta.url)), 'utf8');
const ALL = { exercise: true, study: true, diet: true, planner: true };
async function fresh(areas: FirstRun['areas'] = ALL): Promise<void> {
  docs();
  F._resetFlowForTest();
  const run: FirstRun = {
    first: 'Sam',
    last: 'Kerr',
    handle: '',
    sex: 'female',
    born: '1996-03',
    areas,
    planBy: areas.planner ? 'times' : 'days',
    pic: null,
  };
  expect(
    await finishFirstRun(run, false, {
      saveProfile: async () => true as const,
      savePic: async () => true as const,
      makePic: async () => null,
    }),
  ).toBe(true);
}
/** The flow's screen for an area at a page, as markup. */
function at(area: 'exercise' | 'diet' | 'planner', page: string, d: unknown): string {
  F.keepDraft(area, d as never);
  F.goPage(area, page);
  return renderToStaticMarkup(el('views/setup/Flow.tsx', 'SetupFlow', { view: area }));
}
const gymBits: Partial<F.ExDraft> = { gym: true, place: 'gym', equip: 'mix', level: 'some', aim: 'general', lifts: 3 };
const _ready = (p: Partial<F.ExDraft> = {}): F.ExDraft => {
  const d = { ...F.exDraft(), ...gymBits, ...p };
  return { ...d, split: d.split ?? F.suggested(d), gymTime: d.gymTime || '18:00' };
};

describe('7: Cardio, short pages', () => {
  beforeEach(() => fresh({ exercise: true, study: false, diet: false, planner: false }));
  const _cardio = (p: Partial<F.ExDraft> = {}): F.ExDraft => ({ ...F.exDraft(), cardio: 'yes', ...p });
  const _FOOTBALL = { id: 'e1', act: 'other' as const, name: 'Football', type: 'tempo' as const, days: [4] };
  const _WALKS = { id: 'e2', act: 'walk' as const, type: 'easy' as const, days: [0, 1, 2, 3, 4, 5, 6] };
  const _keys = (d: F.ExDraft) => pagesOf('exercise', d).map((p) => p.key);
  it('the session editor in set-up: day letters, how hard, More closed (a tick, kept the same); the plan’s own is as it was', () => {
    const h = renderToStaticMarkup(
      el('components/sheets/cardio.tsx', 'SessionEditor', {
        light: true,
        taken: new Set(),
        extras: true,
        pick: { current: () => ({ ok: false, problem: '' }) },
      }),
    );
    expect([...h.matchAll(/role="radio"[^>]*>([^<]+)</g)].map((m) => m[1]).slice(0, 6)).toEqual([
      'Run',
      'Cycle',
      'Swim',
      'Row',
      'A class',
      'Something else',
    ]);
    expect(h).not.toContain('Any day');
    expect(h).not.toContain('How it’s measured');
    expect(h).toContain('aria-expanded="false">More');
    // Batch D (Tom's review item 11): no Walk, and the "Left closed" line is gone; nothing picked, so no headings.
    expect(h).not.toMatch(/>Walk<|Left closed|rghead/);
    // The cardio picked on the Cardio page comes first, then the rest, each run under its heading (one radio group).
    const mine = renderToStaticMarkup(
      el('components/sheets/cardio.tsx', 'SessionEditor', {
        light: true,
        taken: new Set(),
        extras: true,
        mine: ['cycle', 'class'],
        pick: { current: () => ({ ok: false, problem: '' }) },
      }),
    );
    expect([...mine.matchAll(/role="radio"[^>]*>([^<]+)</g)].map((m) => m[1]).slice(0, 6)).toEqual([
      'Cycle',
      'A class',
      'Run',
      'Swim',
      'Row',
      'Something else',
    ]);
    expect([...mine.matchAll(/class="rghead"[^>]*>([^<]+)</g)].map((m) => m[1])).toEqual(['Your cardio', 'Others']);
    expect(mine.match(/role="radiogroup" aria-label="Activity"/g)).toHaveLength(1);
    expect(mine).not.toMatch(/role="radio"[^>]*aria-checked="true"/);
    // A run kept the same with no amount: More stays closed, and saves a tick, kept the same.
    const pick = { current: (() => ({ ok: false, problem: '' })) as () => unknown };
    renderToStaticMarkup(
      el('components/sheets/cardio.tsx', 'SessionEditor', {
        light: true,
        taken: new Set(),
        pick,
        run: { ans: '30', onLadder: false },
        start: { id: 'c1', day: 6, act: 'run', type: 'easy', keep: true },
      }),
    );
    expect(pick.current()).toEqual({ ok: true, s: { id: 'c1', day: 6, act: 'run', type: 'easy', keep: true } });
    const full = renderToStaticMarkup(
      el('components/sheets/cardio.tsx', 'SessionEditor', {
        taken: new Set(),
        extras: true,
        pick: { current: () => ({ ok: false, problem: '' }) },
      }),
    );
    expect(full).toContain('Any day');
    expect(full).toContain('How it’s measured');
    expect(full).toContain('Running');
  });
});

describe('8: Nutrition, and the calculator as pages', () => {
  beforeEach(() => fresh({ exercise: false, study: false, diet: true, planner: false }));
  const main: Partial<F.DietDraft> = { diet: 'any', allergens: [], food: 'day' };
  const calc = (p: Partial<F.DietDraft> = {}): F.DietDraft => ({
    ...F.dietDraft(),
    ...main,
    targets: 'calc',
    height: 170,
    weight: 70,
    day: 'feet',
    sessions: 0,
    aim: 'keep',
    ...p,
  });
  const keys = (d: F.DietDraft) => pagesOf('diet', d).map((p) => p.key);
  it('the main page, then the calculator in three pages ending on your targets', () => {
    expect(keys(F.dietDraft())).toEqual(['diet-main']);
    expect(keys({ ...F.dietDraft(), ...main, targets: 'own' })).toEqual(['diet-main']);
    expect(keys(calc())).toEqual(['diet-main', 'calc-body', 'calc-day', 'calc-aim', 'calc-result']);
    expect(pagesOf('diet', calc()).find((p) => p.key === 'calc-aim')?.next).toBe('See my targets');
  });
  it('weigh-ins only with the calculator; keeping height and weight asked, nothing set', () => {
    const tick = { ...F.dietDraft(), diet: 'any' as const, allergens: [], food: 'meals' as const };
    expect(F.problemOf('diet', tick)).toBeNull();
    expect(F.problemOf('diet', { ...tick, food: 'day', targets: 'none' })).toBeNull();
    expect(F.dietDraft().keep).toBeUndefined();
    expect(areaGaps('diet', calc()).map((g) => g.problem)).toEqual([
      'Choose whether to keep your height and weight',
      'Choose how often you weigh in',
    ]);
    expect(F.problemOf('diet', calc({ keep: false, weigh: 'never' }))).toBeNull();
  });
  it('saved: weigh-ins not asked leave them as they are; height and weight kept only on Yes', () => {
    const tick = {
      ...F.dietDraft(),
      diet: 'any' as const,
      allergens: [],
      food: 'meals' as const,
      weigh: 'daily' as const,
    };
    const was = cfg().settings.track.weight;
    expect(F.saveArea('diet', tick)).toBeNull();
    expect(cfg().settings.weighDays).toEqual([]);
    expect(cfg().settings.track.weight).toBe(was);
    F._resetFlowForTest();
    expect(F.saveArea('diet', calc({ keep: false, weigh: 'never' }))).toBeNull();
    expect(cfg().settings.calc).toBeFalsy();
    expect(F.saveArea('diet', calc({ keep: true, weigh: 'weekly', weighDays: [6] }))).toBeNull();
    expect(cfg().settings.calc).toBeTruthy();
    expect(cfg().settings.weighDays).toEqual([6]);
  });
  it('the main page: chips, None beside Choose for allergies, no weigh-ins', () => {
    F.flowView();
    const h = at('diet', 'diet-main', { ...F.dietDraft(), diet: 'any' });
    expect(h).toContain('data-page="diet-main"');
    expect(h).toMatch(
      /role="group" aria-labelledby="[^"]+"><button type="button" class="chip" aria-pressed="false">None</,
    );
    expect(h).toMatch(/aria-haspopup="dialog">Choose/);
    expect(h).not.toContain('class="seg');
    expect(h).not.toContain('weigh in');
  });
  // The nutrition aim as "Your weight" (owner, 25 Dec): Lose, Keep steady, Gain; never the gym's "Build muscle".
  it('the words about this question say "your weight aim": the welcome, About you, the protein help and privacy', () => {
    expect(src('app/views/onboarding/welcome.tsx')).toContain("s: 'Calories and protein from your weight aim',");
    expect(src('app/views/onboarding/about.tsx')).toContain(
      "'Calories and protein from your weight aim, with recipes'",
    );
    expect(src('app/views/onboarding/fields.tsx')).toContain('Protein is set by your weight aim and whether you lift');
    // Its text wraps where the formatter puts it, so line breaks read as spaces.
    expect(src('app/views/settings/privacy.tsx').replace(/\s+/g, ' ')).toContain('and your weight aim and pace');
  });
  it('the older calculator: Your weight is a group of its own, apart from the Weight (kg) box', () => {
    F.flowView();
    const h = renderToStaticMarkup(el('views/onboarding/fields.tsx', 'Suggest', { onUse: () => undefined }));
    const aim = h.match(/<div class="calcaim"[\s\S]*?<\/div><\/div>/)?.[0] ?? '';
    expect(aim).toContain('Your weight');
    expect(aim).not.toContain('Weight (kg)');
    expect(h).toContain('Weight (kg)');
  });
  it('the calculator’s weight page: Your weight, with Lose, Keep steady and Gain, never Build muscle', () => {
    F.flowView();
    const h = at('diet', 'calc-aim', calc({ aim: null }));
    expect(h).toMatch(/<h2 id="fl-q"[^>]*>Your weight<\/h2>/);
    for (const l of ['Lose', 'Keep steady', 'Gain']) expect(h).toMatch(new RegExp(`role="radio"[^>]*>${l}<`));
    for (const old of ['Build muscle', 'Lose fat', 'Hold steady', 'Your aim']) expect(h).not.toContain(old);
  });
  it('the calculator’s pages: your height and weight, your targets with Yes or No and the weigh-ins', () => {
    F.flowView();
    const body = at('diet', 'calc-body', calc({ height: null, weight: null }));
    expect(body).toContain('Your height and weight');
    expect(body).toContain('Used only to work out your targets.');
    const aim = at('diet', 'calc-aim', calc({ aim: null }));
    expect(aim).toMatch(/>See my targets<\/button>/);
    const res = at('diet', 'calc-result', calc());
    expect(res).toContain('Your targets');
    expect(res).toContain('Keep your height and weight so Slancio can update your targets as your weight changes?');
    expect(res).toMatch(/aria-checked="false"[^>]*>Yes</);
    expect(res).toContain('How often do you want to weigh in?');
    expect(res).toContain('Weigh-ins');
  });
});
