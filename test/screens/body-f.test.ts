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
import { MEAS_PLACES, MEAS_POINTS } from '../../src/app/lib/measures.ts';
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
  'views/settings/track.tsx',
  'views/settings/privacy.tsx',
  'views/settings/data.tsx',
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
