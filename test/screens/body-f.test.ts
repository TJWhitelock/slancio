// Batch F, body measurements (28 Dec; the e2e review's item 23, Tom's answers, mockup "body-mocks", Recommended):
// waist, hips, chest, upper arm and thigh, entered on a sheet with a drawing of where to measure (Female or Male, from
// Sex); an unticked choice in set-up beside the weigh-ins; progress photos gone; no waist-to-hip ratio on Progress.
// Made-up people and numbers only.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import { measuresCsv } from '../../src/app/lib/csv.ts';
import { body, cfg } from '../../src/app/lib/docs.ts';
import * as F from '../../src/app/lib/flow.ts';
import { boxesFrom, boxesToCm, MEAS_PLACES, MEAS_POINTS } from '../../src/app/lib/measures.ts';
import * as A from '../../src/app/lib/actions.ts';
import { measProblem, type MeasIn } from '../../src/app/lib/changes/body.ts';
import * as ui from '../../src/app/lib/ui.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import { cleanBody } from '../../src/shared/model/validate.ts';
import type { Body, Cfg } from '../../src/shared/model/types.ts';
// Named as what it does here: it is no React hook, only the fixtures' made-up plan put in place.
import { MON, measOf, useDocs as seedDocs } from '../fixtures.ts';

