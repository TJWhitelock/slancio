// Today's coach cards read the plan in effect today (30 Dec), as every other screen of today does: a change dated from
// a later week (the live plan) leaves them as they were. Made-up data only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { coachCards } from '../../src/app/lib/coaching.ts';
import { allDocs, cfg } from '../../src/app/lib/docs.ts';
import { withHistory } from '../../src/app/lib/history.ts';
import { addD } from '../../src/shared/model/dates.ts';
import type { Day, Exercise, SetLog } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

const D = (n: number): string => addD(MON, n);
const TODAY = D(31);
afterEach(() => {
  vi.useRealTimers();
});
const ex: Exercise = { id: 'squat', n: 'Back squat', sets: 3, lo: 6, hi: 10, w: null, step: 2.5 };
const sets = (w: number, ...reps: number[]): SetLog[] => reps.map((r) => ({ w, r }));
/** Five flat sessions, one a week: short of two-thirds of a 3-a-week plan, so no stall. */
const days: Record<string, Day> = Object.fromEntries(
  [1, 8, 15, 22, 29].map((n) => [D(n), { gym: { choice: 'a', done: true, sets: { squat: sets(80, 8, 8, 8) } } }]),
);

describe('the coach reads the plan in effect today (30 Dec)', () => {
  it('workouts a week lowered from next week: today’s cards stay as they were', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(`${TODAY}T10:00:00`));
    useDocs(days, (c) => {
      c.workouts = { a: { name: 'Day A', lower: true, mins: 45, items: [ex] } };
      c.order = ['a'];
      c.retired = {};
      c.settings.track = { ...c.settings.track, train: true };
      c.settings.lifts = 3;
      c.settings.taper = false;
      c.settings.exam = '';
      c.goals = { v: 1, training: { kind: 'ongoing' }, study: { kind: 'ongoing' }, eating: { kind: 'ongoing' } };
    });
    const was = coachCards(TODAY);
    expect(was.filter((x) => x.kind === 'stall')).toEqual([]);
    const next = structuredClone(cfg());
    next.settings.lifts = 1;
    allDocs().cfg = { t: 1, data: withHistory(cfg(), next, addD(TODAY, 7)) };
    expect(cfg().settings.lifts).toBe(1);
    expect(coachCards(TODAY)).toEqual(was);
  });
});
