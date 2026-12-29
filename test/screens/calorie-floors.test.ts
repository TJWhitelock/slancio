// Calorie floors (safety step 1, owner, 17 Dec, recommended for all three): a target typed by hand is refused under
// 1,200 kcal (women) or 1,500 (men, and a plan that doesn't say), asked about up to 1,400 / 1,900, and 0 stays "no
// target". A plan or backup holding one under the floor keeps it, but it isn't in use. Made-up plans only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { setUpDiet, answersNow } from '../../src/app/lib/changes/setup.ts';
import * as plan from '../../src/app/lib/changes/plan.ts';
import { dayTargets } from '../../src/app/lib/dated.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import * as F from '../../src/app/lib/flow.ts';
import { kcalCheck, kcalCheckText, kcalFloor, kcalInUse, kcalStopText } from '../../src/app/lib/kcalfloor.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import { suggestTargets } from '../../src/app/lib/setup.ts';
import { today } from '../../src/shared/model/dates.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { useDocs } from '../fixtures.ts';

const V: Record<string, FunctionComponent<Record<string, unknown>>> = {};
async function load(file: string, name: string): Promise<void> {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
  )) as Record<string, FunctionComponent<Record<string, unknown>>>;
  V[name] = m[name] as FunctionComponent<Record<string, unknown>>;
}
const html = (name: string, p: Record<string, unknown> = {}): string =>
  renderToStaticMarkup(createElement(V[name] as FunctionComponent<Record<string, unknown>>, p));
const text = (h: string): string =>
  h
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, '’')
    .replace(/\s+/g, ' ');
beforeAll(async () => {
  await load('components/sheets/settings.tsx', 'SettingSheet');
  await load('views/settings/targets.tsx', 'NumRow');
  await load('components/KcalAsk.tsx', 'KcalAsk');
});
const as = (sex: Cfg['settings']['sex'], kcal = 2000): void =>
  useDocs({}, (c) => {
    c.settings.sex = sex;
    c.settings.kcal = kcal;
    c.settings.track.kcal = true;
  });
beforeEach(() => {
  as('female');
  setUi({ settings: false, morePage: null, tab: 'today', sheet: null });
});

describe('the floors', () => {
  it('women: refused under 1,200, asked up to 1,400; men and "not said": 1,500 and 1,900; 0 is no target', () => {
    expect(kcalFloor('female')).toEqual({ stop: 1200, check: 1400 });
    expect(kcalFloor('male')).toEqual({ stop: 1500, check: 1900 });
    expect(kcalFloor('unsaid')).toEqual({ stop: 1500, check: 1900 });
    expect(kcalFloor(undefined)).toEqual({ stop: 1500, check: 1900 });
    expect([0, 1, 1199, 1200, 1399, 1400, 3000].map((n) => kcalCheck(n, 'female'))).toEqual([
      'ok',
      'stop',
      'stop',
      'check',
      'check',
      'ok',
      'ok',
    ]);
    expect([0, 1499, 1500, 1899, 1900].map((n) => kcalCheck(n, 'male'))).toEqual([
      'ok',
      'stop',
      'check',
      'check',
      'ok',
    ]);
    // The words: plain, no health reason, no referral.
    expect(kcalStopText('female')).toBe('Slancio won’t set a target under 1,200 kcal a day.');
    expect(kcalStopText('male')).toBe('Slancio won’t set a target under 1,500 kcal a day.');
    expect(kcalCheckText(1300, 'female')).toBe('That’s under 1,400, the lowest Slancio suggests. Use 1,300 anyway?');
    for (const t of [kcalStopText('female'), kcalCheckText(1300, 'female')])
      expect(t).not.toMatch(/GP|doctor|dietitian|help/i);
  });
});

describe('Settings → Calories a day', () => {
  it('saves nothing under the floor; up to the check only when confirmed; 0 and 1,400+ as before', () => {
    plan.setNumSetting('kcal', '1199');
    expect(cfg().settings.kcal).toBe(2000);
    plan.setNumSetting('kcal', '1300');
    expect(cfg().settings.kcal).toBe(2000);
    plan.setNumSetting('kcal', '1300', { lowOk: true });
    expect(cfg().settings.kcal).toBe(1300);
    // Confirming never lets one under the floor through.
    plan.setNumSetting('kcal', '1100', { lowOk: true });
    expect(cfg().settings.kcal).toBe(1300);
    plan.setNumSetting('kcal', '1400');
    expect(cfg().settings.kcal).toBe(1400);
    plan.setNumSetting('kcal', '0');
    expect(cfg().settings.kcal).toBe(0);
    as('male');
    plan.setNumSetting('kcal', '1499', { lowOk: true });
    expect(cfg().settings.kcal).toBe(2000);
    plan.setNumSetting('kcal', '1800');
    expect(cfg().settings.kcal).toBe(2000);
    A.setNumSetting('kcal', '1800', { lowOk: true });
    expect(cfg().settings.kcal).toBe(1800);
    // Other numbers are untouched by the floor.
    plan.setNumSetting('protein', '20');
    expect(cfg().settings.protein).toBe(20);
  });
  it.each([1000, 1300, 1800])(
    'the sheet opened on the %i kcal the plan already has: not asked about or refused again (typing: e2e)',
    (kcal) => {
      as('female', kcal);
      const h = html('SettingSheet', { k: 'kcal' });
      expect(text(h)).not.toMatch(/won’t set|lowest Slancio suggests/);
      expect(h).not.toMatch(/aria-invalid="true"/);
      // The live region is there, empty, ready for what is typed.
      expect(h).toMatch(/<p id="set-kcal-floor" role="status" class="sr"><\/p>/);
    },
  );
});

