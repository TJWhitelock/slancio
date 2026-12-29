// Settings → Units (owner, 16 Dec): one setting for the whole app; data stays in kg, cm and km.
import { describe, expect, it } from 'vitest';
import { cfg } from '../../src/app/lib/docs.ts';
import * as F from '../../src/app/lib/flow.ts';
import { setUnits } from '../../src/app/lib/changes/plan.ts';
import {
  distIn,
  inDist,
  fmtDist,
  fmtLen,
  fmtWeight,
  fmtWeightChange,
  kgFrom,
  kgText,
  kmFrom,
  toStLb,
  unitsNow,
  weightAxis,
  lenToCm,
} from '../../src/app/lib/units.ts';
import { cleanCfg, cleanUnits } from '../../src/shared/model/validate.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { useDocs } from '../fixtures.ts';

describe('units review r1', () => {
  it('text from the shared model reads in miles', () => {
    expect(inDist('5 km, chatty pace', 'mi')).toBe('3.1 mi, chatty pace');
    expect(inDist('From 8 km to 10.5 km', 'mi')).toBe('From 5 mi to 6.5 mi');
    expect(inDist('5 km, chatty pace', 'km')).toBe('5 km, chatty pace');
  });
});

describe('units', () => {
  it('shows a body weight in kg, stone and pounds, or pounds, never "14 lb"', () => {
    expect(fmtWeight(80, 'kg')).toBe('80.0 kg');
    expect(fmtWeight(80, 'st')).toBe('12 st 8 lb');
    expect(fmtWeight(80, 'lb')).toBe('176.4 lb');
    expect(toStLb(63.4)).toEqual({ st: 10, lb: 0 });
    for (let kg = 40; kg < 140; kg += 0.1) expect(toStLb(kg).lb).toBeLessThan(14);
    expect(fmtWeightChange(-0.9, 'kg')).toBe('0.9 kg');
    expect(fmtWeightChange(-0.9, 'st')).toBe('2 lb');
    // Stone and pounds chart in pounds.
    expect(weightAxis('st')).toMatchObject({ unit: ' lb' });
    expect(weightAxis('st').of(80)).toBeCloseTo(176.4, 1);
  });
  it('takes typed weights back to kg', () => {
    expect(kgFrom('kg', 80)).toBe(80);
    expect(kgFrom('st', 12, 8)).toBeCloseTo(80, 0);
    expect(kgFrom('lb', 176.4)).toBeCloseTo(80, 1);
    expect(kgFrom('st', null, null)).toBeNull();
    expect(kgText('176.4', 'lb')).toBe('80');
    expect(kgText('80', 'kg')).toBe('80');
    expect(kgText('', 'lb')).toBe('');
  });
  it('distances and measurements round trip', () => {
    expect(fmtDist(5, 'km')).toBe('5 km');
    expect(fmtDist(5, 'mi')).toBe('3.1 mi');
    expect(kmFrom('mi', 3.1)).toBeCloseTo(4.99, 1);
    expect(distIn(10, 'mi')).toBe(6.2);
    expect(fmtLen(84, 'in')).toBe('33.1 in');
    expect(lenToCm('in', 33)).toBe(83.8);
    expect(lenToCm('cm', 80.5)).toBe(80.5);
    // A mistaken minus is kept as typed, so the check can refuse it rather than dropping it (batch F review).
    expect(lenToCm('in', -2)).toBe(-5.1);
  });
  it('is metric for plans from before, and kept only as known values', () => {
    expect(cleanUnits(undefined)).toBeUndefined();
    expect(cleanUnits({ w: 'stone', h: 'ft', d: 'mi', m: 'mm' })).toEqual({ w: 'kg', h: 'ft', d: 'mi', m: 'cm' });
    const c = defaultCfg();
    expect('units' in cleanCfg(c).settings).toBe(false);
    (c.settings as { units?: unknown }).units = { w: 'st', h: 'ft', d: 'km', m: 'in' };
    expect(cleanCfg(c).settings.units).toEqual({ w: 'st', h: 'ft', d: 'km', m: 'in' });
  });
  it('is saved from Settings, and set-up fills it from the units picked there', () => {
    useDocs();
    expect(unitsNow()).toEqual({ w: 'kg', h: 'cm', d: 'km', m: 'cm' });
    setUnits({ w: 'lb', h: 'cm', d: 'mi', m: 'cm' });
    expect(cfg().settings.units).toEqual({ w: 'lb', h: 'cm', d: 'mi', m: 'cm' });
    useDocs({}, (c) => {
      c.settings.sex = 'male';
    });
    expect(
      F.saveArea('diet', {
        ...F.dietDraft(),
        diet: 'any',
        allergens: [],
        food: 'day',
        targets: 'calc',
        age: 30,
        hUnit: 'ft',
        wUnit: 'st',
        height: 178,
        weight: 80,
        day: 'sit' as const,
        sessions: 1 as const,
        aim: 'keep',
        weigh: 'never',
        keep: false,
      }),
    ).toBeNull();
    expect(cfg().settings.units).toMatchObject({ w: 'st', h: 'ft', d: 'km', m: 'cm' });
  });
});
