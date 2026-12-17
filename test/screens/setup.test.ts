// A new person's plan built from the setup screens.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, vi } from 'vitest';
import { buildPlan, defaultAnswers } from '../../src/app/lib/setup.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';

describe('setup for a new person', () => {
  it('builds a valid plan that survives cleaning unchanged', () => {
    const c = buildPlan(defaultAnswers());
    expect(cleanCfg(c)).toEqual(c);
  });
  it('puts gym, work and study on the chosen days', () => {
    const a = {
      ...defaultAnswers(),
      gymDays: [2, 6],
      workDays: [1],
      studyHours: 6,
      studyDays: [1, 3],
      studyTime: '20:00',
    };
    const c = buildPlan(a);
    const kinds = (d: number) => (c.schedule[d] ?? []).map((b) => b.kind);
    expect(kinds(2)).toContain('gym');
    expect(kinds(6)).toContain('gym');
    expect(kinds(1)).not.toContain('gym');
    expect((c.schedule[1] ?? []).find((b) => b.label === 'Work')?.s).toBe('09:00');
    const study = (c.schedule[3] ?? []).find((b) => b.kind === 'study');
    expect(study).toMatchObject({ s: '20:00', e: '23:00' });
    expect(c.settings.studyMin).toBe(6);
  });
  it('hides study and classes when not wanted', () => {
    const c = buildPlan({ ...defaultAnswers(), studyHours: 0, className: '', classes: 2 });
    expect(
      Object.values(c.schedule)
        .flat()
        .some((b) => b.kind === 'study'),
    ).toBe(false);
    expect(c.settings.pilates).toBe(0);
  });
  it('never carries anyone else’s personal details', () => {
    // Block ids are random (x + 7 letters and digits), and one now and then spelt "sam" (main's CI, 17 Dec): left out.
    const txt = JSON.stringify(buildPlan(defaultAnswers())).replace(/"id":"x[a-z0-9]+"/g, '"id":""');
    expect(txt).not.toMatch(/alex|sam|@/i);
  });
  it('a random block id that happens to spell a name doesn’t count as someone’s details', () => {
    // Every id "xsamsams": the check is on what the plan says, not on its ids.
    const r = vi.spyOn(Math, 'random').mockReturnValue(Number.parseInt('samsams', 36) / 36 ** 7);
    try {
      const plan = buildPlan(defaultAnswers());
      expect(JSON.stringify(plan)).toMatch(/xsamsam/);
      const txt = JSON.stringify(plan).replace(/"id":"x[a-z0-9]+"/g, '"id":""');
      expect(txt).not.toMatch(/alex|sam|@/i);
    } finally {
      r.mockRestore();
    }
  });
  it('the food targets card sends no one elsewhere (no GP or dietitian line, owner 17 Dec)', () => {
    const src = readFileSync(
      fileURLToPath(new URL('../../src/app/views/onboarding/steps.tsx', import.meta.url)),
      'utf8',
    );
    // FoodPart only, up to the next function in the file.
    const from = src.indexOf('export function FoodPart'),
      next = src.indexOf('\nexport function', from + 1),
      card = src.slice(from, next === -1 ? undefined : next);
    expect(card).toContain('Starting points you can change any time, not medical advice.');
    expect(card).not.toMatch(/\bGP\b|dietitian/);
  });
});

describe('choosing what to track during set-up', () => {
  const kindsAll = (c: ReturnType<typeof buildPlan>) => Object.values(c.schedule).flatMap((d) => d.map((b) => b.kind));
  it('tracks everything, with food as meals, unless told otherwise', () => {
    expect(defaultAnswers().track).toEqual({
      train: true,
      study: true,
      habits: true,
      food: 'meals',
      weight: true,
      body: false,
      kcal: true,
    });
    expect(buildPlan(defaultAnswers()).settings.track).toEqual(defaultAnswers().track);
  });
  it('adds no workouts when training is off, and no study when study is off', () => {
    const a = {
      ...defaultAnswers(),
      studyHours: 6,
      track: { ...defaultAnswers().track, train: false, study: false, habits: true, food: 'meals' as const },
    };
    const c = buildPlan(a);
    expect(kindsAll(c)).not.toContain('gym');
    expect(kindsAll(c)).not.toContain('study');
    expect(c.settings.studyMin).toBe(0);
    expect(c.settings.track).toEqual(a.track);
  });
  it('keeps the choice of MyFitnessPal for food, and a study-only plan is still valid', () => {
    const a = {
      ...defaultAnswers(),
      studyHours: 10,
      track: {
        ...defaultAnswers().track,
        train: false,
        study: true,
        habits: false,
        food: 'off' as const,
        weight: false,
      },
    };
    const c = buildPlan(a);
    expect(kindsAll(c)).toContain('study');
    expect(cleanCfg(c)).toEqual(c);
    expect(buildPlan({ ...defaultAnswers(), track: { ...a.track, food: 'mfp' } }).settings.track.food).toBe('mfp');
  });
});
