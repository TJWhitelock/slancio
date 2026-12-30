// Study plans on frozen days (Tom's decision, 30 Dec: keep the plan and its name). A day frozen into the history's
// ledger keeps which plan its study counted for and that plan's name that day: the day's plans and their names, its
// first plan, and its study blocks' plans, each kept as habitNames are ([first day, value], an entry only where it
// changes). So a plan removed later, with that change compacted away, never moves a day gone by's study to another
// plan on History, in Study's hours by week or in the reviews due. Made-up names only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { activityOn } from '../../src/app/lib/activity.ts';
import { dated } from '../../src/app/lib/changes/dated.ts';
import { isFrozen, ledgerJudge } from '../../src/app/lib/dated.ts';
import { allDocs, cfg, save } from '../../src/app/lib/docs.ts';
import { cleanHistory, compactHistory, type DatedCfg, historyOf, ledgerOf } from '../../src/app/lib/history.ts';
import { planOfExtra, planOfTick, studyByPlan, studyPlanName } from '../../src/app/lib/studyplans.ts';
import { hoursByWeek } from '../../src/app/lib/studyview.ts';
import { addD, wkStart } from '../../src/shared/model/dates.ts';
import { type StudyPlan, withStudyPlans } from '../../src/shared/model/studyplans.ts';
import type { Cfg, Day } from '../../src/shared/model/types.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import { MON, useDocs } from '../fixtures.ts';

const TODAY = addD(MON, 70);
const CHANGED = addD(MON, 45);
/** A Monday (the fixture's study block "s" is on Mondays), the Tuesday and Wednesday after it. */
const X = addD(MON, 7),
  X1 = addD(X, 1),
  X2 = addD(X, 2);
const A: StudyPlan = {
  id: 'p1',
  name: 'Plan A',
  shade: 0,
  target: 'weekly',
  week: 300,
  days: [0, 30, 30, 30, 30, 30, 0],
  exams: [],
};
const B: StudyPlan = {
  id: 'sp',
  name: 'Plan B',
  shade: 1,
  target: 'weekly',
  week: 90,
  days: [0, 20, 0, 20, 0, 20, 0],
  exams: [],
};
/** Study for Plan B three ways: the block ticked by hand (no plan of its own: the block's), the block moved to the next
 *  day and done there (the plan of the block it came from), and a timer session with the plan. */
const days: Record<string, Day> = {
  [X]: { t: { s: { m: 40, k: 'study', l: 'Study' } } },
  [X1]: {
    extra: [{ id: 'mv1', label: 'Study', kind: 'study', mins: 30, s: '', e: '', done: true, from: X, src: 's' }],
  },
  [X2]: {
    extra: [{ id: 'tm1', label: 'Plan B', kind: 'study', mins: 25, s: '19:00', e: '19:25', done: true, p: 'sp' }],
  },
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});
const at = (d: string): void => void vi.setSystemTime(new Date(`${d}T10:00:00`));
/** Plans A and B, the Monday study block for Plan B. */
const plan = (): void =>
  useDocs(days, (c) => {
    c.settings.track = { ...c.settings.track, study: true };
    c.settings = withStudyPlans(c.settings, [A, B], MON);
    c.schedule[1] = (c.schedule[1] ?? []).map((b) => (b.id === 's' ? { ...b, p: 'sp' } : b));
  });
/** Plan B removed (its block goes back to no plan), from CHANGED. */
function removeB(): void {
  at(CHANGED);
  dated(() => {
    const c = cfg();
    c.settings = withStudyPlans(c.settings, [A], CHANGED);
    c.schedule[1] = (c.schedule[1] ?? []).map((b) => (b.id === 's' ? { ...b, p: undefined } : b));
  });
  save('cfg');
}
function compactAll(): void {
  at(TODAY);
  allDocs().cfg = { t: 1, data: compactHistory(cfg(), ledgerJudge(TODAY), { from: MON, today: TODAY, target: 0 }) };
  expect(historyOf(cfg())?.changes ?? []).toEqual([]);
  expect(isFrozen(X2)).toBe(true);
}
function saveAndLoad(): void {
  const saved = JSON.parse(JSON.stringify(cfg())) as DatedCfg;
  allDocs().cfg = { t: 1, data: { ...cleanCfg(saved), history: cleanHistory(saved.history) } as Cfg };
}
/** What the frozen days show and count for their study. */
function read(): unknown {
  at(TODAY);
  const weeks = [wkStart(X), wkStart(addD(X, 7))];
  return {
    history: [X, X1, X2].map((d) => activityOn(d, TODAY).map((x) => x.title)),
    byPlan: [X, X1, X2].map(studyByPlan),
    plans: [
      planOfTick(X, 's', { m: 40, k: 'study', l: 'Study' }),
      planOfExtra(X1, (days[X1]?.extra ?? [])[0] as never),
      planOfExtra(X2, (days[X2]?.extra ?? [])[0] as never),
    ],
    hours: [hoursByWeek(weeks, 'sp', TODAY), hoursByWeek(weeks, 'p1', TODAY)],
  };
}

