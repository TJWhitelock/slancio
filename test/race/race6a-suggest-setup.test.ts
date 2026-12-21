// Race plans 6a, chunk E in set-up (mockup 11, Recommended): on Cardio's Your week, a run left out for a new runner
// is said on the day it would have taken, with one fix (a day to turn on); with a long run and a ride, a line says
// the hard session goes to the ride. Made-up people only.
import { beforeEach, describe, expect, it } from 'vitest';
import { finishFirstRun, type FirstRun } from '../../src/app/lib/firstrun.ts';
import * as F from '../../src/app/lib/flow.ts';
import { weekPlan } from '../../src/shared/model/cardio.ts';
import { today } from '../../src/shared/model/dates.ts';
import { useDocs as setDocs } from '../fixtures.ts';

async function fresh(): Promise<void> {
  setDocs();
  F._resetFlowForTest();
  const run: FirstRun = {
    first: 'Sam',
    last: 'Kerr',
    handle: '',
    sex: 'female',
    born: '1996-03',
    areas: { exercise: true, study: false, diet: false, planner: false },
    pic: null,
  };
  const deps = {
    saveProfile: async () => true as const,
    savePic: async () => true as const,
    makePic: async () => null,
  };
  expect(await finishFirstRun(run, false, deps)).toBe(true);
}
const suggest = (p: Partial<F.ExDraft> = {}): F.ExDraft => ({
  ...F.exDraft(),
  cardio: 'yes',
  cardioWay: 'suggest',
  cardioSet: 'no',
  cardioActs: ['run'],
  cardioRun: '30',
  cardioRunFor: 'lt3',
  cardioPer: 3,
  cardioDays: [0, 2, 3, 6],
  ...p,
});

describe('E2 in set-up: a run left out says so on its day, with one fix', () => {
  beforeEach(() => fresh());
  it('a new runner on Tue, Wed, Sat and Sun: the run that would sit next to another, and Add Monday to your days', () => {
    const d = suggest(),
      n = F.setupNotes(d),
      days = Object.entries(n.days);
    expect(days).toHaveLength(1);
    const [day, note] = days[0] ?? [];
    expect(note?.text).toMatch(/^No run suggested on \w+day: it would sit next to \w+day’s run\.$/);
    expect(note?.fix?.label).toMatch(/^Add \w+day to your days$/);
    // The fix turns that day on, and then nothing is left out.
    const to = note?.fix?.to as F.ExDraft;
    expect(to.cardioDays?.length).toBe(5);
    expect(Object.keys(F.setupNotes(to).days)).toEqual([]);
    expect(day).toBeDefined();
  });
  it('no fix when no one day takes it (four runs a week for a new runner can’t all have a day between)', () => {
    const n = F.setupNotes(suggest({ cardioPer: 4, cardioDays: [0, 1, 2, 3, 6] }));
    expect(Object.values(n.days)[0]?.fix).toBeUndefined();
  });
  it('some running: three in a row is the note', () => {
    const d = suggest({ cardioRunFor: '3to12', cardioPer: 5, cardioDays: [1, 2, 3, 4, 5] });
    const w = weekPlan({ plan: F.draftCardio(d), date: today() });
    if (w.r10?.length) expect(Object.values(F.setupNotes(d).days)[0]?.text).toMatch(/three run days in a row\.$/);
    const runs = w.sessions.filter((s) => s.act === 'run').map((s) => s.day);
    for (const x of runs) expect(runs.includes((x + 1) % 7) && runs.includes((x + 2) % 7)).toBe(false);
  });
});
describe('E1 in set-up', () => {
  beforeEach(() => fresh());
  it('run and ride: the hard session goes to the ride, said once under the week', () => {
    const d = suggest({ cardioActs: ['run', 'cycle'], cardioRunFor: '3to12', cardioDays: null });
    expect(F.hardToLine(d)).toBe('The hard session goes to the ride. The long session is a run.');
    expect(F.hardToLine(suggest({ cardioRunFor: '3to12', cardioDays: null }))).toBeNull();
  });
});
