// Shopping lists' pages (31 Dec, owner's mockup A), as drawn: Lists with an invite and your lists; one list in the order added
// with "In the trolley" last and "Clear ticked" in its bar; who added each item only on a shared list; the addresses;
// You's Lists row; Nutrition's basket. Made-up people and items only.
import { fileURLToPath } from 'node:url';
import { createElement, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { hashOf, parseHash, setUi } from '../../src/app/lib/ui.ts';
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
  B = 'fedcba9876543210';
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
      ],
      invites: [{ id: '1111111111111111', name: 'Party food', from: { handle: 'meha_k', name: 'Meha' }, at: 0 }],
      snaps: {
        [A]: {
          id: A,
          name: 'Weekly shop',
          mine: true,
          ver: 3,
          members: [ME, MEHA],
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
          items: items(item('5', 'Rice')),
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
});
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
    expect(parseHash('#you/lists/constructor')).toBeNull();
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
    expect(text(h)).toContain('Rice');
  });
  it('a list this phone doesn’t know says it is loading, never someone else’s', () => {
    setUi({ settings: true, morePage: 'list', list: '2222222222222222' });
    expect(text(html('ListPage'))).toContain('Loading…');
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