describe('frozen days keep the plan their study counted for, and its name (30 Dec)', () => {
  it('Plan B removed, compacted away, saved and loaded: History still says “Study · Plan B”', () => {
    plan();
    removeB();
    const before = read();
    expect((before as { history: string[][] }).history).toEqual([
      ['Study · Plan B'],
      ['Study · Plan B'],
      ['Study · Plan B'],
    ]);
    expect((before as { plans: string[] }).plans).toEqual(['sp', 'sp', 'sp']);
    compactAll();
    expect(read()).toEqual(before);
    saveAndLoad();
    expect(read()).toEqual(before);
  });

  it('the ledger keeps them small: an entry only where they change', () => {
    plan();
    removeB();
    compactAll();
    const s = ledgerOf(cfg())?.study;
    expect(s?.names).toEqual({
      p1: [[MON, 'Plan A']],
      sp: [
        [MON, 'Plan B'],
        [CHANGED, ''],
      ],
    });
    expect(s?.first).toEqual([[MON, 'p1']]);
    expect(s?.blocks['1']?.s?.[0]).toEqual([MON, 'sp']);
  });

  it('a frozen day names a plan from the ledger only, never from the plan as it is (review, 30 Dec)', () => {
    useDocs({}, (c) => {
      c.settings = withStudyPlans(c.settings, [A, B], MON);
      (c as DatedCfg).history = {
        v: 1,
        changes: [],
        ledger: { from: MON, until: addD(MON, 7), days: {}, targets: {}, weeks: {} },
      };
    });
    at(TODAY);
    expect(isFrozen(MON)).toBe(true);
    expect(studyPlanName('p1', MON)).toBeUndefined();
    expect(studyPlanName('p1', addD(MON, 7))).toBe('Plan A');
  });

  it('the start moved earlier: a Tuesday block’s plan gets no entry on the Monday it joins at (review, 30 Dec)', () => {
    useDocs({}, (c) => {
      c.settings.track = { ...c.settings.track, study: true };
      c.settings = withStudyPlans(c.settings, [A, B], MON);
      c.schedule[2] = [{ id: 't2', s: '19:00', e: '20:00', label: 'Study', kind: 'study', p: 'sp' }];
    });
    at(addD(MON, 3));
    dated(() => {
      cfg().settings.protein = 99;
    });
    save('cfg');
    at(addD(MON, 20));
    allDocs().cfg = {
      t: 1,
      data: compactHistory(cfg(), ledgerJudge(addD(MON, 20)), { from: MON, today: addD(MON, 20), target: 0 }),
    };
    cfg().settings.start = addD(MON, -14);
    save('cfg');
    // Another change, so the second compaction has one to drop.
    at(addD(MON, 21));
    dated(() => {
      cfg().settings.protein = 100;
    });
    save('cfg');
    at(addD(MON, 35));
    allDocs().cfg = {
      t: 1,
      data: compactHistory(cfg(), ledgerJudge(addD(MON, 35)), {
        from: addD(MON, -14),
        today: addD(MON, 35),
        target: 0,
      }),
    };
    expect(ledgerOf(cfg())?.from).toBe(addD(MON, -14));
    expect(ledgerOf(cfg())?.study?.blocks['2']?.t2).toEqual([[addD(MON, -13), 'sp']]);
  });

  it('a stored ledger keeps them, cleaned: junk goes, dates in order and in its span', () => {
    const h = cleanHistory({
      v: 1,
      changes: [],
      ledger: {
        from: MON,
        until: addD(MON, 14),
        days: {},
        targets: {},
        weeks: {},
        study: {
          names: {
            p1: [
              [MON, 'Plan A'],
              [addD(MON, 3), ''],
              [addD(MON, 2), 'out of order'],
              [addD(MON, 30), 'out of span'],
            ],
            'not an id': [[MON, 'x']],
            sp: [[MON, '']],
            q: [[MON, 7]],
          },
          first: [
            [MON, 'p1'],
            [addD(MON, 1), 'bad id!'],
          ],
          blocks: { '1': { s: [[MON, 'sp']], 'bad id!': [[MON, 'sp']] }, '9': { s: [[MON, 'sp']] } },
        },
      },
    }) as { ledger: { study: unknown } };
    expect(h.ledger.study).toEqual({
      names: {
        p1: [
          [MON, 'Plan A'],
          [addD(MON, 3), ''],
        ],
      },
      first: [[MON, 'p1']],
      blocks: { '1': { s: [[MON, 'sp']] } },
    });
  });
});
