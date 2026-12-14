// Merging with another device (shared/model/merge.ts), and calendar text escaping.
import { describe, it, expect } from 'vitest';
import { icsText } from '../../src/app/lib/ics.ts';

describe('merging with another device', () => {
  it('keeps days changed on this phone and takes every other day from the other device', async () => {
    const { mergeDoc } = await import('../../src/shared/model/merge.ts');
    const mine = { '2026-11-20': { brisk: 10 }, '2026-11-21': { brisk: 99 } };
    const theirs = { '2026-11-20': { brisk: 30 }, '2026-11-21': { brisk: 1 }, '2026-11-22': { w: 60 } };
    expect(mergeDoc('m-2026-11', mine, theirs, ['2026-11-21']).data).toEqual({
      '2026-11-20': { brisk: 30 },
      '2026-11-21': { brisk: 99 },
      '2026-11-22': { w: 60 },
    });
  });
  it("keeps this phone's whole copy for settings, or when the change has no day detail", async () => {
    const { mergeDoc } = await import('../../src/shared/model/merge.ts');
    expect(mergeDoc('cfg', { a: 1 }, { a: 2 }, undefined)).toEqual({ data: { a: 1 }, how: 'mine' });
    expect(mergeDoc('m-2026-11', { x: 1 }, { y: 2 }, ['*']).how).toBe('mine');
  });
  it('escapes a lone carriage return in calendar text', () => {
    expect(icsText('a\rb')).toBe('a\\nb');
  });
});
