// Food extras (backlog batch 2, 23 Dec; Recommended): "Also leave out" ticks under Diet (pork, beef, alcohol in
// cooking, onion and garlic: shown once the recipes carry their tags), a plain weekly food summary on the Nutrition tab
// on Mondays, a "recalculate with today's weight" offer that only ever proposes, and the vitamin D line from October to
// March only. Made-up people and figures only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { nutrientsFor } from '../../src/app/lib/diet.ts';
import { cfg } from '../../src/app/lib/docs.ts';
import { liftsNow } from '../../src/app/lib/flow.ts';
import { foodWeek } from '../../src/app/lib/foodweek.ts';
import { recalcOffer } from '../../src/app/lib/recalc.ts';
import { loadRecipeStatus, tagsLive } from '../../src/app/lib/recipestatus.ts';
import { dietLine, noFilters, recentRows, searchBody } from '../../src/app/lib/recipes.ts';
import { bodyOf, suggestTargets } from '../../src/app/lib/setup.ts';
import { saidMsg, setUi, toastMsg, toastUndo } from '../../src/app/lib/ui.ts';
import { FMT, FMT_LEAVE, OWNED, FMT_PLANBY } from '../../src/shared/model/carry.ts';
import { addD } from '../../src/shared/model/dates.ts';
import type { Cfg, Day } from '../../src/shared/model/types.ts';
import { cleanCfg } from '../../src/shared/model/validate.ts';
import { MON, useDocs } from '../fixtures.ts';

/** The made-up plan and days (named apart from the hook rule: it's called in loops here). */
const setDocs = useDocs;

type Screen = FunctionComponent<Record<string, unknown>>;
const S: Record<string, Screen> = {};
async function load(file: string, name: string): Promise<void> {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
  )) as Record<string, Screen>;
  S[name] = m[name] as Screen;
}
const html = (name: string, props: Record<string, unknown> = {}): string =>
  renderToStaticMarkup(createElement(S[name] as Screen, props));
const text = (h: string): string =>
  h
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;| /g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
const page = (): string => {
  setUi({ settings: true, morePage: 'nutrition' });
  return html('More');
};
const tab = (d: string): string => {
  setUi({ date: d, tab: 'food', settings: false, morePage: null });
  return text(html('Food'));
};
const at = (d: string): void => {
  vi.setSystemTime(new Date(`${d}T12:00:00`));
};
const status = async (o: Record<string, unknown>): Promise<void> => {
  vi.stubGlobal('fetch', async () => Response.json(o));
  await loadRecipeStatus(true);
};

