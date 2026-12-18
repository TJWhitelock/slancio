// Nutrition in the shared order (combined review, 14 Dec): protein with calories, carbs, fat and fibre on one line;
// this week as a dot a day; the meals, each with its protein; quick add; the body; and Diet and meals as the last row.
// Calories by week moved to Trends. Made-up data only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cfg } from '../../src/app/lib/docs.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { useDocs } from '../fixtures.ts';

const V: Record<string, FunctionComponent> = {};
async function load(file: string, name: string): Promise<void> {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
  )) as Record<string, FunctionComponent>;
  V[name] = m[name] as FunctionComponent;
}
const html = (name: string): string => renderToStaticMarkup(createElement(V[name] as FunctionComponent));
const text = (h: string): string =>
  h
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const DAY = '2026-12-14';
beforeAll(async () => {
  await load('views/Food.tsx', 'Food');
  await load('views/Progress.tsx', 'Trends');
  await load('views/settings/mealplan.tsx', 'MealPlan');
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${DAY}T12:00:00`));
  setUi({ date: DAY, settings: false, workout: false, morePage: null, tab: 'food', sheet: null });
});
afterEach(() => vi.useRealTimers());
const settled = (): void =>
  useDocs(
    {
      [addD(DAY, -3)]: { w: 70.4, food: [{ n: 'Lentil soup', kcal: 400, p: 25 }] },
      [addD(DAY, -1)]: { w: 70.1 },
      [DAY]: { food: [{ n: 'Tofu wrap', kcal: 500, p: 30 }] },
    },
    (c) => {
      c.settings.start = addD(DAY, -28);
      c.settings.track = { ...c.settings.track, food: 'meals', weight: true };
    },
  );

describe('Nutrition (14 Dec)', () => {
  it('the hero says protein, and calories with carbs, fat and fibre on one line; no tiles to open', () => {
    useDocs({ [DAY]: { mfp: { kcal: 1500, p: 90, c: 160, f: 50, fi: 25 } } }, (c) => {
      c.settings.start = addD(DAY, -28);
      c.settings.track = { ...c.settings.track, food: 'mfp' };
    });
    const h = html('Food');
    expect(text(h)).toMatch(/Protein today 90 of \d+ g/);
    expect(text(h)).toMatch(/kcal · Carbs 160 g · Fat 50 g · Fibre 25 g/);
    expect(h).not.toContain('Show carbs, fat and fibre');
  });
  it('this week is a dot a day, each said in words', () => {
    settled();
    // Protein by day only with Track macros (18 Dec).
    cfg().settings.track.food = 'mfp';
    const h = html('Food');
    expect(h).toContain('>This week<');
    expect((h.match(/<li class="[^"]*"><span class="dot"/g) ?? []).length).toBe(7);
    expect(h).toContain('Monday, today:');
  });
  it('the body: the weight’s 7-day average and Weigh in; then Diet and meals as the last row', () => {
    settled();
    const h = html('Food');
    expect(text(h)).toMatch(/Body \d+(\.\d)? kg 7-day average/);
    expect(h).toContain('>Weigh in<');
    expect(h.lastIndexOf('Diet and meals')).toBeGreaterThan(h.indexOf('>Weigh in<'));
  });
  it('the body: an old weigh-in says when; the change shows only over three weeks or more (review r1 #6)', () => {
    const at = (days: Record<string, number>) =>
      useDocs(Object.fromEntries(Object.entries(days).map(([d, w]) => [d, { w }])), (c) => {
        c.settings.start = addD(DAY, -60);
        c.settings.track = { ...c.settings.track, food: 'meals', weight: true };
      });
    // Five weeks ago: still shown, with when.
    at({ [addD(DAY, -35)]: 71 });
    expect(text(html('Food'))).toContain('71.0 kg Last weighed');
    // 25 days ago: the value with when, not "7-day average".
    at({ [addD(DAY, -25)]: 71 });
    expect(text(html('Food'))).toMatch(/71.0 kg Last weighed/);
    expect(text(html('Food'))).not.toContain('7-day average');
    // Two days apart: no "in 4 weeks".
    at({ [addD(DAY, -2)]: 71, [DAY]: 70.5 });
    expect(text(html('Food'))).not.toContain('in 4 weeks');
    // Over three weeks: the change.
    at({ [addD(DAY, -24)]: 72, [DAY]: 70.5 });
    expect(text(html('Food'))).toContain('−1.5 kg in 4 weeks');
  });
  it('calories by week is on Trends, not on the tab', () => {
    settled();
    cfg().settings.track.food = 'mfp';
    expect(html('Food')).not.toContain('id="mac-h"');
    setUi({ settings: true, morePage: 'trends' });
    expect(html('Trends')).toContain('id="mac-h"');
  });
  it('a day gone by has no body or settings row (they are about today)', () => {
    settled();
    setUi({ date: addD(DAY, -1) });
    const h = html('Food');
    expect(h).not.toContain('>Weigh in<');
    expect(h).not.toContain('Diet and meals');
  });
});

describe('Meal ideas (14 Dec)', () => {
  it('shows This week or Ready-made weeks, one at a time; the week’s meals have no tick to tick ahead', () => {
    settled();
    setUi({ settings: true, morePage: 'mealplan', ideasView: 'week' });
    const h = html('MealPlan');
    expect(h).toMatch(/role="radiogroup" aria-label="Show"/);
    expect(h).toContain('class="rows group meals compact"');
    const days = h.slice(h.indexOf('ideaday'));
    expect(days).not.toContain('class="tick');
    expect(h).not.toContain('Use this week');
    setUi({ ideasView: 'ready' });
    const r = html('MealPlan');
    expect(r).not.toContain('ideaday');
    expect(r).toContain('Use this week');
    setUi({ ideasView: 'week' });
  });
});
