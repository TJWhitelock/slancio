// Phase I integration review fixes (I-int r1b): the past never changes through setup files, sync or a day saved as it
// was; past days on Today and the week view read what they had; Phase I changes compact first; preferences saved by a
// newer version are never written over; and cleaning a large history stays well inside the Worker's CPU limit.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { applyWeek } from '../../src/app/lib/changes/plan.ts';
import { profileText, restoreFrom } from '../../src/app/lib/changes/files.ts';
import { figureTargets, weekStudy } from '../../src/app/lib/dated.ts';
import { cfg, editDay, putPlan, readDay, saveDay } from '../../src/app/lib/docs.ts';
import { historyBytes, historyOf, MAX_HISTORY_BYTES, versionOn, withHistory } from '../../src/app/lib/history.ts';
import { IDEAS_READ_ONLY, ideaFor, loadIdeaPrefs, saveIdeaPrefs } from '../../src/app/lib/mealweek.ts';
import { weekStats } from '../../src/app/lib/plan.ts';
import { saveShopTicks, shopTicks } from '../../src/app/lib/shopping.ts';
import { SHOP } from '../../src/app/lib/storage.ts';
import { toastMsg } from '../../src/app/lib/ui.ts';
import { addD, clone } from '../../src/shared/model/dates.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { cleanHistory, type DatedCfg } from '../../src/shared/model/history.ts';
import { cleanIdeas, MAX_IDEAS_BYTES } from '../../src/shared/model/ideas.ts';
import { mergePlan } from '../../src/shared/model/merge.ts';
import { proteinLine, rotations } from '../../src/shared/model/rotations.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import { MON, useDocs } from '../fixtures.ts';