beforeAll(async () => {
  await load('views/settings/index.tsx', 'More');
  await load('views/Food.tsx', 'Food');
});
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  at(addD(MON, 2));
  await status({ live: false, import_id: null });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('Also leave out', () => {
  it('is not shown until the live recipes carry their tags', async () => {
    useDocs();
    expect(page()).not.toContain('Also leave out');
    await status({ live: true, import_id: 'i1' });
    expect(tagsLive()).toBe(false);
    expect(page()).not.toContain('Also leave out');
    await status({ live: true, import_id: 'i1', tags: true });
    expect(tagsLive()).toBe(true);
    const h = page();
    expect(text(h)).toContain('Also leave out');
    for (const n of ['Pork', 'Beef', 'Alcohol in cooking', 'Onion and garlic'])
      expect(h).toMatch(new RegExp(`aria-pressed="false"[^>]*>${n}<`));
    expect(h.indexOf('Also leave out')).toBeGreaterThan(h.indexOf('>Diet<'));
    expect(h.indexOf('Also leave out')).toBeLessThan(h.indexOf('>Allergies<'));
  });
  it('a tap saves the tick (no toast), the search sends it, and an empty list sends nothing', async () => {
    useDocs();
    await status({ live: true, import_id: 'i1', tags: true });
    expect('leaveOut' in searchBody(noFilters('dinner'), '')).toBe(false);
    A.setFoodLeaveOut('allium', true);
    A.setFoodLeaveOut('pork', true);
    expect(cfg().settings.foodLeaveOut).toEqual(['pork', 'allium']);
    expect(searchBody(noFilters('dinner'), '').leaveOut).toEqual(['pork', 'allium']);
    expect(page()).toMatch(/aria-pressed="true"[^>]*><span aria-hidden="true">✓ <\/span>Onion and garlic</);
    A.setFoodLeaveOut('pork', false);
    A.setFoodLeaveOut('allium', false);
    expect(cfg().settings.foodLeaveOut).toBeUndefined();
    expect('leaveOut' in searchBody(noFilters('dinner'), '')).toBe(false);
  });
  it('stays on screen while a tick is on, even when the live recipes have no tags (so it can be taken off)', async () => {
    useDocs({}, (c) => {
      c.settings.foodLeaveOut = ['beef'];
    });
    await status({ live: true, import_id: 'i1' });
    expect(page()).toMatch(/aria-pressed="true"[^>]*><span aria-hidden="true">✓ <\/span>Beef</);
  });
  it('Recent and the diet line follow the ticks; a recipe with no tags is left out while one is on', () => {
    const body = (code: string, tags?: string[]) => ({
      body: { code, name: code, meal: 'dinner', diet: 'meat', allergens: { contains: [] }, ...(tags ? { tags } : {}) },
    });
    const find = (c: string) =>
      (({ a: body('a', ['pork']), b: body('b', []), c: body('c') }) as Record<string, unknown>)[c] as never;
    expect(recentRows(['a', 'b', 'c'], find, 'any', [], []).map((x) => x.code)).toEqual(['a', 'b', 'c']);
    expect(recentRows(['a', 'b', 'c'], find, 'any', [], ['pork']).map((x) => x.code)).toEqual(['b']);
    expect(dietLine('any', ['milk'], ['pork', 'allium'])).toContain('no pork');
    expect(dietLine('any', [], ['alcohol', 'allium'])).toBe('No alcohol in cooking, no onion or garlic.');
  });
  it('is kept by older apps (format 35) and cleaned like any setting', () => {
    expect(FMT).toBe(FMT_PLANBY);
    expect(OWNED.find((o) => o.k === 'foodLeaveOut')).toMatchObject({
      since: FMT_LEAVE,
      path: ['settings', 'foodLeaveOut'],
    });
    useDocs();
    const c = structuredClone(cfg()) as Cfg;
    (c.settings as unknown as Record<string, unknown>).foodLeaveOut = ['pork', 'lamb', 'pork', 'allium'];
    expect(cleanCfg(c).settings.foodLeaveOut).toEqual(['pork', 'allium']);
    (c.settings as unknown as Record<string, unknown>).foodLeaveOut = [];
    expect('foodLeaveOut' in cleanCfg(c).settings).toBe(false);
  });
});

describe('Vitamin D, October to March only', () => {
  it('is in Worth watching from October to March, and not from April to September', () => {
    for (const d of ['2026-10-01', '2026-12-23', '2027-01-15', '2027-03-31'])
      expect(
        nutrientsFor('any', d).list.some((x) => x.k === 'vitd'),
        d,
      ).toBe(true);
    for (const d of ['2026-04-01', '2026-06-10', '2026-09-30'])
      expect(
        nutrientsFor('vegan', d).list.some((x) => x.k === 'vitd'),
        d,
      ).toBe(false);
  });
  it('Settings › Nutrition shows it in December and not in June', () => {
    useDocs();
    at('2026-12-23');
    expect(text(page())).toContain('Vitamin D');
    at('2026-06-10');
    expect(text(page())).not.toContain('Vitamin D');
    expect(text(page())).toContain('Worth watching');
  });
});

// A week of Track macros: Mon to Sun before `mon`, each day's totals entered.
const LAST_MON = MON,
  THIS_MON = addD(MON, 7);
const week = (): Record<string, Day> => {
  const out: Record<string, Day> = {};
  // Thursday: nothing logged (it doesn't count as a day at all).
  [130, 90, 125, null, 140, 60, 121].forEach((p, i) => {
    if (p !== null) out[addD(LAST_MON, i)] = { mfp: { kcal: 1800 + i * 50, p, c: null, f: null, fi: null } } as Day;
  });
  // Weigh-ins: about 71 two weeks before last Sunday, about 70.4 by it.
  out[addD(LAST_MON, -8)] = { ...out[addD(LAST_MON, -8)], w: 71 } as Day;
  out[addD(LAST_MON, 6)] = { ...out[addD(LAST_MON, 6)], w: 70.4 } as Day;
  return out;
};
const macros = (tweak: (c: Cfg) => void = () => {}): void =>
  setDocs(week(), (c) => {
    c.settings.track.food = 'mfp';
    c.settings.protein = 120;
    tweak(c);
  });

