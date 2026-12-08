// One Today: wake, work and bed are time markers, not ticks; the day is one timeline with meals and habits at their
// times; the timeline counts exactly what the ring counts; and the Study tab follows the study switch.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { _setDocsForTest } from '../src/app/lib/docs.ts';
import { defaultCfg } from '../src/shared/model/defaults.ts';
import { cleanBody, cleanCfg } from '../src/shared/model/validate.ts';
import { dayCounts, tabShown } from '../src/app/lib/plan.ts';
import { countable, examCountdown, SLOT_TIME, timeline } from '../src/app/lib/today.ts';
import { buildPlan, defaultAnswers } from '../src/app/lib/setup.ts';
import type { Cfg, Day, Track } from '../src/shared/model/types.ts';

const MON = '2026-11-16'; // Monday: wake, work, gym, study and bed in the starter plan; a weigh-in day
const ALL: Track = { train: true, study: true, habits: true, food: 'meals', weight: true, body: true, kcal: true };
function setup(days: Record<string, Day> = {}, tweak: (c: Cfg) => void = () => {}) {
  const c = defaultCfg();
  c.settings.start = MON;
  tweak(c);
  const months: Record<string, { t: number; data: Record<string, Day> }> = {};
  for (const [d, v] of Object.entries(days)) (months[`m-${d.slice(0, 7)}`] ??= { t: 1, data: {} }).data[d] = v;
  _setDocsForTest({ cfg: { t: 1, data: c }, body: { t: 1, data: cleanBody({}) }, ...months });
}
const meal = { id: 'x', n: 'Oats', kcal: 300, p: 20, done: true };

describe('wake and bed are markers', () => {
  it('are notes in new plans, so they never need ticking', () => {
    for (const c of [defaultCfg(), buildPlan(defaultAnswers())]) {
      const all = Object.values(c.schedule).flat();
      for (const l of ['Wake up', 'Go to bed']) {
        const b = all.filter((x) => x.label === l);
        expect(b.length, l).toBeGreaterThan(0);
        expect(new Set(b.map((x) => x.kind)), l).toEqual(new Set(['note']));
      }
    }
  });
  it('are changed once in older plans, and a choice made after that is kept', () => {
    const old = defaultCfg() as unknown as {
      v: number;
      schedule: Record<number, { label: string; kind: string; e: string }[]>;
    };
    old.v = 3;
    for (const b of Object.values(old.schedule).flat())
      if (b.label === 'Wake up' || b.label === 'Go to bed') b.kind = 'routine';
    const day1 = old.schedule[1] ?? [];
    day1.push({ label: 'Wake up', kind: 'routine', e: '07:30' } as never); // a timed one is the person's own block
    const c = cleanCfg(old);
    expect(c.v).toBe(4);
    const m = (c.schedule[1] ?? []).filter((x) => x.label === 'Wake up');
    expect(m.map((x) => x.kind)).toEqual(['note', 'routine']);
    // Already version 4: a wake block the person made tickable stays tickable.
    const again = structuredClone(c);
    const w = (again.schedule[1] ?? []).find((x) => x.label === 'Wake up');
    if (w) w.kind = 'routine';
    expect((cleanCfg(again).schedule[1] ?? []).find((x) => x.label === 'Wake up')?.kind).toBe('routine');
  });
});

