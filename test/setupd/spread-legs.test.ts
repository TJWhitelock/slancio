// Legs back to back with a free day to spare (first-week fix, item 4; persona walk 31 Dec): with every day free and the
// long run on Sunday, the week put full body on Tuesday and Wednesday and said "legs back to back", though Monday was
// free. Monday wasn't free to legs: "No hard session the day before legs" (on unless switched off; owner, 19 Dec: a long
// run counts for it) keeps legs off the day after the long run, and Saturday is the day before it, so the note now says
// why. With the switch off, the research (exercise.md, rows 35, 38 and 39) makes legs the day after a long run a soft
// warning, while the same muscles again within 48 hours breaks a default: back to back costs more, so Monday it is.
// Made-up people only.
import { describe, expect, it } from 'vitest';
import * as F from '../../src/app/lib/flow.ts';
import { placeGym, placeInDays } from '../../src/shared/model/gymdays.ts';
import { both, freshEach } from './helpers.ts';

freshEach();
const FB = [true, true, true];
const LONG_SUN = [{ day: 0, long: true, name: 'long session' }];

describe('weights spread out before they go back to back', () => {
  const spare = { days: [0, 1, 2, 3, 4, 5, 6], need: 2 };
  it('full body 3, long run on Sunday, the switch off: Monday, Wednesday and Friday (the soft note, not back to back)', () => {
    expect(placeInDays(FB, [1, 2, 3, 4, 5, 6], [1, 3, 5], LONG_SUN, false, spare)).toEqual([1, 3, 5]);
  });
  it('with the switch on, Monday follows the long run, so Tuesday to Friday it is (as before)', () => {
    expect(placeInDays(FB, [1, 2, 3, 4, 5, 6], [1, 3, 5], LONG_SUN, true, spare)).toEqual([3, 5, 2]);
  });
  it('Your week says why the free days next to the long run took no weights', () => {
    const d = both({ cardioActs: ['run'], cardioPerAct: {}, cardioPer: 2, cardioLong: 0, liftMins: 45 });
    expect(F.fillExercise(d).gymDays).toEqual([3, 5, 2]);
    expect(F.previewWeek(d, '2026-12-28').notes).toContain(
      'Weights on Tuesday and Wednesday: legs back to back. Monday and Saturday are next to Long run on Sunday.',
    );
  });
  it('where no day is free to spread them, the line still says so', () => {
    const d = both({ cardio: 'no', cardioActs: [], cardioPer: null, cardioPerAct: {}, liftAvail: [2, 3, 4] });
    expect(F.previewWeek(d, '2026-12-28').notes).toContain(
      'Weights on Tuesday, Wednesday and Thursday: legs back to back.',
    );
  });
  it('placeGym’s last resort (days chosen, no turn keeps every rule): the soft note before legs in a row', () => {
    const keys = [
      { day: 4, long: true, name: 'long run' },
      { day: 6, long: true, name: 'long ride' },
    ];
    // Sun, Mon, Tue with legs on two of them: Tuesday and Sunday (Sunday after Saturday's long ride, a soft note), not
    // Monday and Tuesday in a row.
    expect(placeGym([true, true, false], [0, 1, 2], keys, true).days).toEqual([2, 0, 1]);
  });
});

// Tom's live week (1 Jan): full body 3, two runs with the long one on Saturday, every day free. Main gave Mon, Wed, Thu
// with "Weights on Wednesday and Thursday: legs back to back", and asked whether plans always front-load the week.
describe('the long run on Saturday, every day free', () => {
  const SAT = [{ day: 6, long: true, name: 'long session' }],
    spare = { days: [0, 1, 2, 3, 4, 5, 6], need: 2 };
  it('with "No hard session the day before legs" on: Friday (before) and Sunday (after) stay clear, so Mon, Wed, Thu, and the note says why', () => {
    expect(placeInDays(FB, [0, 1, 2, 3, 4, 5], [1, 3, 5], SAT, true, spare)).toEqual([1, 3, 4]);
    const d = both({
      cardioActs: ['run'],
      cardioPerAct: {},
      cardioPer: 2,
      cardioLong: 6,
      cardioMins: 60,
      liftMins: 45,
    });
    expect(F.fillExercise(d).gymDays).toEqual([1, 3, 4]);
    expect(F.previewWeek(d, '2026-12-28').notes).toContain(
      'Weights on Wednesday and Thursday: legs back to back. Friday and Sunday are next to Long run on Saturday.',
    );
  });
  it('with it off: Tue, Thu and Sun, spread out (Sunday after the long run is only a soft note)', () => {
    expect(placeInDays(FB, [0, 1, 2, 3, 4, 5], [1, 3, 5], SAT, false, spare)).toEqual([2, 4, 0]);
  });
});

describe('days spread evenly when the rules leave a choice (no bunching at the start of the week)', () => {
  it('full body 2 on Monday, Wednesday or Friday: Monday and Friday, not Monday and Wednesday', () => {
    expect(placeInDays([true, true], [1, 3, 5], [1, 4], [])).toEqual([1, 5]);
  });
  it('full body 2 on Tuesday, Wednesday or Friday: Tuesday and Friday', () => {
    expect(placeInDays([true, true], [2, 3, 5], [1, 4], [])).toEqual([2, 5]);
  });
});
