// Settings' top bar (owner, 15 Dec): "‹ You" and Done both closed Settings back to You, so Done went. The back button
// is the one way out, as on every other page; Escape still closes it.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { back, backTitle, closeSettings, setUi, ui } from '../../src/app/lib/ui.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { MON, useDocs } from '../fixtures.ts';

type Screen = FunctionComponent;
let SettingsBar: Screen;
const TODAY = addD(MON, 30);

beforeAll(async () => {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL('../../src/app/components/NavBar.tsx', import.meta.url))
  )) as Record<string, Screen>;
  SettingsBar = m.SettingsBar as Screen;
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T10:00:00`));
  useDocs();
});
afterEach(() => {
  vi.useRealTimers();
  setUi({ tab: 'today', settings: false, morePage: null });
});

describe("Settings' top bar", () => {
  it('has the way back to You and no Done', () => {
    setUi({ tab: 'you', settings: true, morePage: null });
    const h = renderToStaticMarkup(createElement(SettingsBar));
    expect(h).toContain('aria-label="Back to You"');
    // A bare chevron, as every other page has (readiness P9): no "You" beside it.
    expect(h).toContain('<button type="button" class="iconbtn" aria-label="Back to You">');
    expect(h).not.toContain('<span aria-hidden="true">You</span>');
    expect(h).toContain('>Settings</h1>');
    expect(h).not.toContain('Done');
    // The title stays centred: the end of the bar is still there, empty.
    expect(h).toContain('<span class="trail"></span>');
  });
  it('goes back to You from the Settings hub', () => {
    setUi({ tab: 'you', settings: true, morePage: null });
    expect(backTitle()).toBe('You');
    back();
    expect([ui.settings, ui.morePage, ui.tab]).toEqual([false, null, 'you']);
  });
  it('Escape on the hub goes to You too, even opened from a link over another tab (review, 15 Dec)', () => {
    setUi({ tab: 'today', settings: true, morePage: null });
    expect(backTitle()).toBe('You');
    closeSettings();
    expect([ui.settings, ui.tab]).toEqual([false, 'you']);
  });
  it("Escape on a tab's page still goes to that tab", () => {
    setUi({ tab: 'food', settings: true, morePage: 'recipes' });
    closeSettings();
    expect([ui.settings, ui.tab]).toEqual([false, 'food']);
  });
});
