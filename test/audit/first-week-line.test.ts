// Set-up audit, 1 Jan (batch A), W1: "No weights this first week: ." had no reason after the colon. Started on a
// Sunday afternoon with Monday, Wednesday and Friday to lift: no lifting day is left, so no line at all (the week is
// short because it starts on its last day, which Your first week says in its own line). Made-up people only.
import { describe, expect, it, vi } from 'vitest';
import { firstWeekLine } from '../../src/app/lib/dated.ts';
import { finishFirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { useDocs as loadDocs } from '../fixtures.ts';
import { both, freshEach } from '../setupd/helpers.ts';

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
      first: 'Ada',
      last: 'Byrne',
      handle: '',
      sex: 'female',
      born: '1994-05',
      areas: { exercise: true, study: false, diet: false, planner: false },
      pic: null,
    },
    false,
    deps,
  );
  expect(F.saveArea('exercise', both(d))).toBeNull();
  F.finishFlow();
}
const partner = {
  cardio: 'no',
  cardioActs: [],
  cardioPer: null,
  cardioPerAct: {},
  cardioLong: null,
  liftAvail: [1, 3, 5],
  lifts: 3,
  liftMins: 45,
  gymTime: '07:00',
  gymTimeWeekend: null,
} as Partial<F.ExDraft>;

describe('W1: no first-week line without a reason', () => {
  it('a Sunday 15:00 start with Monday, Wednesday and Friday to lift: no line (nothing after a colon)', async () => {
    await setUp('2027-01-03T15:00:00', partner);
    expect(firstWeekLine('2027-01-03')).toBeNull();
  });
  it('every line that is given ends in a whole reason', async () => {
    for (const at of ['2027-01-06T20:00:00', '2027-01-08T08:00:00', '2027-01-09T15:00:00']) {
      await setUp(at, partner);
      const l = firstWeekLine(at.slice(0, 10));
      if (l) expect(l).toMatch(/: \S.+\.$/);
    }
  });
});
