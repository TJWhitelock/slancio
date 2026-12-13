// A new person's plan built from the setup screens.
import { describe, it, expect } from 'vitest';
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
    const txt = JSON.stringify(buildPlan(defaultAnswers()));
    expect(txt).not.toMatch(/alex|sam|@/i);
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
