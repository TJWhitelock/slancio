// Batch G's open points (coordinator, after the review): "Do it as…" opens with the session's time in a swim or row
// plan; the stretch "Last step" follows the activity picked; the fourth easy session only on a day you could do
// cardio without weights or another session, and not offered when none is free; Settings shows each activity's length.
// Made-up data only.
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { cardioLengths } from '../../src/app/lib/cardiowords.ts';
import { lastStepFor, swapMins } from '../../src/app/lib/crosstrain.ts';
import { type CardioPlan, defaultCardio, FOURTH_ID, weekPlan } from '../../src/shared/model/cardio.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { buildGoal, fourthDays, fourthOn, type Goal } from '../../src/shared/model/goalplan.ts';
import { MON } from '../fixtures.ts';

const plan = (g: Goal, o: Partial<CardioPlan> = {}): CardioPlan => ({
  ...defaultCardio(MON),
  own: true,
  goal: g,
  ...o,
});

describe('“Do it as…” in a swim or row plan opens with a time (open point 1)', () => {
  it('a session with minutes keeps them; one by the metre takes the plan’s easy-session minutes', () => {
    const p = { ...defaultCardio(MON), easyMins: 40 };
    expect(swapMins({ mins: 35 }, p)).toBe(35);
    expect(swapMins({ km: 1.2 }, p)).toBe(40);
    expect(swapMins({}, null)).toBe(30);
  });
});

describe('the stretch step follows the activity picked (open point 2)', () => {
  it('a run’s step for the run, a ride’s once Ride or Row is picked, none named for a swim', () => {
    expect(lastStepFor({ act: 'run' }, null)).toBe('run');
    expect(lastStepFor({ act: 'run' }, 'cycle')).toBe('ride');
    expect(lastStepFor({ act: 'run' }, 'row')).toBe('ride');
    expect(lastStepFor({ act: 'run' }, 'swim')).toBeNull();
  });
});

describe('the fourth easy session’s day (open point 3)', () => {
  const MAR: Goal = {
    dist: 'marathon',
    date: addD(MON, 7 * 20 + 6),
    days: [2, 4, 6],
    longDay: 6,
    from: 100,
    start: MON,
    fourth: 'cycle',
  };
  const wk = buildGoal(MAR).weeks.find((w) => fourthOn(MAR, w.monday))?.monday ?? MON;
  const fourth = (free?: number[], o: Partial<CardioPlan> = {}) =>
    weekPlan({ plan: plan(MAR, o), date: wk, ...(free ? { free } : {}) }).sessions.find((s) => s.id === FOURTH_ID);
  it('only on a day you could do cardio without weights: the first free one in the easy order', () => {
    // Free: Monday and Friday (Tuesday, Thursday and Saturday are run days): Monday comes first in the easy order.
    expect(fourth([1, 5])?.day).toBe(1);
    expect(fourth([5])?.day).toBe(5);
    expect(fourth([0, 5])?.day).toBe(5);
  });
  it('never on a day another session of yours has', () => {
    const f = fourth([5, 1], { fixed: [{ id: 'c1', day: 5, act: 'class', type: 'easy', cls: 'yoga' }] });
    expect(f?.day).toBe(1);
  });
  it('no day free: no fourth session that week', () => {
    expect(fourth([2, 4, 6])).toBeUndefined();
    expect(fourth([])).toBeUndefined();
  });
  it('the days it can take, for the goal sheet: the days you could do cardio less weights and run days', () => {
    expect(fourthDays(MAR, [1, 2, 3, 4, 5, 6], [1, 3])).toEqual([5]);
    expect(fourthDays(MAR, [1, 2, 3, 4, 6], [1, 3])).toEqual([]);
    // No days given (not asked yet): any day without a run.
    expect(fourthDays(MAR, null, [])).toEqual([0, 1, 3, 5]);
  });
});

describe('Settings shows each activity’s length (open point 4)', () => {
  it('one length for all when they share it; each activity’s own when they have their own', () => {
    expect(cardioLengths({ ...defaultCardio(MON), acts: ['run'], easyMins: 30 })).toBe('30 min');
    expect(
      cardioLengths({ ...defaultCardio(MON), acts: ['run', 'cycle'], easyMins: 30, usual: { cycle: { mins: 45 } } }),
    ).toBe('Run 30 min, Cycle 45 min');
    expect(
      cardioLengths({
        ...defaultCardio(MON),
        acts: ['cycle', 'swim'],
        easyMins: 30,
        usual: { swim: { km: 1.5 }, cycle: { mins: 30 } },
      }),
    ).toBe('Cycle 30 min, Swim 1500 m');
  });
});

describe('a swim or row session is named by the metre (found on the way)', () => {
  it('“300 m easy swim”, never “0.3 km”; a run keeps its distance', async () => {
    const { sessionTitle } = (await import(
      /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/train/Cardio.tsx', import.meta.url))
    )) as { sessionTitle: (s: { act: string; type: string; km?: number }) => string };
    expect(sessionTitle({ act: 'swim', type: 'easy', km: 0.3 })).toBe('300 m easy swim');
    expect(sessionTitle({ act: 'row', type: 'long', km: 2 })).toBe('2000 m long row');
    expect(sessionTitle({ act: 'run', type: 'long', km: 10 })).toMatch(/^10 km long run$|^6\.2 mi long run$/);
  });
});

describe('swims and rows read by the metre everywhere (re-review S6)', () => {
  it('a set session (“Sat 300 m”) and a logged swim (“300 m”)', async () => {
    const { fixedText } = (await import(
      /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/train/Cardio.tsx', import.meta.url))
    )) as { fixedText: (p: CardioPlan) => string };
    const { logDist } = await import('../../src/app/lib/cardiowords.ts');
    expect(
      fixedText({ ...defaultCardio(MON), fixed: [{ id: 'c1', day: 6, act: 'swim', type: 'easy', km: 0.3 }] }),
    ).toBe('Sat 300 m');
    expect(fixedText({ ...defaultCardio(MON), fixed: [{ id: 'c1', day: 3, act: 'row', type: 'easy', km: 2 }] })).toBe(
      'Wed 2000 m',
    );
    expect(logDist({ act: 'swim', km: 0.3 })).toBe('300 m');
    expect(logDist({ act: 'row', km: 2 })).toBe('2000 m');
  });
});
