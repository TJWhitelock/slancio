// Phase K integration review fixes (K-int r1a, r1b): sync keeping the other device's goals for the past and merging the coach's
// stores; the exercise editor's blocks from the goal in place; and the review's UI fixes that have logic behind them.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applySplit } from '../../src/app/lib/changes/goals.ts';
import { goalsState } from '../../src/app/lib/coaching.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { addD, wkStart } from '../../src/shared/model/dates.ts';
import { defaultCfg, RULES0 } from '../../src/shared/model/defaults.ts';
import { type Goals, goalOn, standardPhases, trainingPhase } from '../../src/shared/model/goals.ts';
import type { CoachStore } from '../../src/shared/model/coach.ts';
import { mergePlan } from '../../src/shared/model/merge.ts';
import { blkChoices, blkText, blockRanges } from '../../src/app/lib/plan.ts';
import { calendarText } from '../../src/app/lib/changes/files.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { cleanAnswers } from '../../src/shared/model/trainer.ts';
import { MON, useDocs } from '../fixtures.ts';

/** Wednesday of the plan's fourth week: with an 8-week plan, its lighter week (r1b #1). */
const TODAY = addD(MON, 23);
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(`${TODAY}T10:00:00`));
});
afterEach(() => vi.useRealTimers());

describe('sync: the other device’s goals are the truth for the past; this phone’s choice applies from today (r1b #2)', () => {
  const ongoing = (): Goals => ({
    v: 1,
    training: { kind: 'ongoing' },
    study: { kind: 'ongoing' },
    eating: { kind: 'ongoing' },
  });
  /** Eight weeks of training from MON, set on MON: its first weeks are "Settle in". */
  const block = (): Goals => ({
    ...ongoing(),
    training: { kind: 'dated', start: MON, end: addD(MON, 55), phases: standardPhases(8), set: MON },
  });
  const plan = (goals: Goals | undefined, coach?: CoachStore): Cfg => {
    const c = defaultCfg();
    if (goals) c.goals = goals;
    if (coach) c.coach = coach;
    return c;
  };
  const goalsOf = (c: Cfg): Goals => c.goals as Goals;
  it('a past day keeps its phase name when this phone’s older copy says ongoing; today on is ongoing', () => {
    const out = mergePlan(plan(ongoing()), plan(block()), TODAY);
    expect(trainingPhase(goalsOf(out), MON).name).toBe('Settle in');
    expect(trainingPhase(goalsOf(out), addD(TODAY, -1)).name).toBe(trainingPhase(block(), addD(TODAY, -1)).name);
    expect(trainingPhase(goalsOf(out), TODAY).name).toBe('');
    expect(goalsOf(out).training.kind).toBe('ongoing');
  });
  it('this phone’s dated goal applies from today; the days before keep the other device’s', () => {
    const mine = {
      ...ongoing(),
      training: { kind: 'dated' as const, start: wkStart(TODAY), end: addD(wkStart(TODAY), 83), set: TODAY },
    };
    const out = goalsOf(mergePlan(plan(mine), plan(ongoing()), addD(TODAY, 2)));
    expect(goalOn(out, 'training', addD(TODAY, 1))).toBeNull();
    expect(goalOn(out, 'training', addD(TODAY, 2))?.end).toBe(addD(wkStart(TODAY), 83));
  });
  it('the same goal on both is left as it is', () => {
    const out = goalsOf(mergePlan(plan(block()), plan(block()), TODAY));
    expect(out).toEqual(block());
  });
  it('the coach’s stores are merged: a lighter week accepted on the other device is kept; the latest weight wins', () => {
    const mon = wkStart(TODAY);
    const mine: CoachStore = {
      v: 1,
      dismissed: { 'stall:squat': 'a' },
      next: { squat: { w: 60, on: addD(MON, 1) }, row: { w: 40, on: addD(TODAY, -1) } },
      lighter: [MON],
    };
    const theirs: CoachStore = {
      v: 1,
      dismissed: { 'swap:lunge': 'b' },
      next: { squat: { w: 62.5, on: addD(MON, 8) }, row: { w: 35, on: addD(MON, 2) }, bench: { w: 50, on: MON } },
      lighter: [mon],
    };
    const out = mergePlan(plan(ongoing(), mine), plan(ongoing(), theirs), TODAY).coach as CoachStore;
    expect(out.lighter).toEqual([MON, mon]);
    expect(out.next).toEqual({
      squat: { w: 62.5, on: addD(MON, 8) },
      row: { w: 40, on: addD(TODAY, -1) },
      bench: { w: 50, on: MON },
    });
    expect(out.dismissed).toEqual({ 'stall:squat': 'a', 'swap:lunge': 'b' });
  });
  it('another version’s goals or coach’s store on this phone are kept as they are', () => {
    const odd = { v: 2, x: 1 } as unknown as Goals;
    const out = mergePlan(plan(odd, { v: 2 } as unknown as CoachStore), plan(block(), emptyCoach()), TODAY);
    expect(out.goals).toEqual(odd);
    expect(out.coach).toEqual({ v: 2 });
  });
});
const emptyCoach = (): CoachStore => ({ v: 1, dismissed: {}, next: {}, lighter: [] });