type Mod = Record<string, unknown>;
const M: Record<string, Mod> = {};
const FILES = [
  'components/sheets/measure.tsx',
  'components/MeasureFigure.tsx',
  'views/Progress.tsx',
  'views/setup/AreaSetup.tsx',
  'views/settings/track.tsx',
  'views/settings/privacy.tsx',
  'views/settings/data.tsx',
  'views/setup/DietStep.tsx',
  'views/setup/QuickSteps.tsx',
];
beforeAll(async () => {
  for (const f of FILES)
    M[f] = (await import(/* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${f}`, import.meta.url)))) as Mod;
});
const html = (file: string, name: string, p: Record<string, unknown> = {}): string =>
  renderToStaticMarkup(createElement(M[file]?.[name] as FunctionComponent<Record<string, unknown>>, p));
const src = (p: string): string => readFileSync(fileURLToPath(new URL(`../../src/${p}`, import.meta.url)), 'utf8');
const log = (meas: Body['meas']): Body => ({ meas, bloods: [], checks: {} });
const bodyOn = (c: Cfg): void => {
  c.settings.track.body = true;
};
const sheet = (sex?: 'female' | 'male' | 'unsaid', more: (c: Cfg) => void = () => {}): string => {
  seedDocs({}, (c) => {
    if (sex) c.settings.sex = sex;
    else delete c.settings.sex;
    more(c);
  });
  return html('components/sheets/measure.tsx', 'MeasureSheet', { d: MON });
};
const checked = (h: string, l: string): boolean => new RegExp(`aria-checked="true"[^>]*>${l}<`).test(h);

describe('the five measurements in the body log', () => {
  it('are kept, each in cm and held to 500, with nothing else (no photo dates)', () => {
    const b = cleanBody({
      meas: [{ d: MON, waist: 80, hips: 100.5, chest: 93.5, arm: 29, thigh: 501, junk: 1 }],
      photos: [MON],
    });
    expect(b.meas).toEqual([{ d: MON, waist: 80, hips: 100.5, chest: 93.5, arm: 29, thigh: 500 }]);
    expect('photos' in b).toBe(false);
  });
  it('go into a spreadsheet of their own, in cm, a place not measured left blank', () => {
    seedDocs({}, bodyOn, log([measOf(MON, { waist: 80, chest: 93.5 }), measOf('2026-12-14', { arm: 29, thigh: 57 })]));
    expect(measuresCsv().split('\r\n')).toEqual([
      '\uFEFFdate,waist_cm,hips_cm,chest_cm,upper_arm_cm,thigh_cm',
      `${MON},80,,93.5,,`,
      '2026-12-14,,,,29,57',
      '',
    ]);
    const data = html('views/settings/data.tsx', 'Data');
    expect(data).toContain('Download measurements as a spreadsheet');
  });
});

describe('the measurement sheet', () => {
  it('starts on the Female drawing for Sex Female, with the five places numbered and read out', () => {
    const h = sheet('female');
    expect(checked(h, 'Female')).toBe(true);
    expect(checked(h, 'Male')).toBe(false);
    expect(h.match(/<svg/g)?.length).toBe(1);
    expect(h).toContain('data-figure="female"');
    expect(h).toContain(`role="img" aria-label="Female figure, front view, showing where to measure: ${MEAS_POINTS}"`);
    expect(MEAS_POINTS).toBe('1 waist, 2 hips, 3 chest, 4 upper arm and 5 thigh');
    // The badges 1 to 5 on the drawing.
    for (const n of [1, 2, 3, 4, 5]) expect(h).toMatch(new RegExp(`<text[^>]*>${n}</text>`));
  });
  it('starts on the Male drawing for Sex Male', () => {
    const h = sheet('male');
    expect(checked(h, 'Male')).toBe(true);
    expect(h).toContain('data-figure="male"');
    expect(h).not.toContain('data-figure="female"');
  });
  it('with Sex missing (or neither), picks neither and shows both drawings', () => {
    for (const h of [sheet(undefined), sheet('unsaid')]) {
      expect(h).not.toContain('aria-checked="true"');
      expect(h).toContain('data-figure="female"');
      expect(h).toContain('data-figure="male"');
      expect(h).toContain('class="measfig two"');
    }
  });
  it('has the same five rows whichever drawing shows, each with its one line and a box in cm', () => {
    const rows = (h: string): string => h.slice(h.indexOf('class="msites"'));
    expect(rows(sheet('female'))).toBe(rows(sheet('male')));
    const h = sheet('female');
    MEAS_PLACES.forEach((p, i) => {
      expect(h).toContain(`aria-label="${p.name} in cm"`);
      expect(h).toContain(p.how);
      expect(h).toContain(`<span class="mnum" aria-hidden="true">${i + 1}</span>`);
    });
    expect(MEAS_PLACES.map((p) => p.name)).toEqual(['Waist', 'Hips', 'Chest', 'Upper arm', 'Thigh']);
    // The NHS method for the waist.
    expect(h).toContain('Midway between your lowest rib and the top of your hip bone, after breathing out.');
    // A landmark for the thigh and a chest line that can't read as a high-chest measure (final review S4).
    expect(MEAS_PLACES.find((p) => p.k === 'thigh')?.how).toBe(
      'Around the widest part, just below your bottom, standing. Same leg each time.',
    );
    expect(MEAS_PLACES.find((p) => p.k === 'chest')?.how).toBe(
      'Around the fullest part, tape under your arms and level.',
    );
  });
  it('follows the cm or inches setting, and starts from the day’s measurements in those units', () => {
    const h = sheet('female', (c) => {
      c.settings.units = { w: 'kg', h: 'cm', d: 'km', m: 'in' };
    });
    expect(h).toContain('aria-label="Waist in inches"');
    seedDocs(
      {},
      (c) => {
        c.settings.sex = 'female';
        c.settings.units = { w: 'kg', h: 'cm', d: 'km', m: 'in' };
      },
      log([measOf(MON, { waist: 81.3 })]),
    );
    expect(html('components/sheets/measure.tsx', 'MeasureSheet', { d: MON })).toMatch(/value="32"/);
  });
  it('draws in the page’s colours (dark and light) and never moves', () => {
    const css = src('app/styles.css');
    expect(css).toMatch(/\.mfig-line\{stroke:var\(--ink2\)/);
    expect(css).toMatch(/\.mfig-tape\{stroke:var\(--accent\)/);
    expect(css).toMatch(/\.mfig-badge text\{fill:var\(--accent-ink\)/);
    const fig = src('app/components/MeasureFigure.tsx');
    expect(fig).not.toMatch(/animate|transition/);
  });
});

describe('the Body log', () => {
  it('opens the sheet from Add measurements, lists all five, and has no Photos', () => {
    seedDocs({}, bodyOn, log([measOf(MON, { waist: 80, hips: 100.5, chest: 93.5, arm: 29, thigh: 56.5 })]));
    setUi({ date: '2026-12-14', sheet: null });
    const h = html('views/Progress.tsx', 'BodyLog');
    expect(h).toMatch(/aria-haspopup="dialog" aria-label="Add measurements for [^"]+">Add measurements</);
    for (const t of ['Waist', 'Hips', 'Chest', 'Thigh']) expect(h).toContain(`<th class="r">${t}</th>`);
    expect(h).toContain('<span aria-hidden="true">Arm</span><span class="sr">Upper arm</span>');
    expect(h).toMatch(/<td class="r num">56.5<\/td>/);
    expect(h).toContain('In cm.');
    expect(h).not.toMatch(/photo/i);
  });
  it('says Change measurements on a day that has them', () => {
    seedDocs({}, bodyOn, log([measOf(MON, { waist: 80 })]));
    setUi({ date: MON, sheet: null });
    expect(html('views/Progress.tsx', 'BodyLog')).toContain('>Change measurements<');
  });
});

describe('Progress', () => {
  it('shows the measurements’ changes with no waist-to-hip ratio or any other', () => {
    seedDocs(
      { [MON]: { brisk: 20 } },
      bodyOn,
      log([measOf(MON, { waist: 80, hips: 100 }), measOf('2026-12-14', { waist: 79, hips: 100.5, chest: 93 })]),
    );
    setUi({ range: 'all', date: '2026-12-14' });
    const h = html('views/Progress.tsx', 'Trends');
    expect(h).toContain('Measurements');
    expect(h).not.toMatch(/ratio/i);
    expect(h).not.toContain('Waist and hips');
    expect(h).toMatch(/<td>Waist<\/td><td class="r">80<\/td><td class="r">79<\/td>/);
    expect(src('app/lib/progress.ts')).not.toMatch(/ratio\s*[:=(]/);
  });
});

describe('Settings', () => {
  it('Track: “Body measurements”, with the five places and how often', () => {
    seedDocs();
    const h = html('views/settings/track.tsx', 'Track');
    expect(h).toContain('>Body measurements<');
    expect(h).toContain('Waist, hips, chest, upper arm and thigh, every 4 weeks');
    expect(h).not.toMatch(/photo/i);
  });
  it('the hub’s What you track row names measurements when they are on', async () => {
    const { trackValue } = (await import(
      /* @vite-ignore */ fileURLToPath(new URL('../../src/app/views/settings/track.tsx', import.meta.url))
    )) as { trackValue: () => string };
    seedDocs({}, bodyOn);
    expect(trackValue()).toMatch(/measurements$/);
    seedDocs();
    expect(trackValue()).not.toMatch(/measurements/);
  });
  it('Weigh-ins: the same switch, named the same', () => {
    seedDocs();
    const h = html('views/settings/track.tsx', 'WeighIns');
    expect(h).toContain('>Body measurements<');
    expect(h).not.toMatch(/photo|Waist and hips/i);
  });
  it('Privacy says nothing of photo dates', () => {
    seedDocs();
    expect(html('views/settings/privacy.tsx', 'Privacy')).not.toMatch(/dates you took photos/);
  });
});

