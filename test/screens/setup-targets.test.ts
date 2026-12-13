// Suggested starting food targets (lib/setup.ts).
import { describe, it, expect } from 'vitest';
import { suggestTargets } from '../../src/app/lib/setup.ts';

describe('suggested food targets', () => {
  it('matches the Mifflin-St Jeor formula', () => {
    // 10*60 + 6.25*165 - 5*28 - 161 = 1330.25
    const r = suggestTargets({ sex: 'female', age: 28, height: 165, weight: 60, activity: 'light', aim: 'keep' });
    expect(r?.bmr).toBe(1330);
    expect(r?.tdee).toBe(Math.round(1330.25 * 1.375));
    expect(r?.kcal).toBe(1850);
    expect(r?.protein).toBe(95);
    expect(r?.fibre).toBe(30);
  });
  it('never suggests fewer calories than the resting estimate', () => {
    const r = suggestTargets({ sex: 'female', age: 60, height: 150, weight: 45, activity: 'low', aim: 'lose' });
    expect(r && r.kcal >= r.bmr).toBe(true);
  });
  it('refuses numbers that make no sense, and adults only', () => {
    expect(suggestTargets({ sex: 'male', age: 15, height: 170, weight: 60, activity: 'low', aim: 'keep' })).toBeNull();
    expect(suggestTargets({ sex: 'male', age: 30, height: 0, weight: 60, activity: 'low', aim: 'keep' })).toBeNull();
  });
});
