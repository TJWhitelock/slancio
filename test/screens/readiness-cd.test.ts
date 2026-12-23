// Readiness review, batches C and D (23 Dec): set-up and Settings consistency, wording and housekeeping. Made-up
// people only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cfg } from '../../src/app/lib/docs.ts';
import { setUi } from '../../src/app/lib/ui.ts';
import { useDocs } from '../fixtures.ts';

const V: Record<string, FunctionComponent<Record<string, unknown>>> = {};
async function load(file: string, name: string): Promise<void> {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
  )) as Record<string, FunctionComponent<Record<string, unknown>>>;
  V[name] = m[name] as FunctionComponent<Record<string, unknown>>;
}
const html = (name: string, p: Record<string, unknown> = {}): string =>
  renderToStaticMarkup(createElement(V[name] as FunctionComponent<Record<string, unknown>>, p));
beforeAll(async () => {
  await load('views/settings/index.tsx', 'More');
  await load('components/sheets/settings.tsx', 'SettingSheet');
}, 120_000);
beforeEach(() => {
  setUi({ settings: false, morePage: null, tab: 'today', sheet: null });
});

describe('R2: Your name, Sex and Born on a plan made before About you', () => {
  it('not set: each row opens its one-value sheet', () => {
    useDocs();
    setUi({ settings: true, morePage: null });
    const h = html('More');
    for (const [t, opener] of [
      ['Your name', 'st-name'],
      ['Sex', 'st-sex'],
      ['Born', 'st-born'],
    ])
      expect(h, t).toMatch(new RegExp(`<button[^>]*aria-haspopup="dialog" data-opener="${opener}"[^>]*>.*?>${t}<`));
  });
  it('once set: values to read, with no button', () => {
    useDocs({}, (c) => {
      c.settings.name = 'Robin';
      c.settings.sex = 'female';
      c.settings.born = '1996-03';
    });
    setUi({ settings: true, morePage: null });
    const h = html('More');
    for (const o of ['st-name', 'st-sex', 'st-born']) expect(h, o).not.toContain(`data-opener="${o}"`);
    expect(h).toMatch(/>Sex<\/span><\/span><span class="val num">Female</);
    expect(h).toMatch(/>Born<\/span><\/span><span class="val num">March 1996</);
  });
  it('the Sex sheet offers Female and Male only', () => {
    useDocs();
    const h = html('SettingSheet', { k: 'sex' });
    expect(h).toContain('>Female<');
    expect(h).toContain('>Male<');
    expect(h).not.toContain('Prefer not to say');
  });
  it('the Born sheet asks the month and year, and is set once', () => {
    useDocs();
    const h = html('SettingSheet', { k: 'born' });
    expect(h).toContain('Born');
    expect(h).toContain('Not set');
    expect(cfg().settings.born).toBeUndefined();
  });
});
