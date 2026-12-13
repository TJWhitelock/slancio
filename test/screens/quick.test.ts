// Phase 12, quick fixes: plain hours and minutes, a sensible class label, honest privacy wording, app colours that
// match, and the screen kept awake during a workout.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { hm } from '../../src/shared/model/dates.ts';
import { LOOKS } from '../../src/shared/model/defaults.ts';
import { classesLabel, classNoun, hasBloods } from '../../src/app/lib/plan.ts';
import { cleanBody } from '../../src/shared/model/validate.ts';
import { _setDocsForTest } from '../../src/app/lib/docs.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { holdScreen } from '../../src/app/lib/wake.ts';

describe('hours and minutes', () => {
  it('says "1 h 15 min", never "1.3 h"', () => {
    expect(hm(75)).toBe('1 h 15 min');
    expect(hm(60)).toBe('1 h');
    expect(hm(45)).toBe('45 min');
    expect(hm(0)).toBe('0 min');
    expect(hm(150)).toBe('2 h 30 min');
    expect(hm(89.6)).toBe('1 h 30 min'); // whole minutes
  });
  it('is used everywhere study time is shown', () => {
    for (const f of [
      'src/app/views/Study.tsx',
      'src/app/views/Today.tsx',
      'src/app/components/sheets/day.tsx',
      'src/app/views/Progress.tsx',
    ])
      expect(readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8'), f).not.toMatch(/\bhrs\(/);
  });
});

describe('class label', () => {
  it('says "Classes a week" when no class name is set, and "Barre classes a week" when one is', () => {
    const c = defaultCfg();
    c.settings.className = '';
    _setDocsForTest({ cfg: { t: 1, data: c } });
    expect(classesLabel()).toBe('Classes a week');
    c.settings.className = 'Barre';
    _setDocsForTest({ cfg: { t: 1, data: c } });
    expect(classesLabel()).toBe('Barre classes a week');
    c.settings.className = 'Class'; // the name a plan gets when none was given
    _setDocsForTest({ cfg: { t: 1, data: c } });
    expect(classesLabel()).toBe('Classes a week');
    expect(classNoun()).toBe('class'); // "Log class", not "Log Class class"
    c.settings.className = 'Barre';
    _setDocsForTest({ cfg: { t: 1, data: c } });
    expect(classNoun()).toBe('Barre class');
  });
});

describe('privacy wording', () => {
  // Blood results are a feature that is off unless switched on, so the copy only mentions them when it is on.
  for (const f of [
    'src/app/views/settings/privacy.tsx',
    'src/app/views/settings/data.tsx',
    'src/app/components/sheets/account.tsx',
  ])
    it(`${f} only mentions blood results when that feature is on`, () => {
      const lines = readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8').split('\n');
      lines.forEach((l, i) => {
        if (!/blood results/i.test(l)) return;
        // The words sit in a choice made on hasBloods() (or a value taken from it) on this line or just above.
        expect(lines.slice(Math.max(0, i - 3), i + 1).join(' '), `${f}:${i + 1}`).toMatch(/hasBloods\(\)|\bbloods\b/);
      });
    });
});

describe('blood results are mentioned when there are any', () => {
  it('follows the feature switch, or results already stored', () => {
    const c = defaultCfg();
    _setDocsForTest({ cfg: { t: 1, data: c }, body: { t: 1, data: { ...cleanBody({}), bloods: [] } } });
    expect(hasBloods()).toBe(false);
    _setDocsForTest({
      cfg: { t: 1, data: c },
      body: { t: 1, data: { ...cleanBody({}), bloods: [{ d: '2026-11-01', k: 'ferritin', v: 40 }] as never } },
    });
    expect(hasBloods()).toBe(true);
  });
});

describe('app colours', () => {
  it('opens on the same background the app uses, with no flash of another colour', () => {
    const m = JSON.parse(readFileSync(new URL('../../public/manifest.webmanifest', import.meta.url), 'utf8')) as {
      background_color: string;
      theme_color: string;
    };
    expect(m.background_color).toBe(LOOKS.berry.tokens.bg);
    expect(m.theme_color).toBe(LOOKS.berry.tokens.bg);
  });
});

describe('screen kept awake during a workout', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  it('asks for a wake lock, and lets it go when the workout ends', async () => {
    const release = vi.fn(async () => undefined);
    const request = vi.fn(async () => ({ release, released: false, addEventListener: () => undefined }));
    vi.stubGlobal('navigator', { wakeLock: { request } });
    const stop = holdScreen();
    await vi.waitFor(() => expect(request).toHaveBeenCalledWith('screen'));
    stop();
    await vi.waitFor(() => expect(release).toHaveBeenCalled());
  });
  it('asks again when the app comes back into view, and stops listening once let go', async () => {
    const listeners: Record<string, () => void> = {};
    const doc = {
      visibilityState: 'visible',
      addEventListener: vi.fn((t: string, f: () => void) => {
        listeners[t] = f;
      }),
      removeEventListener: vi.fn(),
    };
    vi.stubGlobal('document', doc);
    const made: { release: ReturnType<typeof vi.fn>; released: boolean }[] = [];
    const request = vi.fn(async () => {
      const l = { release: vi.fn(async () => undefined), released: false };
      made.push(l);
      return l;
    });
    vi.stubGlobal('navigator', { wakeLock: { request } });
    const stop = holdScreen();
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1));
    // The phone dropped it while the app was in the background; back in view, it is asked for again.
    const first = made[0];
    if (first) first.released = true;
    doc.visibilityState = 'hidden';
    listeners.visibilitychange?.();
    expect(request).toHaveBeenCalledTimes(1); // not while hidden
    doc.visibilityState = 'visible';
    listeners.visibilitychange?.();
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
    // Still held: coming back into view again doesn't ask twice.
    listeners.visibilitychange?.();
    expect(request).toHaveBeenCalledTimes(2);
    stop();
    expect(doc.removeEventListener).toHaveBeenCalledWith('visibilitychange', listeners.visibilitychange);
    await vi.waitFor(() => expect(made[1]?.release).toHaveBeenCalled());
  });
  it('lets go of a lock that arrives after the workout has already ended', async () => {
    vi.stubGlobal('document', { visibilityState: 'visible', addEventListener: vi.fn(), removeEventListener: vi.fn() });
    let resolve: (l: { release: () => Promise<void> }) => void = () => undefined;
    const release = vi.fn(async () => undefined);
    vi.stubGlobal('navigator', {
      wakeLock: { request: () => new Promise<{ release: () => Promise<void> }>((r) => (resolve = r)) },
    });
    const stop = holdScreen();
    stop(); // ended before the phone answered
    resolve({ release });
    await vi.waitFor(() => expect(release).toHaveBeenCalled());
  });
  it('does nothing on a phone without wake lock', () => {
    vi.stubGlobal('navigator', {});
    expect(() => holdScreen()()).not.toThrow();
  });
});