describe('set-up: Body measurements beside the weigh-ins, never ticked to start', () => {
  const calc = (p: Partial<F.DietDraft> = {}): F.DietDraft => ({
    ...F.dietDraft(),
    diet: 'any',
    allergens: [],
    food: 'day',
    targets: 'calc',
    age: 30,
    height: 170,
    weight: 70,
    day: 'sit',
    sessions: 1,
    aim: 'keep',
    ...p,
  });
  const ask =
    /role="checkbox" aria-checked="false"[^>]*><span class="lbl"><b id="[^"]+">Body measurements<\/b><small id="[^"]+">Waist, hips, chest, upper arm and thigh, every 4 weeks<\/small>/;
  it('under the weigh-in question on Your targets', () => {
    seedDocs({}, (c) => {
      c.settings.sex = 'female';
    });
    const h = html('views/setup/DietStep.tsx', 'DietStep', { page: 'calc-result', d: calc(), set: () => {} });
    expect(h).toMatch(ask);
    expect(h.indexOf('How often do you want to weigh in?')).toBeLessThan(h.indexOf('>Body measurements<'));
  });
  it('without the calculator, on Nutrition’s page itself; with it, only beside the weigh-ins', () => {
    seedDocs();
    const own = html('views/setup/DietStep.tsx', 'DietStep', {
      page: 'diet-main',
      d: calc({ food: 'meals', targets: null }),
      set: () => {},
    });
    expect(own).toMatch(ask);
    const withCalc = html('views/setup/DietStep.tsx', 'DietStep', { page: 'diet-main', d: calc(), set: () => {} });
    expect(withCalc).not.toContain('>Body measurements<');
  });
  it('on the slim first run’s What you eat with Tick meals (it asks no goal, so Nutrition ends there)', () => {
    seedDocs();
    const meals = html('views/setup/QuickSteps.tsx', 'QuickFood', { d: calc({ food: 'meals' }), set: () => {} });
    expect(meals).toMatch(ask);
    const aims = html('views/setup/QuickSteps.tsx', 'QuickFood', { d: calc({ food: 'aims' }), set: () => {} });
    expect(aims).not.toContain('>Body measurements<');
  });
  it('at the end of the slim first run’s Your targets', () => {
    seedDocs({}, (c) => {
      c.settings.sex = 'male';
    });
    expect(html('views/setup/QuickSteps.tsx', 'QuickTargets', { d: calc(), set: () => {} })).toMatch(ask);
  });
  it('saved as ticked, and left as it was when not answered', () => {
    seedDocs({}, (c) => {
      c.settings.sex = 'female';
    });
    F._resetFlowForTest();
    expect(F.saveArea('diet', calc({ weigh: 'never', keep: false, body: true }))).toBeNull();
    expect(cfg().settings.track.body).toBe(true);
    expect(F.saveArea('diet', calc({ weigh: 'never', keep: false, body: false }))).toBeNull();
    expect(cfg().settings.track.body).toBe(false);
    expect(F.saveArea('diet', calc({ weigh: 'never', keep: false }))).toBeNull();
    expect(cfg().settings.track.body).toBe(false);
    expect(body().meas).toEqual([]);
  });
  it('a first set-up starts unticked; opening Nutrition again starts from what was saved', () => {
    seedDocs({}, (c) => {
      c.settings.sex = 'female';
    });
    F._resetFlowForTest();
    expect(F.draftOf('diet').body ?? false).toBe(false);
    expect(F.saveArea('diet', calc({ weigh: 'never', keep: false, body: true }))).toBeNull();
    F._resetFlowForTest();
    expect(F.draftOf('diet').body).toBe(true);
  });
});