describe('the timeline', () => {
  it('puts everything in time order, meals and the weigh-in included, with untimed habits at the end', () => {
    setup();
    const t = timeline(MON);
    const times = t.filter((x) => x.t).map((x) => x.t);
    expect(times).toEqual([...times].sort());
    const kinds = t.map((x) => x.k);
    expect(kinds.filter((k) => k === 'meal')).toHaveLength(4);
    expect(t.find((x) => x.k === 'meal' && x.slot === 'lunch')?.t).toBe(SLOT_TIME.lunch);
    // The weigh-in sits straight after waking up.
    const wake = t.findIndex((x) => x.k === 'marker' && x.label === 'Wake up');
    expect(t[wake + 1]).toMatchObject({ k: 'habit', key: 'weigh' });
    // Habits with no time come last.
    const firstUntimed = t.findIndex((x) => !x.t);
    expect(t.slice(firstUntimed).every((x) => !x.t)).toBe(true);
    expect(t.slice(firstUntimed).map((x) => (x.k === 'habit' ? x.key : x.k))).toEqual(['steps', 'brisk']);
  });
  it('counts exactly what the ring counts', () => {
    const ex = (id: string, kind: string, done = false) => ({ id, label: id, kind, mins: 30, s: '', e: '', done });
    const opt = (c: Cfg) => {
      (c.schedule[1] ?? []).push({ id: 'o1', s: '13:00', e: '13:30', label: 'Walk at lunch', kind: 'optional' });
    };
    const cases: [Record<string, Day>, (c: Cfg) => void][] = [
      [{}, () => {}],
      [{ [MON]: { meals: { breakfast: meal }, brisk: 20 } }, () => {}],
      // Extras of every kind, done and not; a skipped block; a done optional block.
      [
        {
          [MON]: {
            extra: [
              ex('e1', 'routine'),
              ex('e2', 'study', true),
              ex('e3', 'optional'),
              ex('e4', 'optional', true),
              ex('e5', 'note'),
            ],
            skip: { fxstudy: { to: '' } },
            t: { o1: { k: 'optional', m: 30, l: 'Walk at lunch' } },
          } as Day,
        },
        opt,
      ],
      [
        { [MON]: { mfp: { kcal: 1, p: null, c: null, f: null, fi: null } } },
        (c) => {
          c.settings.track.food = 'mfp';
        },
      ],
      [{ [MON]: { off: 'Holiday', meals: { lunch: meal }, brisk: 10 } }, opt],
    ];
    for (const [days, tweak] of cases) {
      setup(days, tweak);
      const items = timeline(MON).filter(countable),
        c = dayCounts(MON);
      expect(items.length).toBe(c.total);
      expect(items.filter((x) => 'done' in x && x.done).length).toBe(c.done);
    }
  });
  it('follows what is tracked', () => {
    const tr = (t: Partial<Track>) => (c: Cfg) => {
      c.settings.track = { ...ALL, weight: t.habits ?? true, ...t };
    };
    setup({}, tr({ food: 'off', habits: false, train: false }));
    expect(timeline(MON).some((x) => x.k === 'meal' || x.k === 'habit' || x.k === 'mfp')).toBe(false);
    expect(timeline(MON).some((x) => x.k === 'block' && x.b.kind === 'gym')).toBe(false);
    setup({}, tr({ food: 'mfp' }));
    expect(timeline(MON).filter((x) => x.k === 'mfp')).toHaveLength(1);
    expect(timeline(MON).some((x) => x.k === 'meal')).toBe(false);
  });
  it('shows "nice to do" items so they can be ticked, but counts them only once done', () => {
    setup(
      {
        [MON]: {
          extra: [
            { id: 'x1', label: 'Stretch', kind: 'optional', mins: 0, s: '', e: '' },
            { id: 'x2', label: 'Call mum', kind: 'note', mins: 0, s: '18:00', e: '' },
          ],
        },
      },
      (c) => {
        (c.schedule[1] ?? []).push({ id: 'o1', s: '13:00', e: '13:30', label: 'Walk at lunch', kind: 'optional' });
      },
    );
    const t = timeline(MON);
    const walk = t.find((x) => x.k === 'block' && x.b.id === 'o1'),
      stretch = t.find((x) => x.k === 'extra' && x.x.id === 'x1'),
      call = t.find((x) => x.k === 'marker' && x.label === 'Call mum');
    expect(walk).toMatchObject({ done: false, opt: true });
    expect(stretch).toMatchObject({ done: false, opt: true });
    expect(call).toMatchObject({ extra: true });
    for (const x of [walk, stretch, call]) expect(x && countable(x)).toBe(false);
  });
  it('has no tickable items on a day off, only the meals that were had', () => {
    setup({ [MON]: { off: 'Sick day', meals: { lunch: meal } } });
    const items = timeline(MON).filter(countable);
    expect(items.map((x) => x.k)).toEqual(['meal']);
  });
});

describe('the Study tab', () => {
  it('shows only while study is tracked', () => {
    setup();
    expect(tabShown('study')).toBe(true);
    setup({}, (c) => {
      c.settings.track.study = false;
    });
    expect(tabShown('study')).toBe(false);
  });
  afterEach(() => vi.useRealTimers());
  it('counts the days to the exam, and stops once it has passed', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-16T12:00:00'));
    setup({}, (c) => {
      c.settings.exam = '2026-12-27';
      c.settings.examName = 'SQE1';
    });
    expect(examCountdown()).toEqual({ days: 41, name: 'SQE1', date: '2026-12-27' });
    setup({}, (c) => {
      c.settings.exam = '2026-11-16';
    });
    expect(examCountdown()).toEqual({ days: 0, name: '', date: '2026-11-16' });
    setup({}, (c) => {
      c.settings.exam = '2026-11-01';
    });
    expect(examCountdown()).toBeNull();
    setup();
    expect(examCountdown()).toBeNull();
  });
});
