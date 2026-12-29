// Phase L6 (logic): diet types, exclusion tags, the meal suggestions switch, protein guidance and the nutrients worth
// watching. Made-up plans and days only.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cfg, readDay } from '../../src/app/lib/docs.ts';
import { commit } from '../../src/app/lib/changes/dated.ts';
import { dayCounts, weekStats } from '../../src/app/lib/plan.ts';
import { proteinWeek } from '../../src/app/lib/eat.ts';
import { foodTotals } from '../../src/app/lib/plan.ts';
import { dietNow, setDiet, setSuggestions, suggestionsOn } from '../../src/app/lib/diet.ts';
import { logAte } from '../../src/app/lib/logfood.ts';
import { applyPatch } from '../../src/app/lib/planchange.ts';
import { buildPlan, defaultAnswers } from '../../src/app/lib/setup.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { cleanDiet, type Diet, DIETS } from '../../src/shared/model/diet.ts';
import { cleanHistory, versionOn } from '../../src/shared/model/history.ts';
import { NUTRIENTS } from '../../src/shared/model/nutrition.ts';
import type { Day } from '../../src/shared/model/types.ts';
import { cleanCfg, cleanDay } from '../../src/shared/model/validate.ts';
import { MON, useDocs } from '../fixtures.ts';

const TODAY = addD(MON, 16); // Wednesday of the plan's third week
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(`${TODAY}T10:00:00`));
});
afterEach(() => vi.useRealTimers());

describe('diet types and their exclusion tags (research §4.1)', () => {
  it('leave out what the brief says, gelatine counting as meat', () => {
    expect(DIETS).toEqual(['vegetarian', 'vegan', 'pescatarian', 'any']);
    expect(cleanDiet('carnivore')).toBeNull();
  });
});

describe('the diet type is stored, checked and moved over (validate.ts)', () => {
  it('the diet type is kept as chosen, Vegetarian when it can’t be read; the answers follow it', () => {
    const chosen = cleanCfg({ ...defaultCfg(), settings: { ...defaultCfg().settings, diet: 'pescatarian' } });
    expect([chosen.settings.diet, chosen.settings.mealPrefs.diet]).toEqual(['pescatarian', 'pescatarian']);
    expect(dietNow(chosen)).toBe('pescatarian');
    expect(cleanCfg(JSON.parse(JSON.stringify(chosen)))).toEqual(chosen);
    expect(cleanCfg({ ...defaultCfg(), settings: { ...defaultCfg().settings, diet: 'keto' } }).settings.diet).toBe(
      'vegetarian',
    );
  });
  // Batch J (Tom, 28 Dec): the plan's own meal reminder store went (reminders live in Notification settings, per phone).
  it('keeps a meal’s tick time, dropping junk; the plan holds no meal reminder times', () => {
    const c = cleanCfg({
      ...defaultCfg(),
      settings: { ...defaultCfg().settings, mealTimes: { v: 1, remind: { lunch: '12:30' } } },
    });
    expect(c.settings).not.toHaveProperty('mealTimes');
    expect(cleanCfg(defaultCfg()).settings).not.toHaveProperty('mealTimes');
    const d = cleanDay({
      meals: {
        lunch: { id: 'own', n: 'Soup', kcal: 300, p: 12, done: true, at: '13:05' },
        dinner: { id: 'own', n: 'Curry', kcal: 600, p: 30, done: true, at: '7pm' },
      },
    });
    expect(d.meals?.lunch?.at).toBe('13:05');
    expect(d.meals?.dinner && 'at' in d.meals.dinner).toBe(false);
  });
  it('the dated history keeps a diet change and cleans a strange one', () => {
    expect(cleanHistory({ v: 1, changes: [{ on: MON, before: { settings: { diet: 'vegan' } } }] })).toEqual({
      v: 1,
      changes: [{ on: MON, before: { settings: { diet: 'vegan' } } }],
    });
    expect(cleanHistory({ v: 1, changes: [{ on: MON, before: { settings: { diet: 'keto' } } }] })).toEqual({
      v: 1,
      changes: [{ on: MON, before: { settings: { diet: 'vegetarian' } } }],
    });
  });
});

