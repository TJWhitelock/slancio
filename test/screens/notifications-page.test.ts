// Notification settings (owner, 17 Dec): the page renamed from Reminders, rows that say what they are, study's timing
// as a chip, the saved state shown while it checks (no grey flash), and the bell on Home only, at the end of the bar.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { REMIND } from '../../src/app/lib/storage.ts';
import { PAGES, setUi, type TabName } from '../../src/app/lib/ui.ts';
import { useDocs } from '../fixtures.ts';

type Screen = FunctionComponent<Record<string, unknown>>;
const V: Record<string, Screen> = {};
async function load(file: string, name: string): Promise<void> {
  const m = (await import(
    /* @vite-ignore */ fileURLToPath(new URL(`../../src/app/${file}`, import.meta.url))
  )) as Record<string, Screen>;
  V[name] = m[name] as Screen;
}
const html = (name: string): string => renderToStaticMarkup(createElement(V[name] as Screen));
const text = (h: string): string =>
  h
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const src = (f: string): string => readFileSync(fileURLToPath(new URL(`../../src/app/${f}`, import.meta.url)), 'utf8');
/** The top bar's buttons, in order, by what they open. */
const openers = (h: string): string[] => [...h.matchAll(/data-opener="([^"]+)"/g)].map((m) => m[1] ?? '');

beforeAll(async () => {
  await load('components/TopBar.tsx', 'TopBar');
  await load('views/settings/notify.tsx', 'Notify');
});
beforeEach(() => {
  useDocs();
});

describe('the bell: on Home only (Today and Feed), the last button on the bar', () => {
  it('Today and Feed end with the bell', () => {
    for (const tab of ['today', 'feed'] as const) {
      setUi({ tab });
      const o = openers(html('TopBar'));
      expect(o.at(-1), tab).toBe('tb-bell');
      expect(
        o.filter((x) => x === 'tb-bell'),
        tab,
      ).toHaveLength(1);
    }
  });
  it('the other tabs have no bell', () => {
    for (const tab of ['gym', 'study', 'food', 'you'] as TabName[]) {
      setUi({ tab });
      expect(openers(html('TopBar')), tab).not.toContain('tb-bell');
    }
  });
});

