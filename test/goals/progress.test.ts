// Progress: the 7-day weight average, change since week 1, days on plan, lift trends and the one-line summary.
import { describe, expect, it } from 'vitest';
import { _setDocsForTest } from '../../src/app/lib/docs.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { daysOnPlan, liftTrends, rolling7, sinceFirst, summary } from '../../src/app/lib/progress.ts';
import { placeLabels } from '../../src/app/components/chartLabels.ts';
import { cleanBody } from '../../src/shared/model/validate.ts';
import { addD } from '../../src/shared/model/dates.ts';
import type { Cfg, Day, Meas } from '../../src/shared/model/types.ts';

function setup(days: Record<string, Day> = {}, meas: Meas[] = [], tweak: (c: Cfg) => void = () => {}) {
  const c = defaultCfg();
  c.settings.start = '2026-11-02';
  c.settings.track.body = true; // these tests use measurements, which new plans have off
  tweak(c);
  const months: Record<string, { t: number; data: Record<string, Day> }> = {};
  for (const [d, v] of Object.entries(days)) (months[`m-${d.slice(0, 7)}`] ??= { t: 1, data: {} }).data[d] = v;
  _setDocsForTest({ cfg: { t: 1, data: c }, body: { t: 1, data: cleanBody({ meas }) }, ...months });
}

describe('weight, 7-day average', () => {
  it('averages each weigh-in with the others from the 7 days up to it', () => {
    setup({ '2026-12-01': { w: 68 }, '2026-12-03': { w: 67 }, '2026-12-07': { w: 66 } });
    expect(rolling7('2026-12-01', '2026-12-07')).toEqual([
      { x: 0, y: 68 },
      { x: 2, y: 67.5 },
      { x: 6, y: 67 },
    ]);
  });
  it('looks back before the range for the average, and leaves out a gap of more than a week', () => {
    setup({ '2026-11-20': { w: 70 }, '2026-11-29': { w: 68 }, '2026-12-01': { w: 67 } });
    // 1 Dec averages 29 Nov and 1 Dec (20 Nov is more than 7 days back).
    expect(rolling7('2026-12-01', '2026-12-07')).toEqual([{ x: 0, y: 67.5 }]);
  });
  it('is a single point for a single weigh-in, and empty with none', () => {
    setup({ '2026-12-03': { w: 67.4 } });
    expect(rolling7('2026-12-01', '2026-12-07')).toEqual([{ x: 2, y: 67.4 }]);
    setup();
    expect(rolling7('2026-12-01', '2026-12-07')).toEqual([]);
  });
});

describe('waist and hips since week 1', () => {
  const meas: Meas[] = [
    { d: '2026-11-02', waist: 80, hips: 100 },
    { d: '2026-11-16', waist: 79.4, hips: 100.2 },
    { d: '2026-12-01', waist: 78.8, hips: 100.5 },
  ];
  it('gives each measurement as the change from the first one ever, in the range', () => {
    setup({}, meas);
    const s = sinceFirst('2026-11-10', '2026-12-07');
    expect(s.waist.map((p) => p.y)).toEqual([-0.6, -1.2]);
    expect(s.hips.map((p) => p.y)).toEqual([0.2, 0.5]);
  });
  it('gives the waist to hip ratio now and at the start', () => {
    setup({}, meas);
    expect(sinceFirst('2026-11-10', '2026-12-07').ratio).toEqual({ now: 0.78, was: 0.8 });
  });
  it('has no ratio without both measurements on one day', () => {
    setup({}, [{ d: '2026-11-02', waist: 80, hips: null }]);
    expect(sinceFirst('2026-11-01', '2026-12-07').ratio).toBeNull();
  });
});

describe('days on plan', () => {
  it('lists every day in the range, leaves out days before the plan started, and counts today once on plan', () => {
    setup({ '2026-11-02': { off: 'Holiday' }, '2026-11-03': {} }, [], (c) => {
      c.settings.start = '2026-11-02';
    });
    const r = daysOnPlan('2026-11-01', '2026-11-04');
    expect(r.days.map((x) => x.state)).toEqual(['before', 'on', 'missed', 'today']);
    expect(r).toMatchObject({ on: 1, of: 2 });
  });
});

describe('lift trends', () => {
  it('gives each lift in the range its best set, its change and its recent tops', () => {
    const g = (sets: Record<string, { w: number; r: number }[]>): Day => ({
      gym: { choice: 'upper', done: true, sets },
    });
    setup({
      '2026-11-09': g({ latpull: [{ w: 25, r: 10 }] }),
      '2026-11-16': g({ latpull: [{ w: 27.5, r: 8 }], plank: [{ w: 0, r: 30 }] }),
      '2026-11-23': g({ latpull: [{ w: 30, r: 10 }] }),
    });
    expect(liftTrends('2026-11-01', '2026-12-07')).toEqual([
      { id: 'latpull', name: 'Lat pulldown', best: '30 kg × 10', up: '+5 kg', pts: [25, 27.5, 30] },
      { id: 'plank', name: 'Plank', best: '30 s', up: null, pts: [30] },
    ]);
  });
});

describe('the one-line summary', () => {
  it('says what moved, in plain words', () => {
    setup({ '2026-11-10': { w: 68.4 }, '2026-12-01': { w: 67.5 } }, [
      { d: '2026-11-10', waist: 80, hips: 100 },
      { d: '2026-12-01', waist: 78.8, hips: 100.5 },
    ]);
    expect(summary('2026-11-09', '2026-12-07')).toBe('Waist down 1.2 cm, hips up 0.5 cm and weight down 0.9 kg.');
  });
  it('says so when there is nothing to compare yet', () => {
    setup();
    expect(summary('2026-11-09', '2026-12-07')).toBeNull();
  });
});

