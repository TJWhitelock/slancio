// Review fixes for C8–C11 (independent review of chunk 3, 19 Dec). Made-up data only.
import fc from 'fast-check';
import { beforeEach, describe, expect, it } from 'vitest';
import * as F from '../../src/app/lib/flow.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import {
  type CardioExtra,
  type CardioSession,
  clashes,
  cleanUsual,
  defaultCardio,
  totalsBy,
  weekPlan,
} from '../../src/shared/model/cardio.ts';
import { firstSession, inSessionOrder, moveFor, placeGym, swapFor } from '../../src/shared/model/gymdays.ts';
import { MON, useDocs } from '../fixtures.ts';

const suggest = (p: Partial<F.ExDraft> = {}): F.ExDraft => ({
  ...F.exDraft(),
  cardio: 'yes',
  cardioWay: 'suggest',
  cardioSet: 'no',
  cardioActs: ['run'],
  cardioRun: '30',
  cardioRunFor: '3to12',
  cardioPer: 3,
  ...p,
});
const match: CardioExtra = { id: 'e1', act: 'other', name: 'Football', type: 'tempo', days: [0] };

describe('1. the long run is never shorter than the usual one, by time or distance', () => {
  beforeEach(() => useDocs());
  it('a usual 10 km run: the long run is at least 10 km (no long distance set before)', () => {
    const p = F.cardioFromDraft(suggest({ cardioUsual: { run: { km: 10 } } }), defaultCardio(MON), MON);
    expect(p.longKm ?? 0).toBeGreaterThanOrEqual(10);
    const long = weekPlan({ plan: p, date: MON }).sessions.find((s) => s.type === 'long');
    expect(long?.km ?? 0).toBeGreaterThanOrEqual(10);
  });
  it('the week never has a long run shorter than the usual one, even with no long distance in the plan', () => {
    const p = { ...defaultCardio(MON), perWeek: 3, usual: { run: { km: 10 } } },
      w = weekPlan({ plan: p, date: MON });
    expect(w.sessions.find((s) => s.type === 'long')?.km ?? 0).toBeGreaterThanOrEqual(10);
  });
  it('by time too: a usual hour, a long run of an hour or more', () => {
    const p = F.cardioFromDraft(suggest({ cardioUsual: { run: { mins: 60 } } }), defaultCardio(MON), MON),
      long = weekPlan({ plan: p, date: MON }).sessions.find((s) => s.type === 'long');
    expect(long?.mins ?? 0).toBeGreaterThanOrEqual(60);
  });
});

describe('2 and 6: Days you can train', () => {
  beforeEach(() => useDocs());
  it('the last day on can’t be turned off', () => {
    const r = F.toggleTrainDay(suggest({ cardioDays: [6] }), 6);
    expect(r).toEqual({ msg: 'At least one day stays on.' });
  });
  it('a day a fixed session holds stays on, and says why when pressed', () => {
    const long: CardioSession = { id: 'c1', day: 6, act: 'run', type: 'long', km: 10 };
    expect(F.toggleTrainDay(suggest({ cardioList: [long] }), 6)).toEqual({
      msg: 'Saturday stays on: your long run.',
    });
  });
  it('any other day turns off and back on; all seven is none', () => {
    const off = F.toggleTrainDay(suggest(), 3);
    expect('d' in off && off.d.cardioDays).toEqual([0, 1, 2, 4, 5, 6]);
    const on = 'd' in off ? F.toggleTrainDay(off.d, 3) : off;
    expect('d' in on && on.d.cardioDays).toBeNull();
  });
  it('capped counts the days an Other takes', () => {
    const n = F.suggestNotes(
      suggest({ cardioDays: [0, 6], cardioPer: 2, cardioExtra: [match], cardioUsual: { run: { mins: 30 } } }),
    );
    expect(n.capped).toBe('1 day is free, so 1 session is suggested');
  });
});

describe('3. clashes() with a hard Other', () => {
  const plan = (o = {}) => ({ ...defaultCardio(MON), fixed: [] as CardioSession[], extra: [match], ...o });
  it('legs the same day and the day before; each Other once', () => {
    expect(clashes(plan(), [{ day: 0 }]).map((c) => [c.kind, c.id])).toEqual([['legs-same-day', 'e1']]);
    expect(clashes(plan(), [{ day: 6 }]).map((c) => [c.kind, c.id])).toEqual([['after-legs', 'e1']]);
    const both = clashes(plan({ extra: [{ ...match, days: [0, 3] }] }), [{ day: 1 }, { day: 4 }]);
    expect(both.map((c) => c.id)).toEqual(['e1']);
    for (const c of both) expect([c.moveTo, c.canEase]).toEqual([null, false]);
  });
  it('next to a fixed hard session, the fixed one is the one to change', () => {
    const iv: CardioSession = { id: 'c1', day: 1, act: 'run', type: 'intervals', fmt: 'i4x4' };
    expect(clashes(plan({ fixed: [iv] })).map((c) => [c.kind, c.id, c.otherId])).toEqual([
      ['back-to-back', 'c1', 'e1'],
    ]);
  });
});

