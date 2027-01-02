// Walkthrough C15 (1 Jan, after the merge): the swimmer read "Swimming, 3 a week" on the Settings hub, "Swim · 2 a week"
// on Settings › Exercise's Cardio row and "Cardio: 3 sessions a week" on Your first week. One source and one count:
// the swims the plan suggests, plus her own fixed one by name, "Swim · 2 a week, plus Club swim Thu". Made-up plans.

import { describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import * as F from '../../src/app/lib/flow.ts';
import { defaultCardio } from '../../src/shared/model/cardio.ts';
import { useDocs as loadDocs } from '../fixtures.ts';

const MON = '2027-01-11';

function swimmer(name?: string): void {
  vi.setSystemTime(new Date(`${MON}T08:00:00`));
  loadDocs({}, (c) => {
    for (let k = 0; k < 7; k++) c.schedule[k] = [];
    c.settings.start = MON;
    c.settings.track.train = true;
  });
  expect(
    A.saveCardioPlan(
      {
        ...defaultCardio(MON),
        acts: ['swim'],
        perWeek: 3,
        fixed: [{ id: 'c1', day: 4, act: 'swim', type: 'tempo', at: '19:00', ...(name ? { name } : {}) }],
      },
      'Saved',
    ),
  ).toBe(true);
}

describe('C15: one story for the swimmer’s cardio', () => {
  it('the same words on the hub, the Cardio row and Your first week', async () => {
    swimmer('Club swim');
    const words = 'Swim · 2 a week, plus Club swim Thu';
    expect(F.cardioWords()).toBe(words);
    const areas = (await import(
      /* @vite-ignore */ new URL('../../src/app/views/settings/areas.tsx', import.meta.url).pathname
    )) as { exerciseValue: () => string };
    expect(areas.exerciseValue()).toContain(words);
    expect(F.exerciseParts(MON).cardio).toBe(words);
  });
  it('with no name, her swim by its activity, said as hers (W11; review nit: "plus your Swim, Thu")', () => {
    swimmer();
    expect(F.cardioWords()).toBe('Swim · 2 a week, plus your Swim, Thu');
  });
});
