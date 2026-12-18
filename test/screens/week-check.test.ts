// Ranked list 6 (17 Dec): the weekly check on Plan week. Made-up data only.
import { describe, expect, it } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { checkWeek, holdOn, loadOf, noStepUp, sleepOf } from '../../src/app/lib/weekcheck.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { MON, useDocs } from '../fixtures.ts';

const D = (n: number): string => addD(MON, n);

describe('the weekly check', () => {
  it('asks about this week from Friday, last week on Monday and Tuesday, and not midweek', () => {
    useDocs();
    expect(checkWeek(D(4))).toBe(MON);
    expect(checkWeek(D(6))).toBe(MON);
    expect(checkWeek(D(7))).toBe(MON);
    expect(checkWeek(D(8))).toBe(MON);
    expect(checkWeek(D(9))).toBeNull();
  });
  it('keeps the answers by week, and "A lot" or "Too much" stops step-ups for this week and the next', () => {
    useDocs();
    A.answerWeekCheck(MON, 'load', 'alot');
    A.answerWeekCheck(MON, 'sleep', 'fine');
    expect(loadOf(MON)).toBe('alot');
    expect(sleepOf(MON)).toBe('fine');
    expect(noStepUp(D(5))).toBe(true);
    expect(noStepUp(D(9))).toBe(true);
    expect(noStepUp(D(15))).toBe(false);
    expect(holdOn()).toBe(false);
  });
  it('holds after "Hard to sleep" two weeks running, until the person ends it', () => {
    useDocs();
    A.answerWeekCheck(MON, 'sleep', 'hard');
    expect(holdOn()).toBe(false);
    A.answerWeekCheck(D(7), 'sleep', 'hard');
    expect(holdOn()).toBe(true);
    expect(noStepUp(D(30))).toBe(true);
    A.endHold();
    expect(holdOn()).toBe(false);
    // The same answers again don't start it again.
    A.answerWeekCheck(D(7), 'sleep', 'hard');
    expect(holdOn()).toBe(false);
  });
  it('holds after "Too much" twice running', () => {
    useDocs();
    A.answerWeekCheck(MON, 'load', 'too');
    A.answerWeekCheck(D(7), 'load', 'too');
    expect(holdOn()).toBe(true);
  });
});

describe('weekly check review fixes', () => {
  it('keeps only the latest six weeks of answers, so they never fill the coach store', async () => {
    const { cleanCoach, emptyStore } = await import('../../src/shared/model/coach.ts');
    const s = emptyStore();
    for (let i = 0; i < 20; i++) {
      s.dismissed[`wk-load:${D(7 * i)}`] = 'fine';
      s.dismissed[`wk-sleep:${D(7 * i)}`] = 'fine';
    }
    s.dismissed.other = 'x';
    const kept = Object.keys((cleanCoach(s) as typeof s).dismissed);
    expect(kept.filter((k) => k.startsWith('wk-'))).toHaveLength(12);
    expect(kept).toContain(`wk-load:${D(7 * 19)}`);
    expect(kept).not.toContain(`wk-load:${D(0)}`);
    expect(kept).toContain('other');
  });
  it('dates the hold, so ending it on one phone wins over the other phone’s older value', async () => {
    const { holdEnded, holdValue } = await import('../../src/app/lib/weekcheck.ts');
    // The store keeps the larger string when two phones merge.
    expect(holdEnded(D(10)) > holdValue(D(9), MON, 'hard')).toBe(true);
    expect(holdEnded(D(9)) > holdValue(D(9), MON, 'hard')).toBe(true);
  });
});