describe('the weekly food summary', () => {
  it('on a Monday: days at the protein target, average calories and the 2-week weight change, as figures', () => {
    macros();
    at(THIS_MON);
    expect(foodWeek(THIS_MON)).toEqual({ protein: { on: 4, of: 6 }, kcal: 1950, weight: -0.6 });
    const t = tab(THIS_MON);
    expect(t).toContain('Last week');
    expect(t).toContain('Protein target 4 of 6 days');
    expect(t).toContain('Calories 1,950 a day on average');
    expect(t).toContain('Weight −0.6 kg in 2 weeks');
    expect(t).not.toMatch(/missed|great|well done|try/i);
  });
  it('only on Mondays, only today, and never with Tick it’s done, Diet off or Hide numbers', () => {
    macros();
    at(addD(THIS_MON, 1));
    expect(tab(addD(THIS_MON, 1))).not.toContain('Last week');
    at(THIS_MON);
    expect(tab(addD(THIS_MON, -1))).not.toContain('Last week');
    for (const tw of [
      (c: Cfg) => {
        c.settings.track.food = 'meals';
      },
      (c: Cfg) => {
        c.settings.track.food = 'off';
      },
      (c: Cfg) => {
        c.settings.hideNumbers = true;
      },
    ]) {
      macros(tw);
      expect(foodWeek(THIS_MON)).toBeNull();
      expect(tab(THIS_MON)).not.toContain('Last week');
    }
  });
  it('only the days with something logged count, and with nothing logged all week there is no card', () => {
    setDocs({ [addD(LAST_MON, -8)]: { w: 71 } as Day, [addD(LAST_MON, 6)]: { w: 70.4 } as Day }, (c) => {
      c.settings.track.food = 'mfp';
      c.settings.protein = 120;
    });
    at(THIS_MON);
    expect(foodWeek(THIS_MON)).toBeNull();
    expect(tab(THIS_MON)).not.toContain('Last week');
  });
  it('calories only while counted, and a part with nothing to show is left out', () => {
    macros((c) => {
      c.settings.track.kcal = false;
      c.settings.track.weight = false;
    });
    at(THIS_MON);
    expect(foodWeek(THIS_MON)).toEqual({ protein: { on: 4, of: 6 }, kcal: null, weight: null });
    expect(tab(THIS_MON)).not.toContain('a day on average');
  });
  it('the days gone by keep their own target: a new target today changes nothing', () => {
    macros();
    at(THIS_MON);
    A.setNumSetting('protein', '135');
    expect(cfg().settings.protein).toBe(135);
    expect(foodWeek(THIS_MON)?.protein).toEqual({ on: 4, of: 6 });
  });
});

// The calculator's kept answers at 74 kg, and weigh-ins since.
const kept = (weighIns: Record<string, number>, tweak: (c: Cfg) => void = () => {}): void =>
  setDocs(Object.fromEntries(Object.entries(weighIns).map(([d, w]) => [d, { w } as Day])), (c) => {
    c.settings.track.food = 'mfp';
    c.settings.sex = 'female';
    c.settings.born = '1990-05';
    c.settings.calc = { born: 1990, height: 168, weight: 74, day: 'sit', sessions: 1, aim: 'keep' };
    tweak(c);
  });
const TODAY = addD(MON, 2);

