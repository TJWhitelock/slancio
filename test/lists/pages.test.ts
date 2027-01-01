// Shopping lists' pages (31 Dec, owner's mockup A), as drawn: Lists with an invite and your lists; one list in the order added
// with "In the trolley" last and "Clear ticked" in its bar; who added each item only on a shared list; the addresses;
// You's Lists row; Nutrition's basket. Made-up people and items only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { hashOf, parseHash, setUi, showLists, ui } from '../../src/app/lib/ui.ts';
import { _resetListsForTest } from '../../src/app/lib/lists.ts';
import { _setSocialForTest } from '../../src/app/lib/social.ts';
import { useDocs } from '../fixtures.ts';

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
type Screen = FunctionComponent;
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
    .replace(/&#x27;/g, '’')
    .replace(/\s+/g, ' ');

const A = '0123456789abcdef',
  B = 'fedcba9876543210',
  C = '00000000aaaaaaaa';
const item = (id: string, t: string, o: Record<string, unknown> = {}) => ({
  id: `item${id.padStart(12, '0')}`,
  text: t,
  note: '',
  ticked: false,
  by: 'meha_k',
  added: Number(id),
  ver: 1,
  ...o,
});
const items = (...xs: ReturnType<typeof item>[]) => Object.fromEntries(xs.map((x) => [x.id, x]));
const ME = { handle: 'tom_w', name: 'Tom', status: 'member', owner: true, me: true };
const MEHA = { handle: 'meha_k', name: 'Meha', status: 'member' };
function keep(): void {
  localStorage.setItem(
    'plantracker:lists',
    JSON.stringify({
      lists: [
        { id: A, name: 'Weekly shop', mine: true, members: [MEHA] },
        { id: B, name: 'Big shop', mine: true, members: [] },
        { id: C, name: 'Meha’s shop', mine: false, members: [{ ...MEHA, owner: true }] },
      ],
      invites: [{ id: '1111111111111111', name: 'Party food', from: { handle: 'meha_k', name: 'Meha' }, at: 0 }],
      snaps: {
        [A]: {
          id: A,
          name: 'Weekly shop',
          mine: true,
          ver: 3,
          members: [ME, MEHA, { handle: 'sam_p', name: 'Sam', status: 'declined' }],
          items: items(
            item('1', 'Bin bags'),
            item('2', 'Greek yoghurt', { note: '2 × 500 g' }),
            item('3', 'Bananas', { by: 'tom_w' }),
            item('4', 'Oat milk', { ticked: true }),
          ),
        },
        [B]: {
          id: B,
          name: 'Big shop',
          mine: true,
          ver: 1,
          members: [ME],
          items: items(item('5', 'Rice', { text: 'r'.repeat(110) })),
        },
        [C]: {
          id: C,
          name: 'Meha’s shop',
          mine: false,
          ver: 1,
          members: [
            { ...MEHA, owner: true },
            { ...ME, owner: false },
          ],
          items: {},
        },
      },
    }),
  );
  _resetListsForTest();
}

beforeAll(async () => {
  await load('views/Lists.tsx', 'ListsPage');
  await load('views/Lists.tsx', 'ListPage');
  await load('views/You.tsx', 'YouTab');
  for (const k of ['ListShareSheet', 'ListMenuSheet', 'ListItemSheet', 'ListRemoveSheet', 'NewListSheet'])
    await load('components/sheets/lists.tsx', k);
});
const sheetHtml = (name: string, props: Record<string, unknown>): string =>
  renderToStaticMarkup(createElement(V[name] as FunctionComponent<Record<string, unknown>>, props));
beforeEach(() => {
  vi.stubGlobal('localStorage', fakeStorage());
  useDocs();
  _setSocialForTest({
    loaded: true,
    me: { handle: 'tom_w', name: 'Tom' },
    requests: [],
    following: [],
    followers: [],
    blocked: [],
    counts: { requests: 0, following: 0, followers: 0 },
  });
  keep();
});

describe('addresses', () => {
  it('Lists is #you/lists, a list #you/lists/<id>; anything else in its place is nothing', () => {
    expect(parseHash('#you/lists')).toEqual({ settings: true, morePage: 'lists' });
    expect(parseHash(`#you/lists/${A}`)).toEqual({ settings: true, morePage: 'list', list: A });
    // Anything else after #you/lists/ opens Lists (CodeQL, 1 Jan): never a list, and never a key.
    for (const bad of ['__proto__', 'constructor', 'toString', '0123456789ABCDEF', '0123', `${A}x`, '..%2Fdocs'])
      expect(parseHash(`#you/lists/${bad}`)).toEqual({ settings: true, morePage: 'lists' });
    expect(parseHash('#more/list')).toEqual({ settings: true, morePage: null });
    expect(hashOf({ tab: 'you', settings: true, morePage: 'list', list: A })).toBe(`#you/lists/${A}`);
    expect(hashOf({ tab: 'you', settings: true, morePage: 'lists' })).toBe('#you/lists');
  });
});

describe('Lists', () => {
  it('invites first, with Decline and Accept; then your lists, with who each is shared with', () => {
    const t = text(html('ListsPage'));
    expect(t).toContain('Meha shared Party food with you');
    expect(t.indexOf('Invites')).toBeLessThan(t.indexOf('Your lists'));
    expect(t).toMatch(/Decline\s+Accept/);
    expect(t).toContain('Weekly shop With Meha');
    expect(t).toContain('Big shop Just you');
    expect(html('ListsPage')).toContain('aria-label="New list"');
  });
});

describe('a list', () => {
  it('one list in the order added, no aisle headings; ticked items last under "In the trolley"; Clear ticked in the bar', () => {
    setUi({ settings: true, morePage: 'list', list: A });
    const h = html('ListPage'),
      t = text(h);
    const at = (x: string) => t.indexOf(x);
    expect(at('Bin bags')).toBeGreaterThan(-1);
    expect(at('Bin bags')).toBeLessThan(at('Greek yoghurt'));
    expect(at('Greek yoghurt')).toBeLessThan(at('Bananas'));
    expect(at('Bananas')).toBeLessThan(at('In the trolley'));
    expect(at('In the trolley')).toBeLessThan(at('Oat milk'));
    for (const heading of ['Fruit and veg', 'Dairy and eggs', 'Cupboard', 'Other']) expect(t).not.toContain(heading);
    expect(t).toContain('2 × 500 g');
    expect(t).toContain('Clear ticked');
    expect(h).toContain('class="navbar left"');
    expect(h).toContain('placeholder="Add an item"');
    // Shared: who added each, by initial (and in words for a screen reader); and who it's shared with.
    expect(h).toContain('added by Meha');
    expect(h).toContain('added by Tom');
    expect(t).toContain('With Meha');
    // Every tap target named: the ring by the item, the words to edit, the menu.
    expect(h).toContain('aria-label="Bananas"');
    expect(h).toContain('aria-label="Edit Greek yoghurt, 2 × 500 g"');
    // "···" opens the item's sheet (review, 31 Dec): never a delete at one tap.
    expect(h).toContain('aria-label="Options for Bin bags"');
    expect(h).not.toContain('aria-label="Delete Bin bags"');
    expect(h).not.toContain('role="search"');
  });
  it('on a list of your own: no initials, no "With", and no Clear ticked with nothing ticked', () => {
    setUi({ settings: true, morePage: 'list', list: B });
    const h = html('ListPage');
    expect(h).not.toContain('added by');
    expect(text(h)).not.toContain('With ');
    expect(text(h)).not.toContain('Clear ticked');
    expect(text(h)).toContain('r'.repeat(110));
  });
  it('a list id that isn’t one (__proto__, constructor) shows Lists, not a list (CodeQL, 1 Jan)', () => {
    for (const bad of ['__proto__', 'constructor', '../docs']) {
      setUi({ settings: true, morePage: 'list', list: bad });
      expect(html('ListPage')).toBe(html('ListsPage'));
    }
  });
  it('a list this phone doesn’t know says it is loading, never someone else’s', () => {
    setUi({ settings: true, morePage: 'list', list: '2222222222222222' });
    expect(text(html('ListPage'))).toContain('Loading…');
  });
});

describe('persona walkthrough fixes (31 Dec)', () => {
  const asSocial = (o: Record<string, unknown>) =>
    _setSocialForTest({
      loaded: true,
      me: { handle: 'tom_w', name: 'Tom' },
      requests: [],
      following: [],
      followers: [],
      blocked: [],
      counts: { requests: 0, following: 0, followers: 0 },
      ...o,
    } as Parameters<typeof _setSocialForTest>[0]);
  it('invites on Lists are named by their list, as in the bell', () => {
    const h = html('ListsPage');
    expect(h).toContain('aria-label="Accept Party food"');
    expect(h).toContain('aria-label="Decline Party food"');
  });
  it('Share: a hint under the username box; a declined invite with Invite again and Dismiss; no Delete list here', () => {
    asSocial({ following: [{ handle: 'jo_b', name: 'Jo' }] });
    const t = text(sheetHtml('ListShareSheet', { list: A }));
    expect(t).toContain('People you follow or who follow you');
    expect(t).toContain('Sam declined');
    expect(sheetHtml('ListShareSheet', { list: A })).toContain('aria-label="Invite Sam again"');
    expect(t).toContain('Dismiss');
    expect(t).not.toContain('Delete list');
    expect(t).not.toContain('Leave list');
    // Not in the "With" line either.
    expect(text(html('ListsPage'))).toContain('Weekly shop With Meha');
  });
  it('Share with no username, or nobody to share with: says so, with Go to Friends', () => {
    asSocial({ me: null });
    expect(text(sheetHtml('ListShareSheet', { list: B }))).toContain('Go to Friends');
    asSocial({});
    const t = text(sheetHtml('ListShareSheet', { list: B }));
    expect(t).toContain('You don’t follow anyone yet, and nobody follows you.');
    expect(t).toContain('Go to Friends');
  });
  it('for someone on a list who isn’t its owner: "People on …", and "People" in its menu', () => {
    expect(text(sheetHtml('ListShareSheet', { list: C }))).toContain('People on Meha’s shop');
    const m = text(sheetHtml('ListMenuSheet', { list: C }));
    expect(m).toContain('People');
    expect(m).not.toContain('Share');
    expect(text(sheetHtml('ListMenuSheet', { list: A }))).toContain('Share');
  });
  it('a list gone, or left, lands on Lists in its place, wherever it was opened from (a bell link too)', () => {
    setUi({ tab: 'feed', settings: true, morePage: 'list', list: A });
    showLists();
    expect([ui.settings, ui.morePage, ui.list]).toEqual([true, 'lists', null]);
  });
  it('Remove asks first', () => {
    const t = text(sheetHtml('ListRemoveSheet', { list: A, handle: 'meha_k', name: 'Meha' }));
    expect(t).toContain('Remove Meha from Weekly shop?');
  });
  it('long text: a counter near the limit (from 100 of 120; names from 30 of 40)', () => {
    const items = sheetHtml('ListItemSheet', { list: B, id: 'item000000000005' });
    expect(text(items)).toContain('110 of 120');
    expect(text(sheetHtml('ListItemSheet', { list: A, id: 'item000000000001' }))).not.toContain('of 120');
    // A name of 35 characters, renamed.
    localStorage.setItem(
      'plantracker:lists',
      JSON.stringify({ lists: [{ id: B, name: 'n'.repeat(35), mine: true, members: [] }], invites: [], snaps: {} }),
    );
    _resetListsForTest();
    expect(text(sheetHtml('NewListSheet', { id: B }))).toContain('35 of 40');
  });
});

describe('the privacy page', () => {
  it('says what a shopping list keeps, who sees it, and what the notification says', async () => {
    await load('views/settings/privacy.tsx', 'Privacy');
    const t = text(html('Privacy'));
    expect(t).toContain('Shopping lists, if you make one');
    expect(t).toContain('kept for 14 days');
    expect(t).toContain('“Shared list updated”: never which list, who or what');
  });
});

describe('where it lives', () => {
  it('You has a Lists row, whatever is tracked', () => {
    setUi({ tab: 'you', settings: false, morePage: null, you: 'progress' });
    expect(text(html('YouTab'))).toContain('Lists Shopping lists');
    useDocs({}, (c) => {
      c.settings.track = { ...c.settings.track, food: 'off' };
    });
    expect(text(html('YouTab'))).toContain('Lists Shopping lists');
  });
});