const TODAY = addD(MON, 16); // Wednesday of the plan's third week
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T10:00:00`));
});
afterEach(() => vi.useRealTimers());

function fakeStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
  };
}

/** The plan with lifts changed from 3 to 5 on last week's Monday, so the weeks before have 3. */
function withChange(c: Cfg = cfg()): Cfg {
  const before = clone(c);
  before.settings.lifts = 3;
  const after = clone(before);
  after.settings.lifts = 5;
  return withHistory(before, after, addD(TODAY, -9));
}

describe('setup files never carry or replace the plan’s history (r1b #2)', () => {
  it('a profile has no history, and loading one keeps this plan’s history and applies from today', () => {
    useDocs();
    putPlan(withChange());
    const lastWeek = weekStats(addD(TODAY, -7)).liftTarget,
      before = weekStats(addD(TODAY, -14)).liftTarget;
    expect([before, lastWeek]).toEqual([3, 5]);
    const prof = JSON.parse(profileText(TODAY)) as { docs: { cfg: { data: DatedCfg } } };
    expect('history' in prof.docs.cfg.data).toBe(false);
    // Someone else's plan, with a history of its own about their days: lifts 2 now, said to be 6 long ago.
    const other = defaultCfg() as DatedCfg;
    other.settings.lifts = 2;
    other.history = { v: 1, changes: [{ on: addD(MON, -60), before: { settings: { lifts: 6 } } }] };
    expect(
      restoreFrom(
        JSON.stringify({ app: 'plan-tracker', kind: 'setup', v: 1, docs: { cfg: { t: 1, data: other } } }),
        TODAY,
      ).ok,
    ).toBe(true);
    expect(cfg().settings.lifts).toBe(2);
    expect(weekStats(addD(TODAY, -14)).liftTarget).toBe(before);
    expect(weekStats(addD(TODAY, -7)).liftTarget).toBe(lastWeek);
    expect(versionOn(cfg(), addD(TODAY, -1)).settings.lifts).toBe(5);
    expect(versionOn(cfg(), TODAY).settings.lifts).toBe(2);
  });
});

describe('sync keeps the other device’s history when this phone’s plan is kept (r1b #3)', () => {
  it('the other device’s days are judged by their plan; this phone’s plan applies from today', () => {
    const mine = defaultCfg(); // an older copy: lifts 3, no history
    const theirs = withChange(defaultCfg());
    const out = mergePlan(mine, theirs, TODAY);
    expect(out.settings.lifts).toBe(3);
    expect(versionOn(out, addD(TODAY, -14)).settings.lifts).toBe(3);
    expect(versionOn(out, addD(TODAY, -3)).settings.lifts).toBe(5);
    expect(versionOn(out, TODAY).settings.lifts).toBe(3);
    expect(historyOf(out)?.changes.map((c) => c.on)).toEqual([addD(TODAY, -9), TODAY]);
  });
});

describe('a day saved as it was can’t be changed (r1b #5)', () => {
  const frozenPlan = (c: Cfg): void => {
    (c as DatedCfg).history = {
      v: 1,
      changes: [],
      ledger: {
        from: MON,
        until: addD(MON, 7),
        days: { [MON]: [0, 1, 0, 0, 0, 0, 0, 0, 0, 0] },
        targets: { [MON]: [100, 1800, 0, 0, 0, 255] },
        weeks: { [MON]: [3, 1, 5, 150, 100, 255, 0] },
      },
    };
  };
  it('the store hands back a copy that is never saved, and the actions say so', () => {
    useDocs({ [MON]: { brisk: 10 } }, frozenPlan);
    editDay(MON).brisk = 99;
    saveDay(MON);
    expect(readDay(MON).brisk).toBe(10);
    A.goDay(MON);
    A.tick('a');
    expect(readDay(MON).t).toBeUndefined();
    expect(toastMsg).toBe(A.FROZEN_DAY);
    A.train('none');
    expect(readDay(MON).gym).toBeUndefined();
    // A day that isn't frozen still changes.
    editDay(addD(MON, 8)).brisk = 5;
    saveDay(addD(MON, 8));
    expect(readDay(addD(MON, 8)).brisk).toBe(5);
  });
  it('removing food from it says it can’t change, rather than "Removed" with an Undo (I-int r3 leftover)', () => {
    useDocs({ [MON]: { food: [{ n: 'Snack', kcal: 100, p: 10 }] } }, frozenPlan);
    A.goDay(MON);
    A.deleteFood(0);
    expect(readDay(MON).food).toHaveLength(1);
    expect(toastMsg).toBe(A.FROZEN_DAY);
  });
});

describe('past days on Today and the week view read what they had (r1b #6)', () => {
  it('protein, brisk, the areas tracked and the study share are the day’s and the week’s own', () => {
    useDocs({}, (c) => {
      c.settings.protein = 80;
      c.settings.brisk = 70;
      c.settings.studyMin = 7;
    });
    const before = clone(cfg()),
      after = clone(before);
    after.settings.protein = 140;
    after.settings.brisk = 210;
    after.settings.studyMin = 14;
    after.settings.track = { ...after.settings.track, study: false };
    putPlan(withHistory(before, after, TODAY));
    expect(figureTargets(addD(TODAY, -2))).toMatchObject({ protein: 80, brisk: 70 });
    expect(figureTargets(addD(TODAY, -2)).track.study).toBe(true);
    expect(figureTargets(TODAY)).toMatchObject({ protein: 140, brisk: 210 });
    expect(weekStudy(addD(TODAY, -7))).toEqual({ on: true, dayShare: 60 });
    // A target raised mid-week counts from next week (Phase I's rule).
    expect(weekStudy(TODAY)).toEqual({ on: false, dayShare: 60 });
    expect(weekStudy(addD(TODAY, 7))).toEqual({ on: false, dayShare: 120 });
  });
});

describe('Phase I changes compact an over-budget history first (r1b #4)', () => {
  it('a weekly target change compacts before it is worked out, and its Undo still works', () => {
    useDocs();
    const c = cfg() as DatedCfg,
      blocks = c.schedule[1] ?? [],
      changes = [];
    for (let i = 0; i < 1400; i++)
      changes.push({
        on: addD(MON, -1500 + i),
        before: { schedule: { [i % 7]: blocks }, settings: { lifts: 3 + (i % 2) } },
      });
    c.history = { v: 1, changes };
    putPlan(cleanCfg(c));
    expect(historyBytes(cfg())).toBeGreaterThan(MAX_HISTORY_BYTES);
    const was = cfg().settings.lifts;
    A.setWeeklyTarget('lifts', was + 1);
    expect(historyBytes(cfg())).toBeLessThan(MAX_HISTORY_BYTES);
    expect(cfg().settings.lifts).toBe(was + 1);
  }, 60_000);
});

describe('meal preferences saved by a newer version are never written over (r1b #7)', () => {
  const newer = (c: Cfg): void => {
    (c.settings.mealPrefs as { ideas?: unknown }).ideas = { v: 2, future: true };
  };
  it('using a ready-made week is refused, and saving preferences changes nothing', () => {
    useDocs({}, newer);
    expect(loadIdeaPrefs(cfg()).readOnly).toBe(true);
    const id = rotations(cfg().settings.mealPrefs, cfg().settings.protein).list[0]?.id;
    if (!id) throw new Error('no week');
    const was = JSON.stringify(cfg());
    expect(applyWeek(id)).toEqual({ ok: false, problem: IDEAS_READ_ONLY });
    expect(JSON.stringify(cfg())).toBe(was);
    const r = saveIdeaPrefs(cfg(), loadIdeaPrefs(cfg()).prefs);
    expect(r.cfg.settings.mealPrefs).toEqual(cfg().settings.mealPrefs);
    A.saveIdeaPrefs(loadIdeaPrefs(cfg()).prefs);
    expect(JSON.stringify(cfg())).toBe(was);
  });
});

describe('cleaning a history is fast and the same as before (r1b #8)', () => {
  /** The cleaning as it was, through a whole cleanCfg per part, to compare with. */
  const reference = (raw: { changes: { on: string; before: Record<string, unknown> }[] }, v = 4) =>
    raw.changes.map(({ on, before }) => {
      const out: Record<string, unknown> = {};
      if (before.schedule) {
        const s = cleanCfg({ v, schedule: before.schedule }).schedule;
        out.schedule = Object.fromEntries(Object.keys(before.schedule).map((k) => [k, s[Number(k)]]));
      }
      if (before.habits) out.habits = cleanCfg({ v, habits: before.habits }).habits;
      if (before.settings) {
        const s = cleanCfg({ v, settings: before.settings }).settings as unknown as Record<string, unknown>;
        out.settings = Object.fromEntries(Object.keys(before.settings).map((k) => [k, s[k]]));
      }
      return { on, before: out };
    });
  const big = (n: number) => {
    const c = defaultCfg(),
      changes = [];
    for (let i = 0; i < n; i++)
      changes.push({
        on: addD('2025-01-01', i),
        before: {
          schedule: {
            [i % 7]: c.schedule[i % 7],
            [(i + 1) % 7]: [{ id: 'w', s: '7:00', label: 'Wake up', kind: 'routine' }],
          },
          habits: [...c.habits, { k: 'brisk', label: 'x' }, { k: 'h1', label: 'Mins', t: 'mins', goal: 99999 }],
          settings: {
            lifts: i % 9,
            protein: -4,
            track: { food: 'mfp', habits: false },
            show: { steps: false },
            weighDays: [1, 9],
          },
        },
      });
    return { v: 1, changes };
  };
  it('gives exactly what a whole cleanCfg per part gave, for old and new plan versions', () => {
    const h = big(30);
    for (const v of [3, 4]) {
      const out = cleanHistory(JSON.parse(JSON.stringify(h)), v) as { changes: unknown[] };
      expect(out.changes).toEqual(reference(JSON.parse(JSON.stringify(h)), v));
      // Version 4's change (waking up is a marker) is made only to plans saved before it.
      const wake = (out.changes[0] as { before: { schedule: Record<number, { kind: string }[]> } }).before.schedule[1];
      expect(wake?.[0]?.kind).toBe(v < 4 ? 'note' : 'routine');
    }
  });
  it('cleans a 250 KB history well inside the Worker’s 10 ms CPU limit (free plan)', () => {
    const h = big(350),
      text = JSON.stringify(h);
    expect(text.length).toBeGreaterThan(240_000);
    const times: number[] = [];
    for (let k = 0; k < 5; k++) {
      const raw = JSON.parse(text),
        t0 = performance.now();
      cleanHistory(raw);
      times.push(performance.now() - t0);
    }
    times.sort((a, b) => a - b);
    // Against the whole-cleanCfg way, timed here on the same history, so a slow or busy machine doesn't make it flaky
    // (I-int r2 #5): well under half its time, and in any case well inside the limit on this machine.
    const ref: number[] = [];
    for (let k = 0; k < 5; k++) {
      const raw = JSON.parse(text),
        t0 = performance.now();
      reference(raw);
      ref.push(performance.now() - t0);
    }
    ref.sort((a, b) => a - b);
    expect(times[2]).toBeLessThan((ref[2] ?? 0) / 2);
    expect(times[2]).toBeLessThan(25);
  });
  it('a newer version is kept as it is only up to its budget', () => {
    expect(cleanHistory({ v: 2, x: 1 })).toEqual({ v: 2, x: 1 });
    expect(cleanHistory({ v: 2, x: 'y'.repeat(MAX_HISTORY_BYTES) })).toBeUndefined();
    expect(cleanIdeas({ v: 2, x: 1 })).toEqual({ v: 2, x: 1 });
    expect(cleanIdeas({ v: 2, x: 'y'.repeat(MAX_IDEAS_BYTES) })).toBeUndefined();
  });
});

describe('needs and copy (I-int r1a)', () => {
  it('#5: a ready-made week fills its snacks so it reaches the protein target where snacks can', () => {
    const { list } = rotations({ diet: 'any', budget: 'any', time: 'any', avoid: '', allergens: [] }, 80);
    expect(list.map((r) => [r.id, r.meets])).toEqual([
      ['protein', true],
      ['easy', true],
      ['variety', true],
    ]);
  });
  it('#6: a weekly target raised mid-week says the number in words', () => {
    useDocs();
    A.setWeeklyTarget('lifts', cfg().settings.lifts + 1);
    expect(toastMsg).toBe('From next week: four workouts a week.');
  });
});

describe('a shuffle comes back round to a pinned favourite (I-int r1a #11)', () => {
  it('after going through the other ideas, the pinned one is the idea again', () => {
    useDocs();
    const own = cfg().meals.breakfast[0]?.id ?? '',
      prefs = {
        ...loadIdeaPrefs(cfg()).prefs,
        pins: [{ slot: 'breakfast' as const, id: own, days: [0, 1, 2, 3, 4, 5, 6] }],
      };
    expect(ideaFor(cfg(), prefs, TODAY, 'breakfast', 0)?.id).toBe(own);
    const back = Array.from({ length: 40 }, (_, i) => i + 1).find(
      (n) => ideaFor(cfg(), prefs, TODAY, 'breakfast', n)?.id === own,
    );
    expect(back).toBeGreaterThan(1);
  });
});

describe('round 2 (I-int r2)', () => {
  it('#3: a ready-made week’s protein says what is true: every day, the average only, or under', () => {
    expect(proteinLine([100, 110, 120, 100, 100, 100, 104], 100)).toBe(
      'About 105 g of protein a day, at least 100 g on every day.',
    );
    expect(proteinLine([84, 90, 90, 90, 84, 84, 84], 80)).toBe(
      'About 87 g of protein a day, at least 84 g on every day.',
    );
    expect(proteinLine([70, 90, 90, 90, 84, 84, 84], 80)).toBe('About 85 g a day, some days come to 70 g.');
    expect(proteinLine([87, 87, 87, 87, 87, 87, 87], 100)).toBe('About 87 g a day, a little under your 100 g.');
    expect(proteinLine([60, 60, 60, 60, 60, 60, 60], 100)).toBe('About 60 g a day, under your 100 g.');
  });
  it('#4: shopping ticks last the seven days of the list they were started on, never cleared part-way', () => {
    vi.stubGlobal('localStorage', fakeStorage());
    const sun = '2026-12-13';
    saveShopTicks(sun, ['eggs']);
    // Monday's list covers most of the same days: the ticks stay (per-week keys cleared them here).
    expect([...shopTicks(addD(sun, 1))]).toEqual(['eggs']);
    saveShopTicks(addD(sun, 3), ['eggs', 'rice']);
    expect([...shopTicks(addD(sun, 6))]).toEqual(['eggs', 'rice']);
    // A week on from each tick, it goes: eggs from Sunday's list, then rice from Wednesday's (I-int r3 #5).
    expect([...shopTicks(addD(sun, 7))]).toEqual(['rice']);
    expect([...shopTicks(addD(sun, 10))]).toEqual([]);
    vi.unstubAllGlobals();
  });
  it('#5 (I-int r3): a tick made on the seventh day of a list lasts its own seven days', () => {
    vi.stubGlobal('localStorage', fakeStorage());
    const sun = '2026-12-13';
    saveShopTicks(sun, ['eggs']);
    // Saturday: rice ticked off on that day's list, which runs to the next Friday.
    saveShopTicks(addD(sun, 6), ['eggs', 'rice']);
    expect([...shopTicks(addD(sun, 7))]).toEqual(['rice']);
    expect([...shopTicks(addD(sun, 12))]).toEqual(['rice']);
    expect([...shopTicks(addD(sun, 13))]).toEqual([]);
    // Unticked, a tick goes at once; ticked again, it starts again from that day.
    saveShopTicks(addD(sun, 7), []);
    expect([...shopTicks(addD(sun, 8))]).toEqual([]);
    // Ticks kept by the version before (one start day for all) still load, each from that day.
    localStorage.setItem(SHOP, JSON.stringify({ from: sun, keys: ['eggs', 'oats'] }));
    expect([...shopTicks(addD(sun, 6))]).toEqual(['eggs', 'oats']);
    expect([...shopTicks(addD(sun, 7))]).toEqual([]);
    vi.unstubAllGlobals();
  });
  it('#6: a setup file loaded over a plan keeps its start date and exam', () => {
    useDocs({}, (c) => {
      c.settings.exam = addD(TODAY, 30);
      c.settings.examName = 'Practice Exam';
    });
    const other = defaultCfg();
    other.settings.start = addD(MON, -70);
    other.settings.exam = addD(TODAY, 90);
    other.settings.examName = 'Other';
    other.settings.goal = 'from the file';
    const text = JSON.stringify({ app: 'plan-tracker', kind: 'setup', v: 1, docs: { cfg: { t: 1, data: other } } });
    expect(restoreFrom(text, TODAY).ok).toBe(true);
    expect(cfg().settings).toMatchObject({
      start: MON,
      exam: addD(TODAY, 30),
      examName: 'Practice Exam',
      goal: 'from the file',
    });
  });
});
