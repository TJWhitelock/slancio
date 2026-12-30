// Phase 15, body and food by choice: weigh-ins are their own switch, body measurements are opt-in (off for
// new plans), and calories can be hidden.
import { describe, expect, it } from 'vitest';
import { _setDocsForTest, body } from '../../src/app/lib/docs.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { summary } from '../../src/app/lib/progress.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { cleanBody, cleanCfg } from '../../src/shared/model/validate.ts';
import { dayCounts, ringParts } from '../../src/app/lib/plan.ts';
import { timeline } from '../../src/app/lib/today.ts';
import { reminders } from '../../src/app/lib/reminders.ts';
import { buildPlan, defaultAnswers } from '../../src/app/lib/setup.ts';
import type { Day, Track } from '../../src/shared/model/types.ts';
import { measOf } from '../fixtures.ts';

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
  it('new plans: weigh-ins on, body measurements off, calories shown', () => {
    for (const c of [defaultCfg(), buildPlan(defaultAnswers())]) {
      expect(c.settings.track.weight).toBe(true);
      expect(c.settings.track.body).toBe(false);
      expect(c.settings.track.kcal).toBe(true);
    }
  });
  it('a plan with no answer for them: body, weigh-ins and calories off, whatever habits is (beta)', () => {
    const c = defaultCfg() as unknown as { settings: { track: Record<string, unknown> } };
    c.settings.track = { train: true, study: true, habits: false, food: 'meals' };
    const t = cleanCfg(c).settings.track;
    expect(t).toEqual({
      train: true,
      study: true,
      habits: false,
      food: 'meals',
      weight: false,
      body: false,
      kcal: false,
    });
    c.settings.track = { train: true, study: true, habits: true, food: 'meals' };
    expect(cleanCfg(c).settings.track.weight).toBe(false);
  });
});

describe('weigh-ins on their own switch', () => {
  it('shows and counts the weigh-in with habits off, and leaves it out with weigh-ins off', () => {
    setup({ habits: false });
    expect(hasWeigh(MON)).toBe(true);
    expect(ringParts(dayCounts(MON)).move.total).toBe(1); // just the weigh-in
    setup({ weight: false });
    expect(hasWeigh(MON)).toBe(false);
  });
});

describe('body measurements by choice', () => {
  it('only reminds about measurements when they are switched on', () => {
    setup({ body: false });
    expect(reminders('2026-11-20').some((r) => r.k === 'meas')).toBe(false);
    setup({ body: true });
    expect(reminders('2026-11-20').some((r) => r.k === 'meas')).toBe(true);
  });
});

describe('Progress summary follows the switches', () => {
  it('says nothing about weight with weigh-ins off, or about measurements with body off', () => {
    const days: Record<string, Day> = {};
    for (let i = 0; i < 14; i++) days[addD(MON, i)] = { w: 70 - i * 0.1 } as Day;
    setup({ weight: true, body: true }, days);
    body().meas.push(measOf(MON, { waist: 80, hips: 100 }), measOf(addD(MON, 13), { waist: 78, hips: 99 }));
    const to = addD(MON, 13);
    expect(summary(MON, to)).toMatch(/waist down 2 cm.*weight down/i);
    setup({ weight: false, body: true }, days);
    body().meas.push(measOf(MON, { waist: 80, hips: 100 }), measOf(to, { waist: 78, hips: 99 }));
    expect(summary(MON, to)).not.toMatch(/weight/i);
    setup({ weight: true, body: false }, days);
    body().meas.push(measOf(MON, { waist: 80, hips: 100 }), measOf(to, { waist: 78, hips: 99 }));
    expect(summary(MON, to)).not.toMatch(/waist|hips/i);
    expect(summary(MON, to)).toMatch(/weight down/i);
  });
});
