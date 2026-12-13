// Phase 15, body and food by choice: weigh-ins are their own switch, body measurements and photos are opt-in (off for
// new plans), calories can be hidden, and quick protein adds and recent foods make logging food one tap.
import { describe, expect, it } from 'vitest';
import { _setDocsForTest, body } from '../../src/app/lib/docs.ts';
import { addD, today } from '../../src/shared/model/dates.ts';
import { summary } from '../../src/app/lib/progress.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { cleanBody, cleanCfg } from '../../src/shared/model/validate.ts';
import { dayCounts, ringParts, streak } from '../../src/app/lib/plan.ts';
import { timeline } from '../../src/app/lib/today.ts';
import { reminders, starterItems } from '../../src/app/lib/reminders.ts';
import { buildPlan, defaultAnswers } from '../../src/app/lib/setup.ts';
import { recentFoods } from '../../src/app/lib/eat.ts';
import type { Day, Track } from '../../src/shared/model/types.ts';

const MON = '2026-11-16'; // the starter plan weighs in on Mondays
const ALL: Track = { train: true, study: true, habits: true, food: 'meals', weight: true, body: true, kcal: true };
function setup(t: Partial<Track>, days: Record<string, Day> = {}) {
  const c = defaultCfg();
  c.settings.start = MON;
  c.settings.track = { ...ALL, ...t };
  const months: Record<string, { t: number; data: Record<string, Day> }> = {};
  for (const [d, v] of Object.entries(days)) (months[`m-${d.slice(0, 7)}`] ??= { t: 1, data: {} }).data[d] = v;
  _setDocsForTest({ cfg: { t: 1, data: c }, body: { t: 1, data: cleanBody({}) }, ...months });
}
const hasWeigh = (d: string): boolean => timeline(d).some((x) => x.k === 'habit' && x.key === 'weigh');

describe('the new switches', () => {
  it('new plans: weigh-ins on, body measurements and photos off, calories shown', () => {
    for (const c of [defaultCfg(), buildPlan(defaultAnswers())]) {
      expect(c.settings.track.weight).toBe(true);
      expect(c.settings.track.body).toBe(false);
      expect(c.settings.track.kcal).toBe(true);
    }
  });
  it('older plans keep what they had: body on, weigh-ins following habits, calories shown', () => {
    const c = defaultCfg() as unknown as { settings: { track: Record<string, unknown> } };
    c.settings.track = { train: true, study: true, habits: false, food: 'meals' };
    const t = cleanCfg(c).settings.track;
    expect(t).toEqual({
      train: true,
      study: true,
      habits: false,
      food: 'meals',
      weight: false,
      body: true,
      kcal: true,
    });
    c.settings.track = { train: true, study: true, habits: true, food: 'meals' };
    expect(cleanCfg(c).settings.track.weight).toBe(true);
  });
});

describe('weigh-ins on their own switch', () => {
  it('shows and counts the weigh-in with habits off, and leaves it out with weigh-ins off', () => {
    setup({ habits: false });
    expect(hasWeigh(MON)).toBe(true);
    expect(ringParts(dayCounts(MON)).move.total).toBe(1); // just the weigh-in
    setup({ weight: false });
    expect(hasWeigh(MON)).toBe(false);
    expect(starterItems().some((x) => /weigh-in/.test(x.l))).toBe(false);
    setup({ weight: true, habits: false });
    expect(starterItems().some((x) => /weigh-in/.test(x.l))).toBe(true);
  });
});

describe('body measurements and photos by choice', () => {
  it('only reminds about measurements and photos when they are switched on', () => {
    setup({ body: false });
    expect(reminders('2026-11-20', false).some((r) => r.k === 'meas' || r.k === 'photo')).toBe(false);
    setup({ body: true });
    expect(reminders('2026-11-20', false).some((r) => r.k === 'meas')).toBe(true);
  });
});

describe('recent foods', () => {
  it('lists the latest different things logged in the last two weeks, newest first, at most five', () => {
    const f = (n: string, p: number) => ({ n, kcal: p * 4, p });
    setup(
      {},
      {
        '2026-11-10': { food: [f('Old soup', 5)] } as Day,
        '2026-11-25': { food: [f('Yoghurt', 15), f('Shake', 25)] } as Day,
        '2026-11-26': { food: [f('Shake', 25), f('Wrap', 30), f('Bar', 20), f('Eggs', 18), f('Tuna', 28)] } as Day,
      },
    );
    expect(recentFoods('2026-11-27').map((x) => x.n)).toEqual(['Tuna', 'Eggs', 'Bar', 'Wrap', 'Shake']);
    expect(recentFoods('2026-11-27').some((x) => x.n === 'Old soup')).toBe(false); // over two weeks ago
  });
  it('leaves out today, the quick protein adds, and repeats that differ only in case or spaces', () => {
    const f = (n: string, p: number) => ({ n, kcal: p * 4, p });
    setup(
      {},
      {
        '2026-11-25': { food: [f('shake ', 25), f('Protein +20 g', 20)] } as Day,
        '2026-11-26': { food: [f('Shake', 25)] } as Day,
        '2026-11-27': { food: [f('Today only', 10)] } as Day,
      },
    );
    expect(recentFoods('2026-11-27').map((x) => x.n)).toEqual(['Shake']);
  });
});

describe('Progress summary follows the switches', () => {
  it('says nothing about weight with weigh-ins off, or about measurements with body off', () => {
    const days: Record<string, Day> = {};
    for (let i = 0; i < 14; i++) days[addD(MON, i)] = { w: 70 - i * 0.1 } as Day;
    setup({ weight: true, body: true }, days);
    body().meas.push({ d: MON, waist: 80, hips: 100 }, { d: addD(MON, 13), waist: 78, hips: 99 });
    const to = addD(MON, 13);
    expect(summary(MON, to)).toMatch(/waist down 2 cm.*weight down/i);
    setup({ weight: false, body: true }, days);
    body().meas.push({ d: MON, waist: 80, hips: 100 }, { d: to, waist: 78, hips: 99 });
    expect(summary(MON, to)).not.toMatch(/weight/i);
    setup({ weight: true, body: false }, days);
    body().meas.push({ d: MON, waist: 80, hips: 100 }, { d: to, waist: 78, hips: 99 });
    expect(summary(MON, to)).not.toMatch(/waist|hips/i);
    expect(summary(MON, to)).toMatch(/weight down/i);
  });
});

describe('a weigh-in alone', () => {
  it("doesn't make a day count as active (as before weigh-ins had their own switch)", () => {
    const t = today(),
      days: Record<string, Day> = {};
    for (let i = 0; i < 5; i++) days[addD(t, -i)] = { w: 70 } as Day;
    setup({ weight: true }, days);
    expect(streak()).toBe(0);
  });
});