describe('the exercise editor names blocks from training’s goal, not the old plan length (r1b #3)', () => {
  const dated = (weeks: number) => (c: Cfg) => {
    c.settings.weeks = 26; // the old plan length, no longer read
    c.goals = {
      v: 1,
      training: { kind: 'dated', start: MON, end: addD(MON, weeks * 7 - 1), phases: standardPhases(weeks), set: MON },
      study: { kind: 'ongoing' },
      eating: { kind: 'ongoing' },
    };
  };
  it('ongoing: every week, and block 2 needs a dated goal', () => {
    useDocs({}, (c) => {
      c.settings.weeks = 26;
      c.goals = { v: 1, training: { kind: 'ongoing' }, study: { kind: 'ongoing' }, eating: { kind: 'ongoing' } };
    });
    expect(blkChoices()).toEqual([
      { v: '', l: 'Every week', off: false },
      { v: '1,3', l: 'Blocks 1 and 3 (every week while ongoing)', off: false },
      { v: '2', l: 'Block 2 only (needs a dated goal)', off: true },
    ]);
    expect(blockRanges()).toEqual([]);
    expect(blkText([2])).toBe('block 2 (needs a dated goal)');
    expect(blkText([1, 3])).toBe('blocks 1 and 3');
  });
  it('a dated goal: its own weeks and blocks', () => {
    useDocs({}, dated(12));
    expect(blkChoices()).toEqual([
      { v: '', l: 'All 12 weeks', off: false },
      { v: '1,3', l: 'Blocks 1 and 3 (weeks 1–4 and 9–12)', off: false },
      { v: '2', l: 'Block 2 only (weeks 5–8)', off: false },
    ]);
  });
  it('a long goal: every block an exercise runs in (blocks alternate after 3)', () => {
    useDocs({}, dated(40));
    expect(blkChoices().map((c) => c.l)).toEqual([
      'All 40 weeks',
      'Blocks 1, 3 and 5 (weeks 1–8, 17–24 and 33–40)',
      'Blocks 2 and 4 only (weeks 9–16 and 25–32)',
    ]);
  });
});

describe('the words match what the coach does (r1a #4)', () => {
  it('the progress rule says two sessions running, and that the trainer suggests the jump', () => {
    expect(RULES0.find((r) => r.t === 'Progress')?.b).toBe(
      'When every set hits the top of the range two sessions running, your trainer suggests the smallest jump.',
    );
  });
});

describe('an ongoing plan has no end: Study and the calendar file don’t stop at the old plan length (r1a #5)', () => {
  const until = (text: string): string[] => [...new Set(text.match(/UNTIL=\d{8}/g) ?? [])];
  const ymd = (d: string): string => `UNTIL=${d.replace(/-/g, '')}`;
  it('the calendar file repeats for 12 weeks from today while training is ongoing', () => {
    useDocs({}, (c) => {
      c.settings.weeks = 26;
      c.goals = { v: 1, training: { kind: 'ongoing' }, study: { kind: 'ongoing' }, eating: { kind: 'ongoing' } };
    });
    expect(until(calendarText(TODAY, new Date()))).toEqual([ymd(addD(TODAY, 84))]);
  });
  it('and until a dated training goal ends', () => {
    const end = addD(wkStart(TODAY), 8 * 7 - 1);
    useDocs({}, (c) => {
      c.settings.weeks = 4;
      c.goals = {
        v: 1,
        training: { kind: 'dated', start: wkStart(TODAY), end, set: TODAY },
        study: { kind: 'ongoing' },
        eating: { kind: 'ongoing' },
      };
    });
    expect(until(calendarText(TODAY, new Date()))).toEqual([ymd(end)]);
  });
});

describe('the trainer’s split keeps a dated goal unless another length is picked (r1a #7)', () => {
  it('"Keep" (weeks -1) leaves training’s dated goal as it is and stores the answers', () => {
    const g: Goals = {
      v: 1,
      training: { kind: 'dated', start: MON, end: addD(MON, 83), phases: standardPhases(12), set: MON },
      study: { kind: 'ongoing' },
      eating: { kind: 'ongoing' },
    };
    useDocs({}, (c) => {
      c.goals = structuredClone(g);
    });
    // Phase L4: a prebuilt split (every one is ready now); "Your own" needs one made in its editor first.
    expect(applySplit(cleanAnswers({}), 'own', -1, TODAY).ok).toBe(false);
    expect(goalsState().goals.training).toEqual(g.training);
    expect(applySplit(cleanAnswers({}), 'fb3', -1, TODAY).ok).toBe(true);
    expect(goalsState().goals.training).toEqual(g.training);
    expect(cfg().trainer).toBeDefined();
  });
});
