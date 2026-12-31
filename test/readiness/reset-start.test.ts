// G3a review (31 Dec): Settings › Reset plan settings keeps the plan's start date. "Your logged history stays", so no
// day already logged becomes a read-only day before the start. Only finishing set-up dates a new plan from today.
// Made-up data only; the clock is pinned.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { beforeStart, weekOnPlan } from '../../src/app/lib/dated.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { addD } from '../../src/shared/model/dates.ts';
import type { Day } from '../../src/shared/model/types.ts';
import { MON, useDocs } from '../fixtures.ts';

const docs = useDocs;
const WEEK = addD(MON, 42), // a Monday, the plan's seventh week
  THU = addD(WEEK, 3);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${THU}T12:00:00`));
});
afterEach(() => vi.useRealTimers());

describe('Reset plan settings keeps the start date', () => {
  it('a Reset on a Thursday leaves Monday to Wednesday, already logged, as they were', () => {
    const ticked: Day = { t: { s: { k: 'study', m: 30, l: 'Study' } } };
    docs({ [WEEK]: ticked, [addD(WEEK, 1)]: ticked, [addD(WEEK, 2)]: ticked });
    expect(cfg().settings.start).toBe(MON);
    A.resetPlan();
    expect(cfg().settings.start).toBe(MON);
    for (let x = WEEK; x < THU; x = addD(x, 1)) expect(beforeStart(x)).toBe(false);
    expect(weekOnPlan(THU).days.some((x) => x.state === 'before')).toBe(false);
  });
});
