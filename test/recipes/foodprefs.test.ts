// Meal preferences for recipes (owner, 21 Dec 2026): three plain switches (Lower saturated fat, Less salt, Moderate
// protein) and eating 3 or 4 times a day. Stored as settings.foodPrefs, kept by an older app when it saves (format 26),
// never asking why and never naming a condition. Moderate protein sets the protein target to 0.8 g per kg from today
// (never above 1.3), so a day gone by keeps the target it had. Made-up people only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadRecipeStatus, recipeStatus } from '../../src/app/lib/recipestatus.ts';
import * as A from '../../src/app/lib/actions.ts';
import * as U from '../../src/app/lib/ui.ts';
import { dayTargets } from '../../src/app/lib/dated.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { foodPrefsNow, moderateShare, recipeWeight } from '../../src/app/lib/foodprefs.ts';
import { suggestTargets } from '../../src/app/lib/setup.ts';
import { addD, today } from '../../src/shared/model/dates.ts';
import { carrySave, FMT, unknownTo, FMT_PLANBY } from '../../src/shared/model/carry.ts';
import {
  cleanFoodPrefs,
  moderateMax,
  moderateTarget,
  switchesOf,
  withFoodPrefs,
} from '../../src/shared/model/foodprefs.ts';
import { DATED_SETTINGS } from '../../src/shared/model/history.ts';
import type { Cfg } from '../../src/shared/model/types.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import { SWITCH_WORDS } from '../../src/shared/recipes/words.ts';
import { MON, useDocs } from '../fixtures.ts';

/** A month of weigh-ins at `kg`, so the weight is known. */
const weighed = (kg: number): Record<string, { w: number }> => {
  const out: Record<string, { w: number }> = {};
  for (let i = 0; i < 10; i++) out[addD(today(), -i)] = { w: kg };
  return out;
};

describe('the stored value', () => {
  it('keeps only what differs from the defaults, each to a known value', () => {
    expect(cleanFoodPrefs({ lowerSatFat: true, lessSalt: false, moderateProtein: 'yes', times: 3 })).toEqual({
      lowerSatFat: true,
    });
    expect(cleanFoodPrefs({ times: 4 })).toBeNull();
    expect(cleanFoodPrefs({ times: 5 })).toBeNull();
    expect(cleanFoodPrefs({ condition: 'x', reason: 'y' })).toBeNull();
    for (const bad of [null, undefined, 'x', 3, [], { lessSalt: 1 }]) expect(cleanFoodPrefs(bad)).toBeNull();
    expect(switchesOf(null)).toEqual({ lowerSatFat: false, lessSalt: false, moderateProtein: false });
    expect(withFoodPrefs({ lessSalt: true }, { lessSalt: false })).toBeNull();
    // Eating times moved to its own dated setting (22 Dec): a stored times is no longer kept.
    expect(cleanFoodPrefs({ times: 3, moderateProtein: true })).toEqual({ moderateProtein: true });
  });
  it('is cleaned with the plan (on the Worker too): junk goes, nothing is clamped', () => {
    useDocs({}, (c) => {
      (c.settings as unknown as Record<string, unknown>).foodPrefs = { lessSalt: true, times: 3 };
    });
    expect(cleanCfg(cfg()).settings.foodPrefs).toEqual({ lessSalt: true });
    const junk = cleanCfg({ ...cfg(), settings: { ...cfg().settings, foodPrefs: { times: 6, why: 'x' } } } as unknown);
    expect(junk.settings.foodPrefs).toBeUndefined();
  });
  it('is not dated: what a day counts changes only through the dated target setter', () => {
    expect((DATED_SETTINGS as readonly string[]).includes('foodPrefs')).toBe(false);
  });
});

