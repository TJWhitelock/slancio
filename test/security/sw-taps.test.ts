// Batch J (Tom, 28 Dec): a tapped reminder opens where it belongs, in the service worker: a workout's Exercise, a study
// block's Study, a meal's Nutrition, the rest Today; with the app already open, it goes there too (not only to the
// front on whatever tab it was). Friends' taps as before. Only the app's own addresses.
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reminderHome } from '../../src/shared/notes.ts';
import { sentTab } from '../../src/app/lib/notify.ts';

const SW = fileURLToPath(new URL('../../src/sw.ts', import.meta.url)),
  ORIGIN = 'https://slancio.example';
type Listener = (e: unknown) => void;
let listeners: Record<string, Listener>;
let shown: { title: string; data: { url: string } }[];
let went: string[];
let opened: string[];
let open: { url: string; focus: () => Promise<void>; navigate: (u: string) => Promise<void> }[];

beforeEach(async () => {
  vi.resetModules();
  listeners = {};
  shown = [];
  went = [];
  opened = [];
  open = [];
  vi.stubGlobal('self', {
    addEventListener: (t: string, f: Listener) => {
      listeners[t] = f;
    },
    location: { origin: ORIGIN },
    skipWaiting: async () => undefined,
    registration: {
      showNotification: async (title: string, o: { data: { url: string } }) => void shown.push({ title, data: o.data }),
    },
    clients: {
      matchAll: async () => open,
      openWindow: async (u: string) => void opened.push(u),
    },
  });
  await import(/* @vite-ignore */ SW);
});

/** A push with this message: the address its notification will open. */
async function pushed(m: unknown): Promise<string> {
  let p: Promise<unknown> | undefined;
  listeners.push?.({ data: { json: () => m }, waitUntil: (x: Promise<unknown>) => void (p = x) });
  await p;
  return shown.at(-1)?.data.url ?? '';
}
/** Taps the last notification shown. */
async function tap(): Promise<void> {
  let p: Promise<unknown> | undefined;
  listeners.notificationclick?.({
    notification: { close: () => undefined, data: shown.at(-1)?.data },
    waitUntil: (x: Promise<unknown>) => void (p = x),
  });
  await p;
}

describe('a tapped reminder opens where it belongs', () => {
  it('a workout Exercise, study Study, a meal Nutrition, the rest Today; two at once go by the first', async () => {
    expect(await pushed({ k: 'w', a: '18:00' })).toBe('/#exercise');
    expect(await pushed({ k: 'y', a: '19:00' })).toBe('/#study');
    for (const k of ['b', 'ma', 'l', 's', 'd', 'me']) expect(await pushed({ k }), k).toBe('/#diet');
    for (const k of ['m', 'mg', 'e', 'h']) expect(await pushed({ k }), k).toBe('/#today');
    expect(await pushed({ k: '+', x: [{ k: 'w', a: '18:00' }, { k: 'd' }] })).toBe('/#exercise');
    expect(await pushed({ k: '+', x: [{ k: 'd' }, { k: 'w', a: '18:00' }] })).toBe('/#diet');
    // A follow request opens Friends; "New on your posts" (kudos and comments together) opens Notifications.
    expect(await pushed({ k: 'fr' })).toBe('/#friends');
    expect(await pushed({ k: 'fp' })).toBe('/#friends/notifications');
    expect(shown.at(-1)?.title).toBe('New on your posts');
    // The old kinds, and a message that can't be read, open the app's start.
    expect(await pushed({ k: 'fk', p: 'a'.repeat(16) })).toBe('/');
    expect(await pushed({ k: 'nonsense' })).toBe('/');
  });
  it('with the app open on another tab, it goes there; with none open, it opens there', async () => {
    const focused: string[] = [];
    open = [
      {
        url: `${ORIGIN}/#feed`,
        focus: async () => void focused.push('feed'),
        navigate: async (u: string) => void went.push(u),
      },
    ];
    await pushed({ k: 'd' });
    await tap();
    expect(focused).toEqual(['feed']);
    expect(went).toEqual(['/#diet']);
    await pushed({ k: 'm' });
    await tap();
    expect(went).toEqual(['/#diet', '/#today']);
    open = [];
    await pushed({ k: 'y', a: '19:00' });
    await tap();
    expect(opened).toEqual(['/#study']);
  });
  it('the app’s list of reminders sent opens the same tabs', () => {
    const slug = { gym: 'exercise', study: 'study', food: 'diet', today: 'today' } as const;
    for (const k of ['w', 'y', 'b', 'ma', 'l', 's', 'd', 'me', 'm', 'mg', 'e', 'h', 'x'])
      expect(`/#${slug[sentTab(k)]}`, k).toBe(reminderHome(k));
  });
});