describe('a target under the floor already in the plan (an older app, a file, a backup)', () => {
  it('is kept as it is, not in use: no calorie target for the day, and the row says to change it', () => {
    as('female', 900);
    expect(cfg().settings.kcal).toBe(900);
    expect(dayTargets(today()).kcal).toBe(0);
    expect(kcalInUse(900, 'female')).toBe(0);
    expect(text(html('NumRow', { k: 'kcal' }))).toContain('Under 1,200: change it to use it');
    as('female', 1300);
    expect(dayTargets(today()).kcal).toBe(1300);
    expect(text(html('NumRow', { k: 'kcal' }))).toContain('1,300 kcal');
  });
  it('a backup with 900 imports as it is (nothing rewritten)', () => {
    const c = structuredClone(cfg());
    c.settings.kcal = 900;
    expect(cleanCfg(c).settings.kcal).toBe(900);
  });
});

describe('the calculator', () => {
  it('never answers under the floor, whatever the person: a very small 90-year-old woman holding steady gets 1,200', () => {
    const r = suggestTargets({
      sex: 'female',
      age: 90,
      height: 130,
      weight: 35,
      day: 'sit' as const,
      sessions: 0 as const,
      aim: 'keep',
    });
    expect(r?.kcal).toBe(1200);
    const u = suggestTargets({
      sex: 'unsaid',
      age: 70,
      height: 150,
      weight: 45,
      day: 'sit' as const,
      sessions: 0 as const,
      aim: 'lose',
      pace: 'standard',
    });
    expect(u?.kcal).toBeGreaterThanOrEqual(1500);
    // Its answer goes through set-up without "Use anyway?".
    const d = {
      ...F.dietDraft(),
      diet: 'any' as const,
      allergens: [],
      food: 'day' as const,
      targets: 'calc' as const,
      age: 90,
      height: 130,
      weight: 35,
      day: 'sit' as const,
      sessions: 0 as const,
      aim: 'keep' as const,
      weigh: 'never' as const,
      keep: false,
    };
    expect(F.problemOf('diet', d)).toBeNull();
    expect(F.saveArea('diet', d)).toBeNull();
    expect(cfg().settings.kcal).toBe(1200);
  });
});

describe('set-up', () => {
  const own = (kcal: number, kcalOk?: number) => ({
    ...F.dietDraft(),
    diet: 'any' as const,
    allergens: [],
    food: 'day' as const,
    targets: 'own' as const,
    kcal,
    protein: 100,
    weigh: 'never' as const,
    ...(kcalOk === undefined ? {} : { kcalOk }),
  });
  it('first run, "I know my numbers": refused under the floor; asked under the check; the asked number once confirmed', () => {
    expect(F.problemOf('diet', own(1000))).toBe('Slancio won’t set a target under 1,200 kcal a day.');
    expect(F.problemOf('diet', own(1300))).toBe('That’s under 1,400, the lowest Slancio suggests. Use 1,300 anyway?');
    // Confirmed for that number only: another number asks again.
    expect(F.problemOf('diet', own(1300, 1300))).toBeNull();
    expect(F.problemOf('diet', own(1350, 1300))).toMatch(/Use 1,350 anyway\?/);
    expect(F.problemOf('diet', own(1000, 1000))).toMatch(/won’t set a target under 1,200/);
    expect(F.problemOf('diet', own(1800))).toBeNull();
    expect(F.saveArea('diet', own(1300, 1300))).toBeNull();
    expect(cfg().settings.kcal).toBe(1300);
  });
  it('under the calories box: says the floor; asks with "Use 1,300" until that number is confirmed or kept', () => {
    const ask = (p: Record<string, unknown>) => text(html('KcalAsk', { id: 'x', onOk: () => {}, ...p }));
    expect(ask({ kcal: 1000 })).toContain('Slancio won’t set a target under 1,200 kcal a day.');
    expect(ask({ kcal: 1300 })).toContain('Use 1,300 anyway?');
    expect(ask({ kcal: 1300 })).toContain('Use 1,300');
    expect(ask({ kcal: 1300, ok: 1300 }).trim()).toBe('');
    expect(ask({ kcal: 1300, kept: 1300 }).trim()).toBe('');
    expect(ask({ kcal: 900, kept: 900 }).trim()).toBe('');
    expect(ask({ kcal: 1800 }).trim()).toBe('');
    // Nothing said while the first digits are typed.
    expect(ask({ kcal: 2 }).trim()).toBe('');
    expect(ask({ kcal: 20 }).trim()).toBe('');
  });
  it('the area set-up card ("Set my own numbers"): the same', () => {
    const a = answersNow();
    expect(setUpDiet({ ...a, kcal: 1000 })).toMatchObject({ ok: false });
    expect(cfg().settings.kcal).toBe(2000);
    expect(setUpDiet({ ...a, kcal: 1300 })).toMatchObject({ ok: false });
    expect(cfg().settings.kcal).toBe(2000);
    expect(setUpDiet({ ...a, kcal: 1300, kcalOk: 1300 })).toMatchObject({ ok: true });
    expect(cfg().settings.kcal).toBe(1300);
    // A plan already under the floor, left as it is: Done still works (nothing new is set).
    as('female', 900);
    expect(setUpDiet({ ...answersNow() })).toMatchObject({ ok: true });
    expect(cfg().settings.kcal).toBe(900);
  });
});