describe('older apps', () => {
  it('format 26 owns it, and an older save keeps the stored switches', () => {
    expect(FMT).toBe(FMT_PLANBY);
    expect(unknownTo('cfg', 24)).toContain('foodPrefs');
    // 27 is the stretch step's (yoga batch C) and 28 race plans 6a's, after this one: a format 26 save knows the
    // switches, not the stretch or the goal parts.
    expect(unknownTo('cfg', 25)).toEqual([
      'foodPrefs',
      'stretchEnd',
      'stretchTick',
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'goal.more',
      'goal.6b',
      'own.sport',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
    expect(unknownTo('cfg', 26)).toEqual([
      'stretchEnd',
      'stretchTick',
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'goal.more',
      'goal.6b',
      'own.sport',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
    expect(unknownTo('cfg', 27)).toEqual([
      'eats',
      'routes',
      'effortTap',
      'pomLen',
      'hideClock',
      'examPace',
      'topics',
      'foodLeaveOut',
      'goal.more',
      'goal.6b',
      'own.sport',
      'goal.row',
      'exercise.hold',
      'setup.plan',
    ]);
    useDocs();
    const stored = { ...cfg(), settings: { ...cfg().settings, foodPrefs: { moderateProtein: true as const } } };
    const older = JSON.parse(JSON.stringify(cfg())) as Cfg;
    delete older.settings.foodPrefs;
    expect((carrySave('cfg', older, stored, 23, today()) as Cfg).settings.foodPrefs).toEqual({ moderateProtein: true });
    // A format 25 save (the physio list's release, before this one) keeps them too.
    expect((carrySave('cfg', older, stored, 25, today()) as Cfg).settings.foodPrefs).toEqual({ moderateProtein: true });
    // A save from this version with them all off keeps them off.
    expect((carrySave('cfg', older, stored, 26, today()) as Cfg).settings.foodPrefs).toBeUndefined();
    expect((carrySave('cfg', older, stored, 27, today()) as Cfg).settings.foodPrefs).toBeUndefined();
  });
  it('a format 25 save keeps the stored switches and takes its own physio list as it is', () => {
    useDocs();
    const list = { v: 1, items: [] } as unknown as Cfg['physio'];
    const stored = {
      ...cfg(),
      physio: { v: 1, items: [{ id: 'p1', n: 'Clamshell', sets: 3, u: 'reps', reps: 10, often: { day: 1 }, at: 1 }] },
      settings: { ...cfg().settings, foodPrefs: { lessSalt: true as const } },
    } as unknown as Cfg;
    const save25 = { ...(JSON.parse(JSON.stringify(cfg())) as Cfg), physio: list };
    delete save25.settings.foodPrefs;
    const out = carrySave('cfg', save25, stored, 25, today()) as Cfg;
    expect(out.settings.foodPrefs).toEqual({ lessSalt: true });
    expect(out.physio).toEqual(list);
  });
});

describe('Moderate protein', () => {
  it('0.8 g per kg to the nearest 5 g, never above 1.3 g per kg', () => {
    expect(moderateTarget(75)).toBe(60);
    expect(moderateTarget(55)).toBe(45);
    expect(moderateTarget(85)).toBe(70);
    for (let kg = 30; kg <= 300; kg += 0.7) expect(moderateTarget(kg) ?? 0).toBeLessThanOrEqual(kg * 1.3);
    expect(moderateTarget(10)).toBeNull();
    expect(moderateMax(75)).toBe(97);
    expect(moderateMax(null)).toBeNull();
  });
  it('switched on, sets the target from today; the days gone by keep theirs; Undo puts both back', () => {
    useDocs(weighed(75), (c) => {
      c.settings.protein = 140;
    });
    A.setFoodSwitch('moderateProtein', true);
    expect(foodPrefsNow()).toEqual({ moderateProtein: true });
    expect(cfg().settings.protein).toBe(60);
    expect(dayTargets(today()).protein).toBe(60);
    expect(dayTargets(MON).protein).toBe(140);
    expect(U.toastMsg).toBe('Protein target: 60 g a day');
    U.toastUndo?.();
    expect(foodPrefsNow()).toBeNull();
    expect(cfg().settings.protein).toBe(140);
    A.setFoodSwitch('moderateProtein', true);
    A.setFoodSwitch('moderateProtein', false);
    expect(foodPrefsNow()).toBeNull();
    // Off leaves the target as it is.
    expect(cfg().settings.protein).toBe(60);
  });
  it('with no weight known, the target stays and the meal share comes from it', () => {
    useDocs({}, (c) => {
      c.settings.protein = 120;
    });
    expect(recipeWeight()).toBeNull();
    A.setFoodSwitch('moderateProtein', true);
    expect(cfg().settings.protein).toBe(120);
    // Dinner, 4 times a day: 35% of 120 g.
    expect(moderateShare('dinner')).toBe(420);
  });
  it('a typed target is held at 1.3 g per kg while it is on', () => {
    useDocs(weighed(75), (c) => {
      c.settings.protein = 60;
      c.settings.foodPrefs = { moderateProtein: true };
    });
    A.setNumSetting('protein', '150');
    expect(cfg().settings.protein).toBe(97);
    A.setNumSetting('protein', '80');
    expect(cfg().settings.protein).toBe(80);
    // Off again: no hold.
    cfg().settings.foodPrefs = undefined;
    A.setNumSetting('protein', '150');
    expect(cfg().settings.protein).toBe(150);
  });
  it('the moderate share for a meal is 0.8 g per kg times its share, in tenths', () => {
    useDocs(weighed(75), (c) => {
      c.settings.foodPrefs = { moderateProtein: true };
      c.settings.eats = 3;
    });
    expect(recipeWeight()).toBe(75);
    // 60 g a day; dinner 35/90.
    expect(moderateShare('dinner')).toBe(233);
    expect(moderateShare('snack')).toBeNull();
  });
  it('the calculator works protein out at 0.8 g per kg', () => {
    const b = {
      sex: 'female' as const,
      age: 40,
      height: 170,
      weight: 70,
      day: 'sit' as const,
      sessions: 2 as const,
      aim: 'keep' as const,
      pace: null,
      lifts: true,
    };
    expect(suggestTargets(b)?.protein).toBe(110);
    expect(suggestTargets({ ...b, moderate: true })?.protein).toBe(55);
    expect(suggestTargets({ ...b, moderate: true })?.perKg).toBe(0.8);
  });
});

describe('eating times', () => {
  it('3 to 6, saved at once as their own dated setting', () => {
    useDocs();
    A.setEatingTimes(3);
    expect(cfg().settings.eats).toBe(3);
    expect(cfg().settings.foodPrefs).toBeUndefined();
    A.setEatingTimes(6);
    expect(cfg().settings.eats).toBe(6);
    A.setEatingTimes(4);
    expect(cfg().settings.eats).toBeUndefined();
  });
});

describe('the words', () => {
  it('say what each switch does, never why or for whom', () => {
    const all = JSON.stringify(SWITCH_WORDS);
    expect(all).not.toMatch(
      /healthy|safe|heart|kidney|pressure|diabet|cholesterol|condition|doctor|GP|medic|advice|should/i,
    );
    expect(SWITCH_WORDS.moderateProtein.detail).toContain('0.8 g per kg');
  });
});

describe('shown once an import is live', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  it('the status is asked once and kept; no answer reads as not live', async () => {
    useDocs();
    const f = vi.fn(async () => Response.json({ live: true, import_id: 'i1' }));
    vi.stubGlobal('fetch', f);
    await loadRecipeStatus(true);
    expect(recipeStatus()).toBe(true);
    await loadRecipeStatus();
    expect(f).toHaveBeenCalledTimes(1);
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('offline');
    });
    await loadRecipeStatus(true);
    expect(recipeStatus()).toBe(false);
  });
});
