// Exercise set-up rework (19 Dec, the owner approved the plan; Fable's review D2 and the strength-for-runners research,
// S3 3.5.2). C3: a bent-knee calf raise, at the gym (a seated calf raise machine) and at home (a seated dumbbell calf
// raise), as an accessory leg lift with its own demo. Made-up data only.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { demoFor } from '../../src/shared/content/demos.ts';
import { blendPose, joints } from '../../src/shared/content/figure.ts';
import { meta } from '../../src/shared/model/defaults.ts';
import { LEG_PATTERNS } from '../../src/shared/model/goalplan.ts';
import { EXERCISES, GYM_ONLY, PATTERNS } from '../../src/shared/model/library.ts';
import { worksOf } from '../../src/shared/model/splits.ts';
import { alternatives } from '../../src/shared/model/trainer.ts';

const src = (p: string): string => readFileSync(fileURLToPath(new URL(`../../src/${p}`, import.meta.url)), 'utf8');

describe('C3: the bent-knee calf raise', () => {
  it('a machine one at the gym, with a dumbbell one for home, in a pattern of their own', () => {
    expect(PATTERNS).toContain('calfbent');
    expect(EXERCISES.seatedcalf).toMatchObject({
      n: 'Seated calf raise',
      kit: 'machine',
      home: 'bentcalf',
      pattern: 'calfbent',
    });
    expect(EXERCISES.bentcalf).toMatchObject({ n: 'Seated dumbbell calf raise', kit: 'free', pattern: 'calfbent' });
    expect(EXERCISES.bentcalf?.home).toBeUndefined();
    expect(GYM_ONLY).toContain('seatedcalf');
    expect(GYM_ONLY).not.toContain('bentcalf');
  });
  it('works the calves, swaps only for each other, and is an accessory leg lift', () => {
    for (const id of ['seatedcalf', 'bentcalf'])
      expect(worksOf(id), id).toEqual({ primary: ['calves'], secondary: [] });
    expect(alternatives('seatedcalf').map((x) => x.id)).toEqual(['bentcalf']);
    expect(alternatives('bentcalf').map((x) => x.id)).toEqual(['seatedcalf']);
    expect(alternatives('bentcalf', 'home')).toEqual([]);
    expect(alternatives('seatedcalf', 'home').map((x) => x.id)).toEqual(['bentcalf']);
    // Never a stand-in for the straight-knee raise, or the other way round: they train the calf differently.
    expect(alternatives('calf').map((x) => x.id)).not.toContain('seatedcalf');
    expect(LEG_PATTERNS.has('calfbent')).toBe(true);
    expect(src('shared/model/coach.ts')).toMatch(/const ACCESSORY[^;]*'calfbent'/);
  });
  it('has its rest and a cue', () => {
    for (const id of ['seatedcalf', 'bentcalf']) {
      const m = meta({ id, n: '', sets: 3, lo: 12, hi: 15, w: null, step: 2 });
      expect(m.rest, id).toBe('60 to 90 sec');
      expect(m.cue.length, id).toBeGreaterThan(20);
    }
    expect(meta({ id: 'bentcalf', n: '', sets: 3, lo: 12, hi: 15, w: null, step: 2 }).cue).toMatch(/knees/);
  });
  it('has a demo: seated, the toes stay put while the heels rise, the hips stay on the seat', () => {
    for (const id of ['seatedcalf', 'bentcalf']) {
      const d = demoFor(id);
      if (!d) throw new Error(`no demo for ${id}`);
      expect(d.view).toBe('side');
      expect(d.a.hip).toEqual(d.b.hip);
      const a = joints(d.a, d.view),
        b = joints(d.b, d.view);
      expect(a.heel[1] - b.heel[1], id).toBeGreaterThan(3);
      expect(Math.abs(b.toe[0] - a.toe[0]), id).toBeLessThan(1);
      // Sitting: the thigh is about level and the knee well bent at the start.
      expect(Math.abs(a.knee[1] - a.hip[1]), id).toBeLessThan(3);
      let heel = Number.POSITIVE_INFINITY;
      for (let i = 0; i <= 20; i++) {
        const j = joints(blendPose(d.a, d.b, i / 20), d.view);
        expect(j.toe[1], `${id} toe at ${i / 20}`).toBeCloseTo(90, 6);
        expect(j.heel[1], `${id} heel at ${i / 20}`).toBeLessThanOrEqual(heel + 1e-9);
        heel = j.heel[1];
      }
      expect(d.props.some((p) => p.k === 'box')).toBe(true);
    }
    expect(demoFor('bentcalf')?.props.some((p) => p.k === 'weight')).toBe(true);
    expect(demoFor('bentcalf')?.points.join(' ')).toMatch(/knees/);
  });
});