describe('Settings › Notifications', () => {
  // Tom, 28 Dec: nothing pre-filled. A switch opens its time wheels (or its choices) with nothing chosen.
  it('nothing pre-filled: no clock time, lead or timing written in as a reminder’s first value', () => {
    for (const f of ['views/settings/notify.tsx', 'lib/notify.ts'])
      expect(src(f).match(/'([01]\d|2[0-3]):[0-5]\d'/g), f).toBeNull();
    const page = src('views/settings/notify.tsx');
    expect(page).not.toMatch(/work: ready\.work \? null : \d+/);
    expect(page).not.toMatch(/study: ready\.study === null \? 0/);
    expect(page).toContain('setOff: !validTime(picked)');
  });
  it('Friends: says what is sent, as the server drops a second one within the hour (final review, nit 5)', () => {
    const page = src('views/settings/notify.tsx');
    expect(page).toContain('<small>At most one notification an hour for kudos and comments.</small>');
    expect(page).not.toContain('come together');
  });
  it('is called Notifications in Settings (batch D, Tom’s review item 28), as the bell’s page is', () => {
    expect(PAGES.notify).toBe('Notifications');
    expect(PAGES.notifications).toBe('Notifications');
  });
  it('while it checks: the main switch as this phone last saved it, not greyed, the check said only to a screen reader', () => {
    const h = html('Notify');
    expect(text(h)).toContain('Notifications on this phone');
    expect(h).not.toMatch(/class="ntfpage checking"/);
    expect(h).toMatch(/<p class="sr" role="status">Checking this phone…<\/p>/);
    // What it shows while checking is what this phone saved (lib/notify.ts), not "all off".
    expect(src('views/settings/notify.tsx')).toMatch(/checking \? \{ k: 'ready' as const, \.\.\.savedReminders\(\) \}/);
  });
  it('rows that say what they are: no "Morning", "Evening" or "Before study"; study’s timing is a chip', () => {
    const s = src('views/settings/notify.tsx');
    for (const w of [
      'Today’s plan',
      'Anything left to tick',
      'Before each workout',
      'Each study block',
      'At the start',
    ])
      expect(s, w).toContain(w);
    for (const w of ['label="Morning"', 'label="Evening"', 'Before study', 'Also 10 minutes before'])
      expect(s, w).not.toContain(w);
  });
  it('no "Reminders" left as a page name anywhere a person reads it', () => {
    for (const f of [
      'views/Today.tsx',
      'components/sheets/iphone.tsx',
      'components/sheets/account.tsx',
      'views/settings/privacy.tsx',
      'views/settings/notify.tsx',
    ])
      expect(src(f), f).not.toMatch(/in Reminders|› Reminders|and Reminders|>Reminders|'Reminders /);
  });
});

describe('meal reminders follow the eating times (22 Dec)', () => {
  it('a row for each meal eaten now, named as the day names them', async () => {
    const { mealRows, mealsToSend } = await import('../../src/app/lib/notify.ts');
    expect(src('views/settings/notify.tsx')).toContain('{mealRows().map((m) => {');
    useDocs({}, (c) => {
      c.settings.eats = 6;
    });
    expect(mealRows()).toEqual([
      { k: 'breakfast', t: 'Breakfast' },
      { k: 'amsnack', t: 'Morning snack' },
      { k: 'lunch', t: 'Lunch' },
      { k: 'snack', t: 'Afternoon snack' },
      { k: 'dinner', t: 'Dinner' },
      { k: 'evesnack', t: 'Evening snack' },
    ]);
    useDocs();
    expect(mealRows().map((r) => r.t)).toEqual(['Breakfast', 'Lunch', 'Snack', 'Dinner']);
    useDocs({}, (c) => {
      c.settings.eats = 3;
    });
    expect(mealRows().map((r) => r.t)).toEqual(['Breakfast', 'Lunch', 'Dinner']);
    // A reminder for a snack no longer eaten is kept but not sent (Q20).
    expect(mealsToSend({ breakfast: '08:00', snack: '16:00', amsnack: '10:30' })).toEqual({ breakfast: '08:00' });
    useDocs({}, (c) => {
      c.settings.eats = 5;
    });
    expect(mealsToSend({ breakfast: '08:00', snack: '16:00', amsnack: '10:30', evesnack: '21:00' })).toEqual({
      breakfast: '08:00',
      snack: '16:00',
      amsnack: '10:30',
    });
  });
});

describe('a reminder only for a snack no longer eaten (review, 22 Dec)', () => {
  function fakeStorage(): Storage {
    const m = new Map<string, string>();
    return {
      get length() {
        return m.size;
      },
      key: (i: number) => [...m.keys()][i] ?? null,
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
      clear: () => m.clear(),
    };
  }
  /** This phone saved only a morning snack's reminder, which isn't sent at 4 a day, so the server has no row. */
  const savedOnlyKept = (paused: boolean): void =>
    localStorage.setItem(
      REMIND,
      JSON.stringify({ account: '', endpoint: 'https://push.example/e1', meals: { amsnack: '10:30' }, paused }),
    );
  beforeEach(() => {
    vi.stubGlobal('localStorage', fakeStorage());
    useDocs();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  it('the main switch reads Off: nothing is sent', () => {
    savedOnlyKept(false);
    expect(html('Notify')).toMatch(/aria-checked="false"[^>]*aria-labelledby="ntf-on"/);
  });
  it('switched off, it stays off after a reload: paused comes back from this phone when the server has no row', async () => {
    savedOnlyKept(true);
    const sub = { endpoint: 'https://push.example/e1', options: {} };
    const reg = { pushManager: { getSubscription: async () => sub } };
    vi.stubGlobal('navigator', {
      userAgent: 'test',
      platform: 'Linux',
      maxTouchPoints: 0,
      serviceWorker: { ready: Promise.resolve(reg) },
    });
    vi.stubGlobal('Notification', { permission: 'granted' });
    vi.stubGlobal('window', { PushManager: {}, Notification: {} });
    vi.stubGlobal('fetch', async (path: string) =>
      Response.json(path === '/api/push/key' ? { key: 'AAAA' } : { sub: null }),
    );
    const { loadReminders } = await import('../../src/app/lib/notify.ts');
    expect(await loadReminders()).toMatchObject({ k: 'ready', meals: { amsnack: '10:30' }, paused: true });
  });
});

describe('habit reminders: at their time, ticked or not (Tom, 28 Dec)', () => {
  beforeEach(() => {
    const m = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
    });
    localStorage.setItem(
      REMIND,
      JSON.stringify({ account: '', endpoint: 'https://push.example/e1', habits: { rd: '20:00' }, paused: false }),
    );
    useDocs({}, (c) => {
      c.settings.track.habits = true;
      c.habits = [{ k: 'rd', label: 'Read', start: 'read', size: 10 }];
    });
  });
  afterEach(() => vi.unstubAllGlobals());
  it('the habit row says when it comes, and no longer "if not done"', () => {
    const h = html('Notify'),
      t = text(h);
    expect(t).toContain('At this time each day, ticked or not.');
    expect(t).not.toMatch(/isn’t ticked by|if not done/);
    expect(h).not.toMatch(/if not done/);
    expect(h).toContain('aria-label="Read: remind me"');
  });
});
