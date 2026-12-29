// Anything loaded from a file, the server or storage is cleaned before the app uses it.
import { describe, it, expect } from 'vitest';
import { cleanCfg, cleanDay, cleanDocs, cleanBody, cleanTrack } from '../../src/shared/model/validate.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';

const XSS = '<img src=x onerror=alert(1)>';

describe('cleaning loaded data', () => {
  it('keeps a normal plan as it is', () => {
    const d = defaultCfg();
    expect(cleanCfg(d)).toEqual(d);
  });
  it('reads measurements as off when a plan has no answer for them, as a new plan stores it (beta: no older plans)', () => {
    expect(cleanTrack({}).body).toBe(false);
    expect(cleanTrack({ body: true }).body).toBe(true);
    expect(cleanTrack({ body: 'yes' }).body).toBe(false);
    expect(cleanCfg({ settings: { track: { train: true } } }).settings.track.body).toBe(false);
  });
  it('reads weigh-ins and calories as off when a plan has no answer for them: a new plan stores both (beta)', () => {
    expect([cleanTrack({}).weight, cleanTrack({}).kcal]).toEqual([false, false]);
    expect([cleanTrack({ habits: true }).weight, cleanTrack({ habits: false }).weight]).toEqual([false, false]);
    expect(cleanTrack({ weight: true, kcal: true })).toMatchObject({ weight: true, kcal: true });
    expect(cleanTrack({ weight: 'yes', kcal: 1 })).toMatchObject({ weight: false, kcal: false });
    // A new plan, and set-up's plan, store both as they mean them.
    expect(defaultCfg().settings.track).toMatchObject({ weight: true, kcal: true });
    expect(cleanCfg(defaultCfg()).settings.track).toMatchObject({ weight: true, kcal: true });
  });
  it('keeps a "Wake up" routine a routine, whatever version saved the plan (beta: no plan from before version 4)', () => {
    const wake = { id: 'w', s: '07:00', e: '', label: 'Wake up', kind: 'routine' };
    expect(cleanCfg({ v: 3, schedule: { 1: [wake] } }).schedule[1]?.[0]?.kind).toBe('routine');
    expect(cleanCfg({ schedule: { 1: [wake] } }).schedule[1]?.[0]?.kind).toBe('routine');
  });
  it('drops prototype-pollution keys everywhere', () => {
    const evil = JSON.parse(
      '{"settings":{"show":{"__proto__":{"x":1},"constructor":true}},"workouts":{"__proto__":{"name":"x"}}}',
    );
    const c = cleanCfg(evil);
    expect(Object.keys(c.settings.show)).toEqual([]);
    expect(Object.keys(c.workouts)).toEqual(Object.keys(defaultCfg().workouts));
    expect(({} as Record<string, unknown>).x).toBeUndefined();
    const day = cleanDay(
      JSON.parse('{"hab":{"__proto__":true},"t":{"constructor":{"m":1}},"gym":{"choice":"__proto__"}}'),
    );
    expect(day).toEqual({ hab: {}, t: {} });
  });
  it('rejects bad ids, times, dates and kinds', () => {
    const c = cleanCfg({
      schedule: { 1: [{ id: 'a b"><', s: '25:00', e: '9am', label: XSS, kind: 'script' }] },
      settings: { start: '2026-02-30', exam: 'tomorrow' },
    });
    const b = c.schedule[1]?.[0];
    expect(b?.id).toMatch(/^x[a-z0-9]+$/);
    expect(b?.s).toBe('');
    expect(b?.e).toBe('');
    expect(b?.kind).toBe('routine');
    expect(b?.label).toBe(XSS); // kept as text; React shows it as text, never as HTML
    expect(c.settings.exam).toBe('');
    expect(c.settings.start).toBe(defaultCfg().settings.start);
  });
  it('clamps numbers and caps lengths', () => {
    const c = cleanCfg({
      settings: { kcal: 1e9, protein: -5, goal: 'x'.repeat(5000), accent: 'red;background:url(x)' },
    });
    expect(c.settings.kcal).toBe(20000);
    expect(c.settings.protein).toBe(0);
    expect(c.settings.goal.length).toBe(200);
    expect(c.settings.look).toBe('berry');
  });
  it('strips control characters', () => {
    expect(cleanCfg({ settings: { goal: 'a\u0000b\u001bc' } }).settings.goal).toBe('a b c');
  });
  it('only accepts month documents whose days belong to that month', () => {
    const d = cleanDocs({
      'm-2026-11': { t: 5, data: { '2026-11-20': { w: 60 }, '2026-12-01': { w: 61 }, junk: {} } },
      'm-../x': { t: 1, data: {} },
      evil: { t: 1, data: {} },
    });
    expect(Object.keys(d)).toEqual(['m-2026-11']);
    expect(Object.keys(d['m-2026-11']?.data ?? {})).toEqual(['2026-11-20']);
  });
  it('handles garbage of every shape without throwing', () => {
    for (const g of [null, undefined, 1, 'x', [], [1, 2], { cfg: 'x' }, { cfg: { data: [] } }, { body: { data: 5 } }]) {
      expect(() => cleanDocs(g)).not.toThrow();
      expect(() => cleanCfg(g)).not.toThrow();
      expect(() => cleanBody(g)).not.toThrow();
      expect(() => cleanDay(g)).not.toThrow();
    }
  });
  it('keeps weights, reps and meals in range', () => {
    const d = cleanDay({
      w: 5000,
      brisk: -3,
      gym: { choice: 'lowerA', done: true, sets: { squat: [{ w: 99999, r: 1e9 }, { w: 'abc' }] } },
      meals: { breakfast: { n: XSS, kcal: '300', p: 20, done: true, extra: 'x' } },
    });
    expect(d.w).toBe(300);
    expect(d.brisk).toBeUndefined();
    expect(d.gym?.sets?.squat).toEqual([{ w: 2000, r: 3600 }, {}]);
    expect(d.meals?.breakfast).toEqual({ id: 'own', n: XSS, kcal: 300, p: 20, done: true });
  });
});
