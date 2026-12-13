// Phase K integration review fixes (K-int r1a, r1b): the move to goals only once the server has confirmed the account,
// with the coach seeded in the same step; sync keeping the other device's goals for the past and merging the coach's
// stores; the exercise editor's blocks from the goal in place; and the review's UI fixes that have logic behind them.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applySplit,
  ensureMigrated,
  keepEndDate,
  markShownToday,
  setTrainingWeeks,
} from '../../src/app/lib/changes/goals.ts';
import { coachLighter, goalsState } from '../../src/app/lib/coaching.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { _setConfirmedForTest } from '../../src/app/lib/sync.ts';
import { addD, wkStart } from '../../src/shared/model/dates.ts';
import { defaultCfg, RULES0 } from '../../src/shared/model/defaults.ts';
import { type Goals, goalOn, standardPhases, trainingPhase } from '../../src/shared/model/goals.ts';
import type { CoachStore } from '../../src/shared/model/coach.ts';
import { mergePlan } from '../../src/shared/model/merge.ts';
import { blkChoices, blkText, blockRanges } from '../../src/app/lib/plan.ts';
import { calendarText } from '../../src/app/lib/changes/files.ts';
import { banked, studiedSince } from '../../src/app/lib/study.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { cleanAnswers } from '../../src/shared/model/trainer.ts';
import { MON, useDocs } from '../fixtures.ts';

/** Wednesday of the plan's fourth week: with an 8-week plan, its lighter week (r1b #1). */
const TODAY = addD(MON, 23);
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(`${TODAY}T10:00:00`));
});
afterEach(() => {
  vi.useRealTimers();
  _setConfirmedForTest(false);
});

describe('the move to goals waits for the account, and seeds the coach in the same step (r1b #1)', () => {
  const eightWeeks = (): void =>
    useDocs({}, (c) => {
      c.settings.weeks = 8;
    });
  it('the note shown first stores nothing until the server has confirmed; then the move seeds this lighter week', () => {
    eightWeeks();
    // Today shows the old plan's note before the server has answered (offline, or still loading).
    markShownToday('note');
    expect(cfg().goals).toBeUndefined();
    expect(cfg().coach).toBeUndefined();
    // The server confirms: the note shown again moves the plan over, with the old plan's lighter weeks for the coach.
    _setConfirmedForTest(true);
    markShownToday('note');
    const g = goalsState(TODAY);
    expect(g.stored).toBe(true);
    expect(g.goals.migrated).toBe(TODAY);
    expect(g.goals.oldPlan?.shown).toBe(TODAY);
    // This week is the old plan's lighter week: it stays lighter.
    expect(coachLighter(TODAY)).toBe(true);
    // Running the move again changes nothing.
    const stored = JSON.stringify(cfg());
    expect(ensureMigrated(TODAY)).toBe(true);
    expect(JSON.stringify(cfg())).toBe(stored);
  });
  it('a goal change is refused while nothing is stored and the account is not confirmed', () => {
    eightWeeks();
    const o = setTrainingWeeks(12);
    expect(o.ok).toBe(false);
    expect(cfg().goals).toBeUndefined();
    expect(keepEndDate().ok).toBe(false);
    expect(cfg().goals).toBeUndefined();
  });
  it('a goal change once confirmed moves the plan over first, so the coach keeps this lighter week', () => {
    eightWeeks();
    _setConfirmedForTest(true);
    expect(keepEndDate().ok).toBe(true);
    expect(goalsState(TODAY).goals.training.kind).toBe('dated');
    expect(goalsState(TODAY).goals.migrated).toBe(TODAY);
    expect(coachLighter(TODAY)).toBe(true);
  });
  it('the move is never made unconfirmed', () => {
    eightWeeks();
    expect(ensureMigrated(TODAY)).toBe(false);
    expect(cfg().goals).toBeUndefined();
  });
});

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
  it('the old plan’s note answered on the other device ("Keep my end date") is not undone by a copy still asking', () => {
    const asked = { ...ongoing(), migrated: MON, legacy: { start: MON, weeks: 8 }, oldPlan: { start: MON, weeks: 8 } };
    const kept: Goals = { ...block(), migrated: MON, legacy: { start: MON, weeks: 8 } };
    const out = goalsOf(mergePlan(plan(asked), plan(kept), TODAY));
    expect(out.training).toEqual(kept.training);
    expect(out.oldPlan).toBeUndefined();
    // And "No thanks" here wins over a copy still asking: training ongoing, no note.
    const noThanks = goalsOf(mergePlan(plan({ ...asked, oldPlan: undefined }), plan(asked), TODAY));
    expect(noThanks.oldPlan).toBeUndefined();
    expect(noThanks.training.kind).toBe('ongoing');
  });
  // K-int r2 #1: the other device's move is kept, not the earliest, so the days between the two read as it showed them.
  it('the other device’s move to goals is kept, with its old plan', () => {
    const early = { ...ongoing(), migrated: MON, legacy: { start: MON, weeks: 8 } };
    const late = { ...ongoing(), migrated: TODAY, legacy: { start: wkStart(TODAY), weeks: 26 } };
    for (const [a, b] of [
      [early, late],
      [late, early],
    ] as const) {
      const out = goalsOf(mergePlan(plan(a), plan(b), TODAY));
      expect(out.migrated).toBe(b.migrated);
      expect(out.legacy).toEqual(b.legacy);
    }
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
  it('study banked runs to the exam, wherever the old plan length ended; and counts everything since the start', () => {
    const exam = addD(TODAY, 60);
    useDocs(
      {
        [MON]: { t: { s: { m: 90, k: 'study', l: 'Study' } } },
        [TODAY]: { t: { s: { m: 30, k: 'study', l: 'Study' } } },
      },
      (c) => {
        c.settings.weeks = 4; // the old plan length ended a while ago
        c.settings.exam = exam;
        c.settings.studyMin = 7;
      },
    );
    expect(banked(TODAY).to).toBe(exam);
    expect(studiedSince(TODAY)).toBe(120);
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
    expect(goalsState(TODAY).goals.training).toEqual(g.training);
    expect(applySplit(cleanAnswers({}), 'fb3', -1, TODAY).ok).toBe(true);
    expect(goalsState(TODAY).goals.training).toEqual(g.training);
    expect(cfg().trainer).toBeDefined();
  });
});