describe('4. miles: a usual distance reopens as the same chip', () => {
  beforeEach(() => useDocs());
  it('2 mi round-trips through cleanUsual to one chip', () => {
    cfg().settings.units = { ...(cfg().settings.units ?? {}), d: 'mi' } as never;
    const two = F.usualChoices('run').find((c) => c.l === '2 mi');
    expect(two).toBeTruthy();
    const kept = cleanUsual({ run: F.usualFrom(two?.v ?? '') })?.run;
    const again = F.usualChoices('run', kept);
    expect(F.usualValue(kept)).toBe(two?.v);
    expect(again.filter((c) => c.l === '2 mi')).toHaveLength(1);
    expect(again).toHaveLength(F.usualChoices('run').length);
  });
});

describe('5. totals: Others by name and classes by kind, never added together', () => {
  it('one line each', () => {
    const t = totalsBy([
      { act: 'other', name: 'Football', mins: 60 },
      { act: 'other', name: 'Tennis', mins: 45 },
      { act: 'other', name: 'Football', mins: 30 },
      { act: 'class', cls: 'spin', mins: 45 },
      { act: 'class', cls: 'yoga', mins: 60 },
    ] as never);
    expect(t.map((x) => [x.act, x.mins])).toEqual([
      ['other', 90],
      ['other', 45],
      ['class', 45],
      ['class', 60],
    ]);
  });
});

describe('6. low', () => {
  beforeEach(() => useDocs());
  it('no usual run asked while on the run/walk start', () => {
    expect(F.exProblem(suggest({ cardioRun: '5', cardioRunFor: null }))).toBeNull();
    expect(F.exProblem(suggest())).toBe('Choose how long a run usually is');
  });
  it('property: each workout lands on its own date (the workouts float in turn round the calendar)', () => {
    const key = fc.record({ day: fc.integer({ min: 0, max: 6 }), long: fc.boolean(), name: fc.constant('x') });
    /** The session each weekday gets in the first week, starting on `start`, as the floating rotation gives it. */
    const onDates = (days: readonly number[], start: number): Map<number, number> => {
      const out = new Map<number, number>();
      let k = firstSession(days, days.length, start);
      for (let i = 0; i < 7; i++) {
        const d = (start + i) % 7;
        if (days.includes(d)) out.set(d, k++ % days.length);
      }
      return out;
    };
    const lands = (days: readonly number[]): void => {
      for (let start = 0; start < 7; start++) {
        const got = onDates(days, start);
        days.forEach((d, i) => {
          expect(got.get(d)).toBe(i);
        });
      }
    };
    fc.assert(
      fc.property(
        fc.shuffledSubarray([0, 1, 2, 3, 4, 5, 6], { minLength: 1, maxLength: 6 }),
        fc.array(fc.boolean(), { minLength: 6, maxLength: 6 }),
        fc.array(key, { maxLength: 3 }),
        fc.boolean(),
        fc.boolean(),
        (picked, flags, keys, chosen, afterHard) => {
          const days = inSessionOrder(picked, picked),
            legs = flags.slice(0, days.length);
          lands(placeGym(legs, days, keys, chosen, afterHard).days);
          const s = swapFor(legs, days, keys, days[0] ?? 0, afterHard);
          if (s) lands(s);
          const from = days.at(-1) ?? 0,
            to = moveFor(legs, days, keys, from, from, [], afterHard);
          if (to != null) lands(days.map((d) => (d === from ? to : d)));
        },
      ),
    );
    // Monday's workout moved to Sunday: still in turn, Sunday first.
    lands([0, 3, 5]);
  });
});

describe('6. low, on screen', () => {
  it('a suggested week’s Add a session lists Walk and Other (their own sheet); TrainDays says why a chip stays', async () => {
    const { readFileSync } = await import('node:fs');
    const src = (p: string) => readFileSync(new URL(`../../src/${p}`, import.meta.url), 'utf8');
    expect(src('app/components/sheets/cardio.tsx')).toMatch(
      /isExtraAct\(a\) \? openSheet\(\{ k: 'cardioFixed', id: 'e' \}\) : setAct\(a\)/,
    );
    expect(src('app/views/setup/ExerciseStep.tsx')).toContain('F.toggleTrainDay(d, day)');
    expect(src('../e2e/setup3.spec.ts')).not.toContain('force: true');
  });
});
