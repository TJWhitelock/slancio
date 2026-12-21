// Workout mode on a home plan from the kit (home-kit plan, 20 Dec, sections 6 and 7; mockups 7, Q11 and "Full body A
// with nothing at home"): "Level 3 of 5" and Change version (the ladder the kit allows, easiest first, the one in use
// marked), reps only on a bodyweight set, and the warm-up as one easy set of the version below. Made-up people only.
import { describe, expect, it } from 'vitest';
import { cfg } from '../../src/app/lib/docs.ts';
import * as ex from '../../src/app/lib/changes/exercise.ts';
import { bwWarm, levelOf, versionsOf } from '../../src/app/lib/train.ts';
import { useDocs } from '../fixtures.ts';
import type { Exercise } from '../../src/shared/model/types.ts';
import { swapChoices } from '../../src/shared/model/swaps.ts';
import { hurtCard } from '../../src/app/lib/coaching.ts';
import { today } from '../../src/shared/model/dates.ts';

const e = (id: string, n: string, lo = 8): Exercise => ({ id, n, sets: 3, lo, hi: 20, w: null, step: 0 });

describe('the level and the versions', () => {
  it('counts only the rungs the kit allows: no chair, the push-up is 3 of 5', () => {
    expect(levelOf('pushup', [])).toEqual({ at: 3, of: 5 });
    expect(levelOf('pushup', ['chair'])).toEqual({ at: 4, of: 7 });
    expect(levelOf('dbbench', ['dumbbells', 'bench'])).toBeNull();
  });
  it('Change version lists them easiest first, with a line where it helps', () => {
    expect(versionsOf('pushup', ['chair']).map((v) => [v.id, v.sub ?? ''])).toEqual([
      ['wallpush', ''],
      ['inclinepush', 'Hands on a chair or step'],
      ['kneepush', ''],
      ['pushup', ''],
      ['slowpush', '3 s down, 1 s pause'],
      ['feetpush', 'Feet on a chair or step'],
      ['archerpush', ''],
    ]);
  });
});

describe('the warm-up', () => {
  it('one easy set of the version below, at the bottom of the range; the first rung, half the reps', () => {
    expect(bwWarm(e('pushup', 'Push-up'), [])).toBe('One easy set of knee push-ups, 8 reps. Not counted.');
    expect(bwWarm(e('wallpush', 'Wall push-up'), [])).toBe('One easy set of wall push-ups, 4 reps. Not counted.');
    expect(bwWarm(e('bwsplit', 'Split squat (per leg)'), [])).toBe(
      'One easy set of split squats, holding a support, 8 reps. Not counted.',
    );
    expect(bwWarm(e('dbbench', 'Dumbbell bench press'), [])).toBeNull();
  });
});

describe('a home plan from the kit', () => {
  it('builds with the kit, so the workout knows it', () => {
    useDocs({});
    expect(ex.chooseSplit({ id: 'fb3', aim: 'general', level: 'some', place: 'home', kit: [] }).ok).toBe(true);
    expect(Object.values(cfg().workouts).flatMap((w) => w.items.map((x) => x.id))).toContain('pushup');
  });
});

describe('what to aim for on a bodyweight version', () => {
  it('reps, never a weight to pick', async () => {
    useDocs({});
    const { target } = await import('../../src/app/lib/plan.ts');
    expect(target(e('pushup', 'Push-up'), '2026-12-21').txt).toBe('Aim for 8 to 20 good reps');
    expect(target(e('dbbench', 'Dumbbell bench press'), '2026-12-21').txt).toBe(
      'Pick a weight you can do for 8 good reps',
    );
  });
});

describe('the Workouts list on a home plan from the kit (mockups Q4 and Q8)', () => {
  it('says the level and, where it helps, what the version uses', async () => {
    const { versionLine } = await import('../../src/app/lib/train.ts');
    expect(versionLine('sitstand', ['chair'])).toBe(
      'Level 1 of 3 · solid chair, no wheels or arms, back against a wall',
    );
    expect(versionLine('pushup', [])).toBe('Level 3 of 5');
    expect(versionLine('dbbench', ['dumbbells', 'bench'])).toBe('');
  });
});

describe('under question 3 or 4 Yes: no timed hold offered', () => {
  it('Change version, the level and the warm-up leave the hang out', () => {
    expect(versionsOf('negpull', ['bar']).map((v) => v.id)).toEqual(['hang', 'negpull', 'chinup', 'pullup']);
    expect(versionsOf('negpull', ['bar'], true).map((v) => v.id)).toEqual(['negpull', 'chinup', 'pullup']);
    expect(levelOf('negpull', ['bar'], true)).toEqual({ at: 1, of: 3 });
    expect(bwWarm(e('negpull', 'Slow-lowering pull-up'), ['bar'])).toMatch(/hangs/);
    expect(bwWarm(e('negpull', 'Slow-lowering pull-up'), ['bar'], true)).toBe(
      'One easy set of slow-lowering pull-ups, 4 reps. Not counted.',
    );
  });
  it('a swap, and "Equipment not free?", are done for reps', () => {
    expect(swapChoices('bandrow', 'home', [], ['bands']).map((x) => x.id)).toContain('towelrow');
    expect(swapChoices('bandrow', 'home', [], ['bands'], true).map((x) => x.id)).not.toContain('towelrow');
  });
  it('the coach is told', () => {
    useDocs({}, (c) => {
      c.settings.health = { v: 1, cond: true };
    });
    expect(ex.chooseSplit({ id: 'fb3', aim: 'general', level: 'some', place: 'home', kit: [] }).ok).toBe(true);
    expect(Object.values(cfg().workouts).flatMap((w) => w.items.map((x) => x.id))).toContain('deadbug');
    expect(hurtCard(today(), 'deadbug')?.body).toMatch(/swap it for Plank/);
    expect(hurtCard(today(), 'deadbug', true)?.body).toBe(
      "Stop Dead bug (per side) for today. There's no ready swap for it in the app, so leave it out from now on.",
    );
  });
});