describe('the diet type is dated: a change applies from today, past days keep theirs', () => {
  const past: Record<string, Day> = {
    [addD(TODAY, -2)]: {
      meals: { lunch: { id: 'own', n: 'Bean soup', kcal: 300, p: 15, done: true } },
      food: [{ n: 'Yoghurt', kcal: 120, p: 10 }],
      t: { a: { m: 0, k: 'routine', l: 'Wake up' } },
    },
    [addD(TODAY, -9)]: { meals: { dinner: { id: 'own', n: 'Curry', kcal: 600, p: 25, done: true } } },
  };
  const figures = () =>
    Array.from({ length: 20 }, (_, i) => addD(MON, i))
      .filter((d) => d < TODAY)
      .map((d) => JSON.stringify([d, dayCounts(d), foodTotals(d), proteinWeek(d), weekStats(d)]));
  it('setDiet: from today; yesterday keeps Vegetarian; Undo puts it back; past figures never move', () => {
    useDocs(past);
    const before = figures();
    const r = setDiet(cfg(), 'pescatarian', TODAY);
    if (!r.ok) throw new Error(r.problem);
    expect(r.cfg.settings.mealPrefs.diet).toBe('pescatarian');
    const undo = commit(r);
    expect(versionOn(cfg(), MON).settings.diet).toBe('vegetarian');
    expect(figures()).toEqual(before);
    // A second change the same day merges; then Undo puts back both.
    commit(setDiet(cfg(), 'any', TODAY) as never);
    expect(undo()).toBe("It has changed since, so it wasn't put back");
    const back = setDiet(cfg(), 'vegetarian', TODAY);
    commit(back as never);
    expect(dietNow(cfg())).toBe('vegetarian');
    expect(figures()).toEqual(before);
    expect(setDiet(cfg(), 'keto' as Diet, TODAY)).toMatchObject({ ok: false, reason: 'bad-diet' });
  });
  it('Undo of a diet change restores the diet and the answers', () => {
    useDocs(past);
    const c0 = structuredClone(cfg()),
      r = setDiet(cfg(), 'vegan', TODAY);
    if (!r.ok) throw new Error(r.problem);
    const back = applyPatch(r.cfg, r.undo);
    expect(back.settings.diet).toBe(c0.settings.diet);
    expect(back.settings.mealPrefs).toEqual(c0.settings.mealPrefs);
    expect('history' in back).toBe(false);
  });
  it('set-up asks the diet and whether to show meal suggestions', () => {
    const a = buildPlan({ ...defaultAnswers(), diet: 'vegan', mealIdeas: false });
    expect([a.settings.diet, a.settings.mealPrefs.diet, a.settings.show.mealIdeas]).toEqual(['vegan', 'vegan', false]);
    const b = buildPlan(defaultAnswers());
    expect([b.settings.diet, b.settings.show.mealIdeas]).toEqual(['vegetarian', undefined]);
    expect(suggestionsOn(b, TODAY)).toBe(true);
  });
});

describe('the "Meal suggestions" switch', () => {
  it('is on by default; off from today, logging still works; dated', () => {
    useDocs();
    expect(suggestionsOn(cfg(), TODAY)).toBe(true);
    const undo = commit(setSuggestions(cfg(), false, TODAY));
    expect([
      suggestionsOn(cfg(), addD(TODAY, -1)),
      suggestionsOn(cfg(), TODAY),
      suggestionsOn(cfg(), addD(TODAY, 3)),
    ]).toEqual([true, false, false]);
    const r = logAte(cfg(), readDay, TODAY, { n: 'Soup', p: 12, slot: 'lunch' });
    expect(r.ok).toBe(true);
    commit(r as never);
    // Switching it off again is no change; Undo brings suggestions back.
    expect(setSuggestions(cfg(), false, TODAY).touches.cfg).toBe(false);
    expect(undo()).toBeUndefined();
    expect(suggestionsOn(cfg(), TODAY)).toBe(true);
    expect(cfg().settings.show.mealIdeas).toBeUndefined();
  });
});

describe('nutrients worth watching: short lines per diet (research §4.3)', () => {
  it('vegan: the three supplement lines stay (NHS and BDA advice; Tom, 29 Dec), and the comment says so', () => {
    const lines = NUTRIENTS.vegan.map((x) => x.line);
    expect(lines).toContain('Fortified foods; a supplement may be needed.');
    expect(lines).toContain('Linseed, chia, hemp, walnuts, rapeseed oil or an algae supplement.');
    expect(lines).toContain('Fortified plant drinks or a supplement.');
    const src = readFileSync(new URL('../../src/shared/model/nutrition.ts', import.meta.url), 'utf8');
    expect(src).not.toContain('no supplement line');
  });
  it('names what the brief lists for each diet, briefly and without lessons', () => {
    const keys = (d: Diet) => NUTRIENTS[d].map((x) => x.k),
      lines = (d: Diet) => NUTRIENTS[d].map((x) => `${x.name}: ${x.line}`);
    expect(keys('any')).toEqual(['vitd', 'omega3']);
    expect(keys('pescatarian')).toEqual(['vitd', 'omega3']);
    expect(keys('vegetarian')).toEqual(['vitd', 'b12', 'iron', 'omega3', 'zinc']);
    expect(keys('vegan')).toEqual(['vitd', 'b12', 'iron', 'calcium', 'omega3', 'iodine', 'zinc']);
    expect(NUTRIENTS.vegan[0]?.line).toMatch(/non-animal/);
    expect(lines('vegetarian')[1]).toBe('B12: Milk, cheese, eggs and fortified foods.');
    expect(lines('vegetarian')[2]).toBe('Iron: Beans, lentils, tofu, dark leafy greens and fortified cereals.');
    expect(lines('vegetarian')[4]).toBe('Zinc: Beans, lentils, nuts, seeds and wholegrains.');
    for (const d of DIETS)
      for (const l of lines(d)) {
        expect(l.length, l).toBeLessThanOrEqual(100);
        expect(l).not.toMatch(/\b(clean|guilt|cheat|detox|burn|bad food|junk|toxins?|superfood)\b/i);
      }
    for (const d of DIETS) for (const l of lines(d)) expect(l).not.toMatch(/pregnan|breastfe/i);
  });
});
