// Final review S8 (29 Dec): Blood results, the plan's own check-in cards and its custom copy (rules, guide, food tips,
// the calorie and class notes) could only be filled by a hand-made data file, so they are gone, with every reader.
// Beta rule: no compatibility code, so the cleaners drop them. Made-up data only.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { cleanBody, cleanCfg } from '../../src/shared/model/validate.ts';

const SRC = new URL('../../src/', import.meta.url).pathname;
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) ? [p] : [];
  });
}

describe('the first owner’s fields are gone', () => {
  it('a new plan has no flags, copy or cards', () => {
    const c = defaultCfg() as unknown as Record<string, unknown>;
    for (const k of ['flags', 'copy', 'cards']) expect(c, k).not.toHaveProperty(k);
  });
  it('the cleaners drop them from a plan and a body log', () => {
    const c = cleanCfg({
      ...defaultCfg(),
      flags: { bloods: true },
      copy: { rules: [{ t: 'A', b: 'B' }], guide: [{ t: 'A', b: 'B' }], foodTips: ['Tip'], kcalNote: 'Note' },
      cards: [{ k: 'c1', from: 1, to: 4, title: 'Card', text: '', list: [], go: '' }],
    }) as unknown as Record<string, unknown>;
    for (const k of ['flags', 'copy', 'cards']) expect(c, k).not.toHaveProperty(k);
    expect(
      cleanBody({
        meas: [],
        bloods: [{ d: '2026-11-16', f: 50, h: null, b: null, v: null, n: '' }],
        checks: { c1: '2026-11-16' },
      }),
    ).toEqual({ meas: [] });
  });
  it('nothing in the app reads them, and the privacy page says nothing of blood results', () => {
    for (const f of files(SRC)) {
      const t = readFileSync(f, 'utf8');
      expect(t, f).not.toMatch(
        /\.flags\.bloods|\.copy\.(rules|guide|foodTips|tipsTitle|kcalNote|classNote)|cfg\(\)\.cards/,
      );
      expect(t, f).not.toMatch(/addBlood|deleteBlood|BloodRows|hasBloods|tipOfDay|dismissCard\(k/);
      expect(t, f).not.toMatch(/[Bb]lood results/);
    }
  });
});