describe('review fixes (batch F review, 29 Dec)', () => {
  const none: MeasIn = { waist: null, hips: null, chest: null, arm: null, thigh: null };
  it('saving untouched in inches keeps the stored cm (28 stays 28); an edited box is worked out from inches', () => {
    const was = measOf(MON, { arm: 28, thigh: 56, waist: 72.8 });
    const start = boxesFrom(was, 'in');
    expect(start.arm).toBe('11');
    expect(boxesToCm(start, start, was, 'in')).toEqual({ ...none, arm: 28, thigh: 56, waist: 72.8 });
    expect(boxesToCm({ ...start, arm: '11.5' }, start, was, 'in')).toEqual({
      ...none,
      arm: 29.2,
      thigh: 56,
      waist: 72.8,
    });
  });
  it('inches typed are kept as cm', () => {
    const start = boxesFrom(undefined, 'in');
    expect(boxesToCm({ ...start, waist: '32' }, start, undefined, 'in')).toEqual({ ...none, waist: 81.3 });
    expect(boxesToCm({ ...start, waist: '81.5' }, start, undefined, 'cm')).toEqual({ ...none, waist: 81.5 });
  });
  it('only an emptied box clears; 0, a minus or more than 500 cm is refused, naming the box', () => {
    const was = measOf(MON, { waist: 72.8, hips: 98 });
    const start = boxesFrom(was, 'cm');
    expect(boxesToCm({ ...start, waist: '' }, start, was, 'cm')).toEqual({ ...none, hips: 98 });
    expect(boxesToCm({ ...start, waist: '-5' }, start, was, 'cm').waist).toBe(-5);
    expect(measProblem({ ...none, waist: -5, hips: 98 })).toEqual({ k: 'waist', problem: 'Check your waist' });
    expect(measProblem({ ...none, arm: 0 })).toEqual({ k: 'arm', problem: 'Check your upper arm' });
    expect(measProblem({ ...none, chest: 501 })).toEqual({ k: 'chest', problem: 'Check your chest' });
    expect(measProblem({ ...none, thigh: Number.NaN })).toEqual({ k: 'thigh', problem: 'Check your thigh' });
    expect(measProblem(none)).toEqual({ problem: 'Enter at least one measurement' });
    expect(measProblem({ ...none, waist: 80 })).toBeNull();
  });
  it('a refused save keeps what was there; changing a day’s measurements offers Undo, a first set is only read out', () => {
    seedDocs({}, bodyOn, log([measOf(MON, { waist: 72.8 })]));
    ui.closeToast();
    expect(A.addMeasure(MON, { ...none, waist: -5 })).toBe(false);
    expect(body().meas).toEqual([measOf(MON, { waist: 72.8 })]);
    expect(A.addMeasure(MON, { ...none, waist: 72 })).toBe(true);
    expect(ui.toastMsg).toBe('Measurements changed');
    expect(ui.toastUndo).not.toBeNull();
    ui.toastUndo?.();
    expect(body().meas).toEqual([measOf(MON, { waist: 72.8 })]);
    ui.closeToast();
    expect(A.addMeasure('2026-12-14', { ...none, hips: 99 })).toBe(true);
    expect(ui.toastMsg).toBe('');
    expect(ui.saidMsg).toBe('Measurements saved');
  });
  it('the sheet removes a day’s measurements; the Body log opens each row’s sheet from its date, with no × column', () => {
    seedDocs({}, bodyOn, log([measOf(MON, { waist: 80 })]));
    expect(html('components/sheets/measure.tsx', 'MeasureSheet', { d: MON })).toContain('>Remove these measurements<');
    expect(html('components/sheets/measure.tsx', 'MeasureSheet', { d: '2026-12-14' })).not.toContain('Remove these');
    setUi({ date: '2026-12-14', sheet: null });
    const h = html('views/Progress.tsx', 'BodyLog');
    expect(h).toMatch(/aria-haspopup="dialog" aria-label="Change measurements for [^"]+"[^>]*>[^<]*Nov</);
    expect(h).not.toContain('Remove measurements for');
    // The table's box scrolls from the keyboard, named by the section's heading.
    expect(h).toMatch(/<div class="scroll" tabindex="0" role="region" aria-labelledby="blm-h">/);
  });
  it('Nutrition set up on its tab asks too, unticked', () => {
    seedDocs();
    const h = html('views/setup/AreaSetup.tsx', 'AreaSetup', { area: 'diet' });
    expect(h).toMatch(/role="checkbox" aria-checked="false"[^>]*><span class="lbl"><b id="[^"]+">Body measurements</);
  });
  it('the slim first run asks under 18 too (own numbers or No goal in place of the calculator)', () => {
    seedDocs({}, (c) => {
      c.settings.sex = 'female';
    });
    const d = { ...F.dietDraft(), age: 16, diet: 'any' as const, allergens: [] };
    const h = html('views/setup/QuickSteps.tsx', 'QuickTargets', { d, set: () => {} });
    expect(h).not.toContain('Height (cm)');
    expect(h).toMatch(/role="checkbox" aria-checked="false"[^>]*><span class="lbl"><b id="[^"]+">Body measurements</);
  });
  it('the server keeps no entry with nothing in it, and takes 0 or a minus as not measured', () => {
    const b = cleanBody({ meas: [{ d: MON, waist: -5, hips: 98 }, { d: '2026-12-14' }] });
    expect(b.meas).toEqual([measOf(MON, { hips: 98 })]);
  });
});
