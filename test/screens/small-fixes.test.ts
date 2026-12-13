// Small fixes (11 Dec): the privacy page says how long Cloudflare's database recovery can still hold erased data, and
// the protein snacks in the meal idea library have real calories that agree with their protein, carbs, fat and fibre.
// Made-up data only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import { ideaMacros } from '../../src/app/lib/eat.ts';
import { libMeal } from '../../src/shared/model/meals.ts';
import { PROTEIN_SNACKS } from '../../src/shared/model/nutrition.ts';
import { useDocs } from '../fixtures.ts';

let Privacy: FunctionComponent;
beforeAll(async () => {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/settings/privacy.tsx', import.meta.url))
  )) as Record<string, FunctionComponent>;
  Privacy = m.Privacy as FunctionComponent;
});

/** The page's words, without the markup. */
const words = (html: string): string =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/\s+/g, ' ');

describe('privacy page: erased data and the database’s own recovery', () => {
  it('says erased data can stay in Cloudflare’s database recovery for up to about 30 days, in How long', () => {
    useDocs({});
    const page = words(renderToStaticMarkup(createElement(Privacy)));
    const howLong = page.slice(page.indexOf('How long'), page.indexOf('Your choices'));
    expect(howLong).toMatch(
      /Once your data is erased, Cloudflare's database recovery \(D1 Time Travel\) can keep it for up to about 30 days before it is gone everywhere\./,
    );
  });
});

/**
 * What is in each protein snack's portion besides its protein (grams): carbs (not counting fibre), fat and fibre, from
 * UK CoFID where it has the food (cottage cheese, semi-skimmed milk, almonds) and otherwise the same USDA FoodData
 * Central entry the snack's protein comes from (nutrition.ts), which agrees with typical UK labels for that portion.
 */
const REST: Record<string, { c: number; f: number; fib: number }> = {
  'lib-pf-cottage': { c: 3.1, f: 4.3, fib: 0 }, // 100 g cottage cheese, plain (CoFID: 101 kcal)
  'lib-pf-greek': { c: 5.9, f: 2.9, fib: 0 }, // 150 g low-fat Greek yoghurt (FDC 170903: 73 kcal per 100 g)
  'lib-pf-milk': { c: 11.8, f: 4.3, fib: 0 }, // 250 ml semi-skimmed milk (CoFID: 46 kcal per 100 ml; labels 50)
  'lib-pf-soya': { c: 2.9, f: 4.0, fib: 1.5 }, // 250 ml unsweetened fortified soya drink (FDC 175215; labels 83 kcal)
  'lib-pf-almonds': { c: 2.1, f: 16.7, fib: 2.2 }, // 30 g almonds (CoFID: 612 kcal per 100 g)
  // 120 g roast chicken breast, no skin: protein and fat from FDC 171477 (31.0 g and 3.6 g per 100 g); 185 kcal is about
  // 154 kcal per 100 g, as typical UK labels and CoFID give it (about 148–155), not FDC's 165 (which would be 198 kcal)
  'lib-pf-chicken': { c: 0, f: 4.3, fib: 0 },
};

describe('protein snacks: real calories', () => {
  it.each(Object.keys(REST))('%s has calories that agree with its protein, carbs, fat and fibre', (id) => {
    const m = libMeal(id),
      r = REST[id];
    if (!m || !r) throw new Error(`no ${id}`);
    expect(m.noKcal).toBeUndefined();
    const sum = 4 * m.p + 4 * r.c + 9 * r.f + 2 * r.fib;
    expect(Math.abs(m.kcal - sum) / m.kcal, `${id}: ${m.kcal} kcal vs ${sum.toFixed(0)}`).toBeLessThanOrEqual(0.1);
  });
  it('shows them like any other idea, and leaves "kcal not known" to the ones still without a figure', () => {
    const chicken = libMeal('lib-pf-chicken');
    if (!chicken) throw new Error('no chicken');
    expect(ideaMacros(chicken, true)).toBe('About 185 kcal · 37 g protein');
    // Tuna's protein is below UK labels, so its calories wait for a checked figure; skyr says to read the pack.
    expect(PROTEIN_SNACKS.filter((s) => s.noKcal).map((s) => s.id)).toEqual(['lib-pf-tuna', 'lib-pf-skyr']);
  });
});
