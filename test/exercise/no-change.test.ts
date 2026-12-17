// The no-change proof for the 16 Dec splits work (Fable's review, data safety H): plans of every split there before it,
// and every programme id, load and save exactly as before, and their past legs days and easier weeks are the same.
// split-baseline.json was worked out by the code before the change (commit 65bcc7e) from the same plans as below.
import { describe, expect, it } from 'vitest';
import { addD } from '../../src/shared/model/dates.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { cleanExercise } from '../../src/shared/model/exercise.ts';
import { easierOn, legsDays } from '../../src/shared/model/exerciseplan.ts';
import { PROGRAMMES } from '../../src/shared/model/programmes.ts';
import { SPLITS } from '../../src/shared/model/splits.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import { MON } from '../fixtures.ts';
import BASE from './split-baseline.json';

const OLD = ['fb2', 'fb3', 'ppl3', 'ul4', 'ulppl5', 'ppl6', 'own'] as const;

describe('plans from before 16 Dec are unchanged', () => {
  for (const id of OLD)
    for (const place of ['gym', 'home'] as const)
      for (const cadence of [3, 4] as const)
        it(`${id}, ${place}, ${cadence} + 1: saved the same, the same legs days and easier weeks`, () => {
          const split = {
              id,
              aim: 'general',
              level: 'some',
              place,
              weekdays: id === 'own' ? [1, 3, 5] : [...SPLITS[id].weekdays],
              from: MON,
              cadence,
            },
            plan = { v: 1, split },
            c = defaultCfg();
          c.settings.start = MON;
          (c as { exercise?: unknown }).exercise = plan;
          const was = (BASE as unknown as Record<string, { clean: unknown; legs: unknown; easier: boolean[] }>)[
            `${id} ${place} ${cadence}`
          ];
          // Still version 1: an older app reads and writes it as before.
          expect(cleanExercise(plan)).toEqual(was?.clean);
          expect(cleanExercise(cleanExercise(plan))).toEqual(was?.clean);
          expect(legsDays(cleanExercise(plan) as never)).toEqual(was?.legs);
          const easier: boolean[] = [];
          for (let w = 0; w < 16; w++) easier.push(easierOn(c, addD(MON, w * 7 + 2)));
          expect(easier).toEqual(was?.easier);
        });
  it('every programme id is kept on the settings, as before', () => {
    expect(Object.keys(PROGRAMMES)).toEqual(Object.keys(BASE.programmes));
    for (const id of Object.keys(PROGRAMMES)) {
      const c = defaultCfg();
      c.settings.prog = id;
      expect(cleanCfg(JSON.parse(JSON.stringify(c))).settings.prog).toBe(id);
    }
  });
});