describe('more cases', () => {
  it('counts a weigh-in 6 days back in the average, but not one 7 days back', () => {
    setup({ '2026-11-25': { w: 70 }, '2026-11-26': { w: 68 }, '2026-12-02': { w: 66 } });
    expect(rolling7('2026-12-02', '2026-12-02')).toEqual([{ x: 0, y: 67 }]);
  });
  it('skips weigh-ins of 0', () => {
    setup({ '2026-12-01': { w: 0 }, '2026-12-02': { w: 66 } });
    expect(rolling7('2026-12-01', '2026-12-02')).toEqual([{ x: 1, y: 66 }]);
  });
  it('marks today on plan once it is, and a day with nothing planned as such', () => {
    const mealsOnly = (c: Cfg) => {
      for (const k of [0, 1, 2, 3, 4, 5, 6]) c.schedule[k] = [];
      c.habits = [];
      c.settings.show = { ...c.settings.show, brisk: false, weigh: false };
    };
    const had: Day = {
      meals: Object.fromEntries(
        (['breakfast', 'lunch', 'dinner', 'snack'] as const).map((sl) => [
          sl,
          { id: sl, n: sl, kcal: 1, p: 1, done: true },
        ]),
      ),
    };
    setup({ '2026-11-04': had }, [], mealsOnly);
    const r = daysOnPlan('2026-11-03', '2026-11-04');
    expect(r.days.map((x) => x.state)).toEqual(['missed', 'on']);
    expect(r).toMatchObject({ on: 1, of: 2 });
  });
  it('gives a timed hold its change in seconds, a bodyweight lift with no change, and a real minus sign', () => {
    const g = (sets: Record<string, { w?: number; r: number }[]>): Day => ({
      gym: { choice: 'upper', done: true, sets },
    });
    setup({
      '2026-11-09': g({ plank: [{ r: 30 }], latpull: [{ w: 30, r: 10 }] }),
      '2026-11-16': g({ plank: [{ r: 45 }], latpull: [{ w: 27.5, r: 10 }] }),
    });
    const t = liftTrends('2026-11-01', '2026-12-07');
    expect(t.find((x) => x.id === 'plank')?.up).toBe('+15 s');
    expect(t.find((x) => x.id === 'latpull')?.up).toBe('−2.5 kg');
    setup({ '2026-11-09': g({ plank: [{ r: 30 }] }), '2026-11-16': g({ plank: [{ r: 30 }] }) });
    expect(liftTrends('2026-11-01', '2026-12-07')[0]?.up).toBe('No change');
  });
  it('leaves out lifts no longer in any workout', () => {
    setup({ '2026-11-09': { gym: { choice: 'upper', done: true, sets: { xk3j9a2: [{ w: 10, r: 10 }] } } } });
    expect(liftTrends('2026-11-01', '2026-12-07')).toEqual([]);
  });
  it('writes one or two parts, and skips anything that did not change', () => {
    setup({}, [
      { d: '2026-11-10', waist: 80, hips: 100 },
      { d: '2026-12-01', waist: 78.8, hips: 100 },
    ]);
    expect(summary('2026-11-09', '2026-12-07')).toBe('Waist down 1.2 cm.');
    setup({ '2026-11-10': { w: 68.4 }, '2026-12-01': { w: 67.5 } }, [
      { d: '2026-11-10', waist: 80, hips: 100 },
      { d: '2026-12-01', waist: 80, hips: 100.5 },
    ]);
    expect(summary('2026-11-09', '2026-12-07')).toBe('Hips up 0.5 cm and weight down 0.9 kg.');
  });
});

describe('labels at the end of chart lines', () => {
  it('leaves labels apart as they are', () => {
    expect(placeLabels([20, 80], 14)).toEqual([20, 80]);
  });
  it('pushes labels that would overlap apart, keeping their order', () => {
    expect(placeLabels([50, 50], 14)).toEqual([43, 57]);
    expect(placeLabels([50, 45], 14)).toEqual([54.5, 40.5]);
  });
});

describe('labels stay inside the chart', () => {
  it('keeps labels between the top and bottom of the plot', () => {
    expect(placeLabels([170], 14, 9, 160)).toEqual([160]);
    expect(placeLabels([2], 14, 9, 160)).toEqual([9]);
    expect(placeLabels([158, 165], 14, 9, 160)).toEqual([146, 160]);
  });
});

describe('the 7-day average matches its definition exactly', () => {
  it('gives the same numbers as averaging each window afresh, over a long made-up history', () => {
    const days: Record<string, Day> = {};
    let seed = 7;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    let d = '2026-01-05';
    for (let i = 0; i < 300; i++) {
      d = addD(d, 1 + Math.floor(rnd() * 3));
      days[d] = { w: Math.round((60 + rnd() * 40) * 10) / 10 };
    }
    setup(days);
    const ins = Object.keys(days).sort();
    const naive = ins
      .filter((x) => x >= '2026-01-05')
      .map((x) => {
        const win = ins.filter((y) => y <= x && y >= addD(x, -6)).map((y) => days[y]?.w ?? 0);
        return Math.round((win.reduce((a, b) => a + b, 0) / win.length) * 10) / 10;
      });
    expect(rolling7('2026-01-05', d).map((p) => p.y)).toEqual(naive);
  });
});
