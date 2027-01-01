// The merge of set-up audit batches A and B (1 Jan): a shift worker's cardio goal plan (batch A) is fitted round work
// as every other timed thing is (batch B, W5): no run inside a shift or the sleep after a night. Made-up people; the
// clock is pinned.
import { describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { finishFirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { workFitOn } from '../../src/app/lib/dated.ts';
import { placeDay } from '../../src/app/lib/planner.ts';
import { defaultCardio } from '../../src/shared/model/cardio.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { exerciseOf } from '../../src/shared/model/exerciseplan.ts';
import type { Goal } from '../../src/shared/model/goalplan.ts';
import type { WorkHours } from '../../src/shared/model/work.ts';
import { useDocs as loadDocs } from '../fixtures.ts';
import { ABLE, freshEach } from './helpers.ts';

freshEach();

const MON = '2027-01-04';
const deps = { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null };
const rota: WorkHours = {
  v: 1,
  mode: 'rota',
  week: Array(7).fill(null),
  rota: {
    kind: 'onoff',
    from: MON,
    on: 4,
    off: 4,
    types: [
      { name: 'Day', s: '07:00', e: '19:00' },
      { name: 'Night', s: '19:00', e: '07:00' },
    ],
    days: [0, 0, 1, 1],
  },
};
const mins = (t: string): number => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

describe('a shift worker’s cardio goal plan keeps clear of work', () => {
  it('no run placed inside a shift, or the sleep after a night, over the plan’s first four weeks', async () => {
    vi.setSystemTime(new Date(`${MON}T08:00:00`));
    loadDocs({}, (c) => {
      for (let k = 0; k < 7; k++) c.schedule[k] = [];
    });
    F._resetFlowForTest();
    F.startQuick();
    await finishFirstRun(
      {
        first: 'Kim',
        last: '',
        handle: '',
        sex: 'female',
        born: '1991-04',
        areas: { exercise: true, study: false, diet: false, planner: false },
        pic: null,
      },
      false,
      deps,
    );
    expect(F.flowView()).toBe('planner');
    expect(
      F.saveArea('planner', { ...F.draftOf('planner'), wake: '06:00', bed: '23:00', works: true, work: rota }),
    ).toBeNull();
    expect(
      F.saveArea('exercise', {
        ...F.exDraft(),
        ...ABLE,
        gym: true,
        place: 'gym',
        level: 'some',
        aim: 'general',
        lifts: 2,
        liftAvail: [0, 1, 2, 3, 4, 5, 6],
        liftMins: 45,
        gymTime: '10:00',
      }),
    ).toBeNull();
    F.finishFlow();
    const c = exerciseOf(cfg()).plan?.cardio,
      g: Goal = { dist: '10k', date: addD(MON, 70), days: [1, 3, 6], longDay: 6, from: 30, start: MON };
    expect(A.saveCardioPlan({ ...(c ?? defaultCardio(MON)), own: true, goal: g, at: '10:00' }, 'Saved')).toBe(true);
    let runs = 0;
    for (let i = 1; i < 28; i++) {
      const d = addD(MON, i),
        fit = workFitOn(d);
      for (const p of placeDay(d).filter((x) => x.s)) {
        if (p.kind === 'cardio') runs++;
        for (const w of fit?.busy ?? []) expect(mins(p.s) < w.e && w.s < mins(p.s) + p.mins, `${d} ${p.s}`).toBe(false);
      }
    }
    expect(runs).toBeGreaterThan(0);
  });
});