describe('recalculate with today’s weight', () => {
  it('offers the calculator’s figures once the weekly average is 2 kg or more from the weight it used', () => {
    kept({ [addD(TODAY, -1)]: 72.5 });
    expect(recalcOffer(TODAY)).toBeNull();
    kept({ [addD(TODAY, -1)]: 72 });
    const r = suggestTargets({
      ...bodyOf(cfg().settings.calc ?? ({} as never), 'female', 72),
      age: 36,
      lifts: liftsNow(),
    });
    const o = recalcOffer(TODAY);
    expect(o).toMatchObject({ kcal: r?.kcal, protein: r?.protein, kept: { weight: 72, height: 168 } });
    const t = tab(TODAY);
    expect(t).toContain(
      `With today’s weight the calculator gives about ${r?.kcal.toLocaleString('en-GB')} kcal and ${r?.protein} g protein.`,
    );
    expect(t).toContain('Use it');
    expect(t).toContain('Keep mine');
  });
  it('protein only when calories are off, and Use it then changes only protein', () => {
    kept({ [addD(TODAY, -1)]: 77 }, (c) => {
      c.settings.track.kcal = false;
    });
    expect(tab(TODAY)).toMatch(/With today’s weight the calculator gives about \d+ g protein\./);
    const kcal = cfg().settings.kcal,
      o = recalcOffer(TODAY);
    A.takeRecalc();
    expect(cfg().settings.kcal).toBe(kcal);
    expect(cfg().settings.protein).toBe(o?.protein);
  });
  it('never without kept answers, Born, an adult, Track macros, or on a day other than today', () => {
    for (const tw of [
      (c: Cfg) => {
        delete c.settings.calc;
      },
      (c: Cfg) => {
        delete c.settings.born;
      },
      (c: Cfg) => {
        c.settings.born = '2010-01';
      },
      (c: Cfg) => {
        c.settings.track.food = 'meals';
      },
      (c: Cfg) => {
        c.settings.hideNumbers = true;
      },
      // A kept "Faster" no longer offered now the level is "experienced": the calculator would ask the pace again.
      (c: Cfg) => {
        c.settings.calc = { born: 1990, height: 168, weight: 74, day: 'sit', sessions: 1, aim: 'gain', pace: 'faster' };
        c.trainer = { level: 'experienced' } as never;
      },
    ]) {
      kept({ [addD(TODAY, -1)]: 70 }, tw);
      expect(recalcOffer(TODAY)).toBeNull();
    }
    kept({ [addD(TODAY, -1)]: 70 });
    expect(tab(addD(TODAY, -1))).not.toContain('With today’s weight');
  });
  it('Use it sets the targets and keeps the new weight, with Undo; nothing changes without a tap', () => {
    kept({ [addD(TODAY, -1)]: 71 });
    const before = cfg().settings.kcal,
      o = recalcOffer(TODAY);
    expect(cfg().settings.kcal).toBe(before);
    const { carbs, fat, fibre } = cfg().settings;
    A.takeRecalc();
    expect(toastMsg).toBe('Targets updated');
    expect(toastUndo).not.toBeNull();
    expect([cfg().settings.carbs, cfg().settings.fat, cfg().settings.fibre]).toEqual([carbs, fat, fibre]);
    expect(cfg().settings.kcal).toBe(o?.kcal);
    expect(cfg().settings.protein).toBe(o?.protein);
    expect(cfg().settings.calc?.weight).toBe(71);
    expect(recalcOffer(TODAY)).toBeNull();
  });
  it('no loss target (BMI under 18.5 with today’s weight): the offer stays at 1,400 / 1,900 or more, and never Lose fat', () => {
    // 150 cm, aged 76, sitting: the calculator gives under the plain 1,200 floor, so it offers 1,200 at most there.
    const small = (aim: 'keep' | 'lose', sex: 'female' | 'male') => (c: Cfg) => {
      c.settings.sex = sex;
      c.settings.born = '1950-05';
      c.settings.calc =
        aim === 'keep'
          ? { born: 1950, height: 150, weight: 44, day: 'sit', sessions: 0, aim }
          : { born: 1950, height: 150, weight: 44, day: 'sit', sessions: 0, aim, pace: 'gentle' };
    };
    kept({ [addD(TODAY, -1)]: 41 }, small('keep', 'female'));
    expect(recalcOffer(TODAY)?.kcal).toBe(1400);
    kept({ [addD(TODAY, -1)]: 41 }, small('keep', 'male'));
    expect(recalcOffer(TODAY)?.kcal).toBe(1900);
    // A kept Lose: nothing offered (the calculator asks the aim again).
    kept({ [addD(TODAY, -1)]: 41 }, small('lose', 'female'));
    expect(recalcOffer(TODAY)).toBeNull();
    // The plain floor, BMI 18.5 or more with today's weight: 150 cm at 47 kg.
    kept({ [addD(TODAY, -1)]: 47 }, (c) => {
      small('keep', 'female')(c);
      if (c.settings.calc) c.settings.calc.weight = 50;
    });
    const o = recalcOffer(TODAY);
    expect(o?.kcal).toBeGreaterThanOrEqual(1200);
    expect(o?.kcal).toBeLessThan(1400);
  });
  it('Keep mine hides it until the weight moves another 2 kg', () => {
    kept({ [addD(TODAY, -1)]: 71 });
    const before = cfg().settings.kcal;
    A.keepTargets();
    expect(toastMsg).not.toBe('Targets kept');
    expect(saidMsg).toBe('Targets kept');
    expect(cfg().settings.kcal).toBe(before);
    expect(recalcOffer(TODAY)).toBeNull();
    expect(tab(TODAY)).not.toContain('With today’s weight');
    kept({ [addD(TODAY, -1)]: 71, [addD(TODAY, 1)]: 66 }, (c) => {
      c.coach = structuredClone(cfg().coach);
    });
    at(addD(TODAY, 1));
    expect(recalcOffer(addD(TODAY, 1))).not.toBeNull();
  });
});
