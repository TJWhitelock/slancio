// Set-up audit, 1 Jan (batch A), W10: on the day the plan starts, anything whose time had already gone is treated the
// same way. At 21:15 the 21:00 workout "had gone" but the 19:30 study block was still planned (and open on Today).
// Study follows the workout's rule now: not planned that day, and not counted in the day's study. Made-up people only.
import { describe, expect, it, vi } from 'vitest';
import { blocksFor, studyPlanned } from '../../src/app/lib/dated.ts';
import { cfg, putPlan } from '../../src/app/lib/docs.ts';
import { finishFirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { useDocs as loadDocs } from '../fixtures.ts';
import { both, freshEach } from '../setupd/helpers.ts';

freshEach();
const deps = { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null };
const THU = '2027-01-14';
async function setUp(at: string): Promise<void> {
  vi.setSystemTime(new Date(at));
  loadDocs({}, (c) => {
    for (let k = 0; k < 7; k++) c.schedule[k] = [];
  });
  F._resetFlowForTest();
  F.startQuick();
  await finishFirstRun(
    {
      first: 'Tom',
      last: 'Byrne',
      handle: '',
      sex: 'male',
      born: '1997-05',
      areas: { exercise: true, study: true, diet: false, planner: false },
      pic: null,
    },
    false,
    deps,
  );
  expect(
    F.saveArea('exercise', both({ cardio: 'no', cardioActs: [], cardioPer: null, cardioPerAct: {}, cardioLong: null })),
  ).toBeNull();
  F.finishFlow();
  // A study block at 19:30 every day, as a study plan's days place it.
  const c = cfg();
  putPlan({
    ...c,
    schedule: Object.fromEntries(
      [0, 1, 2, 3, 4, 5, 6].map((k) => [
        k,
        [...(c.schedule[k] ?? []), { id: `st${k}`, s: '19:30', e: '20:30', label: 'Study', kind: 'study' as const }],
      ]),
    ) as typeof c.schedule,
  });
}
const kinds = (d: string): string[] => blocksFor(d).base.map((b) => `${b.kind} ${b.s}`);

describe('W10: nothing already past on the start day', () => {
  it('started Thursday 21:15: the 19:30 study isn’t planned that day, as a 21:00 workout wouldn’t be', async () => {
    await setUp(`${THU}T21:15:00`);
    expect(kinds(THU)).not.toContain('study 19:30');
    expect(studyPlanned(THU)).toBe(0);
    // Friday keeps its study.
    expect(kinds('2027-01-15')).toContain('study 19:30');
  });
  it('started Thursday 09:00: the 19:30 study is still ahead, and planned', async () => {
    await setUp(`${THU}T09:00:00`);
    expect(kinds(THU)).toContain('study 19:30');
    expect(studyPlanned(THU)).toBe(60);
  });
});
