// Set-up audit, 1 Jan (batch A), W13: the first week had an "Interval ride" on day one that Your week never showed
// (two easy rides, the week after too). The first week keeps Your week's kinds of session: no hard session the usual
// week doesn't have. Made-up people only.
import { describe, expect, it, vi } from 'vitest';
import { cfg } from '../../src/app/lib/docs.ts';
import { finishFirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { cardioWeek } from '../../src/shared/model/exerciseplan.ts';
import { useDocs as loadDocs } from '../fixtures.ts';
import { ABLE_EXP, both, freshEach } from '../setupd/helpers.ts';

freshEach();
const deps = { saveProfile: async () => true as const, savePic: async () => true as const, makePic: async () => null };
async function setUp(at: string, d: Partial<F.ExDraft>): Promise<void> {
  vi.setSystemTime(new Date(at));
  loadDocs({}, (c) => {
    for (let k = 0; k < 7; k++) c.schedule[k] = [];
  });
  F._resetFlowForTest();
  F.startQuick();
  await finishFirstRun(
    {
      first: 'Sam',
      last: 'Byrne',
      handle: '',
      sex: 'female',
      born: '1990-05',
      areas: { exercise: true, study: false, diet: false, planner: false },
      pic: null,
    },
    false,
    deps,
  );
  expect(F.saveArea('exercise', both(d))).toBeNull();
  F.finishFlow();
}
const hardIn = (d: string): string[] =>
  (cardioWeek(cfg(), d, null)?.sessions ?? []).filter((s) => s.hard && !s.fixed).map((s) => `${s.date} ${s.type}`);

describe('W13: the first week has no kind of session the usual week doesn’t', () => {
  for (const [start, day] of [
    ['2027-01-12T14:00:00', 'Tuesday'],
    ['2027-01-13T09:00:00', 'Wednesday'],
    ['2027-01-15T09:00:00', 'Friday'],
  ] as const)
    it(`rides twice a week with full body 3, started ${day}`, async () => {
      await setUp(start, {
        cardioActs: ['cycle'],
        cardioPer: 2,
        cardioPerAct: {},
        cardioExp: { ...ABLE_EXP },
        cardioLong: 'none',
        lifts: 3,
      });
      const t = start.slice(0, 10),
        next = addD(t, 7);
      if (!hardIn(next).length) expect(hardIn(t)).toEqual([]);
    });
});
