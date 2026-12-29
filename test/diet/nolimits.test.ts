// "No limits" (review #28, 28 Dec): one word for no diet restriction everywhere. Settings said "Anything", set-up said
// "Everything"; both now say "No limits".
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { DIET_NAME, type Diet, DIETS } from '../../src/shared/model/diet.ts';

let parts: { DIET_ORDER: readonly Diet[]; dietLabel: (d: Diet) => string };
beforeAll(async () => {
  parts = (await import(
    /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/setup/parts.tsx', import.meta.url))
  )) as typeof parts;
});

describe('no diet restriction is called No limits', () => {
  it('in Settings and everywhere the diet is named', () => {
    expect(DIET_NAME.any).toBe('No limits');
    expect(DIETS.map((d) => DIET_NAME[d])).toEqual(['Vegetarian', 'Vegan', 'Pescatarian', 'No limits']);
  });
  it('in set-up, with the same word as Settings', () => {
    expect(parts.DIET_ORDER.map(parts.dietLabel)).toEqual(['No limits', 'Pescatarian', 'Vegetarian', 'Vegan']);
    for (const d of parts.DIET_ORDER) expect(parts.dietLabel(d)).toBe(DIET_NAME[d]);
  });
});
