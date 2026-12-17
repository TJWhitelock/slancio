// The shopping list (combined review, 14 Dec): amounts rounded up to what is sold, and the things most kitchens have
// listed apart, so the list is what to buy. Made-up data only.
import { describe, expect, it } from 'vitest';
import { buyText, isStaple } from '../../src/app/lib/shopping.ts';

describe('buyable amounts', () => {
  it('rounds grams and millilitres up to an amount that is sold', () => {
    expect(buyText({ amount: 335, unit: 'g' })).toBe('400 g');
    expect(buyText({ amount: 40, unit: 'g' })).toBe('50 g');
    expect(buyText({ amount: 980, unit: 'g' })).toBe('1 kg');
    expect(buyText({ amount: 1200, unit: 'g' })).toBe('1.5 kg');
    expect(buyText({ amount: 180, unit: 'ml' })).toBe('250 ml');
    expect(buyText({ amount: 600, unit: 'ml' })).toBe('750 ml');
  });
  it('rounds counts up to whole ones you can buy, at least one (review r1 #11)', () => {
    expect(buyText({ amount: 3, unit: '' })).toBe('3');
    expect(buyText({ amount: 1.5, unit: '' })).toBe('2');
    expect(buyText({ amount: 1.2, unit: '' })).toBe('2');
    expect(buyText({ amount: 0.2, unit: '' })).toBe('1');
  });
});

describe('what most kitchens have', () => {
  it('oil, salt, spices and stock are staples; fresh food is not', () => {
    for (const x of [
      'Olive oil',
      'Salt',
      'Ground cumin',
      'Vegetable stock cube',
      'Soy sauce',
      'Mixed herbs',
      'Black pepper',
    ])
      expect(isStaple(x), x).toBe(true);
    for (const x of [
      'Chickpeas',
      'Spinach',
      'Greek yoghurt',
      'Tofu',
      'Peppers',
      'Red pepper',
      'Dried apricots',
      'Sugar snap peas',
      'Flour tortillas',
    ])
      expect(isStaple(x), x).toBe(false);
  });
});

describe('the list as text (review r1 #11)', () => {
  it('has what to buy by aisle, then the staples in one line; an aisle of only staples has no heading', async () => {
    const { listText } = await import('../../src/app/lib/shopping.ts');
    const l = {
      from: '2026-12-14',
      to: '2026-12-20',
      meals: 3,
      own: [],
      aisles: [
        { aisle: 'veg', items: [{ name: 'Onion', amount: 1.2, unit: '' }] },
        { aisle: 'cupboard', items: [{ name: 'Olive oil', amount: 30, unit: 'ml' }] },
      ],
    } as unknown as Parameters<typeof listText>[0];
    const t = listText(l, (a) => (a === 'veg' ? 'Fruit and veg' : 'Cupboard'));
    expect(t).toContain('Fruit and veg\n- Onion: 2');
    expect(t).not.toContain('Cupboard');
    expect(t).toContain('You probably have: Olive oil');
  });
});
