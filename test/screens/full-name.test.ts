// Settings → Your name (the owner, 15 Dec): the name as given on About you, first and last, not just the first. The
// greeting on Today still uses the first name. Made-up people only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as A from '../../src/app/lib/actions.ts';
import { displayName, fullName } from '../../src/app/lib/areas.ts';
import { cfg, _setDocsForTest } from '../../src/app/lib/docs.ts';
import { finishFirstRun } from '../../src/app/lib/firstrun.ts';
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
  await load('views/You.tsx', 'YouTab');
  await load('components/sheets/settings.tsx', 'SettingSheet');
});
beforeEach(() => {
  setUi({ settings: false, morePage: null, tab: 'today', sheet: null });
});
const named = (first: string, last: string): void =>
  useDocs({}, (c) => {
    c.settings.name = first;
    c.settings.lastName = last;
  });

describe('your full name', () => {
  it('is the first and last name together; the first alone when there is no last', () => {
    named('Robin', 'Kerr');
    expect(fullName()).toBe('Robin Kerr');
    expect(displayName()).toBe('Robin');
    named('Robin', '');
    expect(fullName()).toBe('Robin');
    useDocs();
    expect(fullName()).toBe('');
  });
  it('Settings → Your name shows it whole, and You shows it whole', () => {
    named('Robin', 'Kerr');
    setUi({ settings: true, morePage: null });
    expect(html('More')).toMatch(/Your name.*Robin Kerr/s);
    setUi({ settings: false, tab: 'you' });
    expect(html('YouTab')).toContain('>Robin Kerr<');
  });
  it('the sheet asks for both, as About you does, and saves both, once', () => {
    useDocs();
    const h = html('SettingSheet', { k: 'name' });
    expect(h).toContain('First name');
    expect(h).toContain('Last name');
    A.setName('  Sam ', ' Hale ');
    expect(cfg().settings.name).toBe('Sam');
    expect(cfg().settings.lastName).toBe('Hale');
    A.setName('Sam', '');
    expect(fullName()).toBe('Sam Hale');
    useDocs();
    A.setName('Sam', '');
    expect(fullName()).toBe('Sam');
  });
  it('the first run keeps the last name too', async () => {
    _setDocsForTest({});
    const ok = await finishFirstRun(
      {
        first: 'Robin',
        last: 'Kerr',
        handle: 'robin_kerr',
        sex: 'male',
        born: '1996-03',
        areas: { exercise: true, study: false, diet: false, planner: false },
        pic: null,
      },
      false,
      { saveProfile: async () => true, savePic: async () => true, makePic: async () => null },
    );
    expect(ok).toBe(true);
    expect(fullName()).toBe('Robin Kerr');
  });
  it('a plan from before the last name was kept takes it from the Friends name', () => {
    useDocs({}, (c) => {
      c.settings.name = 'Robin';
    });
    expect(fullName(cfg(), 'Robin Kerr')).toBe('Robin Kerr');
    expect(fullName(cfg(), 'Sam Hale')).toBe('Robin');
    named('Robin', '');
    expect(fullName(cfg(), 'Robin Kerr')).toBe('Robin');
  });
  it('the sheet keeps About you’s lengths and lets the phone fill in the names', () => {
    named('Robin', 'Kerr');
    const h = html('SettingSheet', { k: 'name' });
    expect(h).toContain('maxLength="19" autoComplete="given-name"');
    expect(h).toContain('maxLength="20" autoComplete="family-name"');
  });
});
