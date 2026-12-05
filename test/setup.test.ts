// A new person's plan built from the setup screens.
import { describe, it, expect } from 'vitest';
import { buildPlan, defaultAnswers } from '../src/app/lib/setup.ts';
import { cleanCfg } from '../src/shared/model/validate.ts';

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
