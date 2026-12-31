// Shopping lists in the app (31 Dec): a change shows at once and waits on this phone until the account takes it, so a
// list works offline; it is sent once, in batches of 25 with an id each (the same batch again if the answer was lost);
// a list that has gone for you is forgotten; someone else signing in leaves nothing of it; the add box's suggestions.
// Storage and the server are fakes in memory. Made-up people and items only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultCfg } from '../../src/shared/model/defaults.ts';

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
type Call = { method: string; path: string; body?: string };
let calls: Call[] = [];
let routes: Record<string, (c: Call) => Response | null> = {};
const LIST = '0123456789abcdef';
const ALEX = 'alex@example.com';
beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  vi.stubGlobal('localStorage', fakeStorage());
  vi.stubGlobal('location', { assign: vi.fn(), reload: vi.fn() });
  vi.stubGlobal('caches', { keys: async () => [], delete: async () => true });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  calls = [];
  routes = {
    'GET /api/docs': () => Response.json({ user: ALEX, docs: { cfg: { t: 1, data: defaultCfg() } } }),
    [`GET /api/lists/${LIST}`]: () =>
      Response.json({
        list: { id: LIST, name: 'Weekly shop', mine: true, ver: 0, members: [] },
        ver: 0,
        full: true,
        items: [],
      }),
  };
  vi.stubGlobal('fetch', async (path: string, init: RequestInit = {}) => {
    const c: Call = {
      method: init.method ?? 'GET',
      path,
      ...(typeof init.body === 'string' ? { body: init.body } : {}),
    };
    calls.push(c);
    const key = `${c.method} ${path.split('?')[0]}`;
    const a = routes[key]?.(c);
    if (a === null || !routes[key]) throw new TypeError('offline');
    return a;
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
async function boot() {
  const sync = await import('../../src/app/lib/sync.ts');
  const lists = await import('../../src/app/lib/lists.ts');
  sync.loadPhoneCopy();
  await sync.pull();
  await lists.pullList(LIST);
  return { sync, lists };
}
const sentOps = () =>
  calls
    .filter((c) => c.method === 'POST' && c.path === `/api/lists/${LIST}/ops`)
    .map((c) => JSON.parse(c.body ?? '{}'));
const texts = (items: Record<string, { text: string; deleted: boolean }>) =>
  Object.values(items)
    .filter((i) => !i.deleted)
    .map((i) => i.text);

describe('changes wait on the phone', () => {
  it('show at once, survive a reload offline, and are sent once when online', async () => {
    let { lists } = await boot();
    routes[`POST /api/lists/${LIST}/ops`] = () => null; // offline
    expect(lists.addItem(LIST, 'oat milk')).toBe(true);
    expect(texts(lists.itemsOf(LIST))).toEqual(['Oat milk']);
    await vi.advanceTimersByTimeAsync(700);
    expect(sentOps()).toHaveLength(1);
    const batch = sentOps()[0].batch;
    // The app closed and opened again, still offline: the change is still there.
    vi.resetModules();
    ({ lists } = await boot());
    expect(texts(lists.itemsOf(LIST))).toEqual(['Oat milk']);
    // Online: the same batch (same id) goes again, once, then the list is asked for.
    let ver = 0;
    routes[`POST /api/lists/${LIST}/ops`] = () => Response.json({ ver: ++ver });
    routes[`GET /api/lists/${LIST}`] = () =>
      Response.json({
        list: { id: LIST, name: 'Weekly shop', mine: true, ver: 1, members: [] },
        ver: 1,
        full: false,
        items: [
          {
            id: sentOps()[0].ops[0].id,
            text: 'Oat milk',
            note: '',
            aisle: 'other',
            ticked: false,
            by: null,
            added: 32,
            ver: 1,
          },
        ],
      });
    calls = [];
    await lists.flush(LIST);
    expect(sentOps()).toEqual([expect.objectContaining({ batch })]);
    expect(lists.waiting(LIST)).toBe(false);
    expect(texts(lists.itemsOf(LIST))).toEqual(['Oat milk']);
    expect(localStorage.getItem('plantracker:listq')).toBeNull();
  });
  it('go 25 to a batch', async () => {
    const { lists } = await boot();
    routes[`POST /api/lists/${LIST}/ops`] = () => null;
    for (let i = 0; i < 30; i++) lists.addItem(LIST, `Thing ${i}`);
    let ver = 0;
    routes[`POST /api/lists/${LIST}/ops`] = () => Response.json({ ver: ++ver });
    calls = [];
    await lists.flush(LIST);
    expect(sentOps().map((b) => b.ops.length)).toEqual([25, 5]);
  });
  it('a delete of my own new item waits for it, and learns its ver once taken', async () => {
    const { lists } = await boot();
    routes[`POST /api/lists/${LIST}/ops`] = () => null;
    lists.addItem(LIST, 'Bread');
    const id = Object.keys(lists.itemsOf(LIST))[0] ?? '';
    lists.deleteItem(LIST, id);
    expect(texts(lists.itemsOf(LIST))).toEqual([]);
    routes[`POST /api/lists/${LIST}/ops`] = () => Response.json({ ver: 4 });
    calls = [];
    await lists.flush(LIST);
    expect(sentOps()[0].ops).toEqual([expect.objectContaining({ k: 'add' }), { k: 'delete', id, seen: -1 }]);
  });
  it('a list gone for you (404) is forgotten, its waiting changes too', async () => {
    const { lists } = await boot();
    routes[`POST /api/lists/${LIST}/ops`] = () => Response.json({ error: 'not found' }, { status: 404 });
    lists.addItem(LIST, 'Eggs');
    await lists.flush(LIST);
    expect(lists.snapOf(LIST)).toBeNull();
    expect(lists.waiting(LIST)).toBe(false);
  });
  it('refuses an item past 300, and empty text', async () => {
    const { lists } = await boot();
    routes[`POST /api/lists/${LIST}/ops`] = () => null;
    for (let i = 0; i < 300; i++) lists.addItem(LIST, `T${i}`);
    expect(lists.addItem(LIST, 'One more')).toMatch(/300 items/);
    expect(lists.addItem(LIST, '   ')).toBe('Type what to get');
  });
  it('someone else signing in leaves nothing of the lists', async () => {
    const { sync, lists } = await boot();
    routes[`POST /api/lists/${LIST}/ops`] = () => null;
    lists.addItem(LIST, 'Eggs');
    routes['GET /api/docs'] = () => Response.json({ user: 'sam@example.com', docs: {} });
    await sync.pull();
    expect(lists.snapOf(LIST)).toBeNull();
    expect(lists.waiting(LIST)).toBe(false);
    expect(localStorage.getItem('plantracker:lists')).toBeNull();
    expect(localStorage.getItem('plantracker:listrecent')).toBeNull();
  });
});

describe('suggestions', () => {
  it('your recent items first, then shop names by start, then by a word; 2 letters at least', async () => {
    routes['GET /api/lists/names'] = () =>
      Response.json({
        import: 'i1',
        names: [
          { n: 'chickpeas', a: 'cupboard' },
          { n: 'chilli flakes', a: 'cupboard' },
          { n: 'red chilli', a: 'veg' },
          { n: 'spinach', a: 'veg' },
        ],
      });
    const { lists } = await boot();
    routes[`POST /api/lists/${LIST}/ops`] = () => null;
    await lists.loadShopNames();
    lists.addItem(LIST, 'chia seeds');
    expect(lists.suggest('c')).toEqual([]);
    expect(lists.suggest('chi').map((s) => [s.text, s.aisle, s.recent])).toEqual([
      ['Chia seeds', 'other', true],
      ['Chickpeas', 'cupboard', false],
      ['Chilli flakes', 'cupboard', false],
      ['Red chilli', 'veg', false],
    ]);
    // Not what's on the list to get already.
    expect(lists.suggest('chi', ['Chickpeas']).map((s) => s.text)).not.toContain('Chickpeas');
    // Typed in full, a shop name takes its aisle.
    expect(lists.aisleFor('Spinach')).toBe('veg');
    expect(lists.aisleFor('Bin bags')).toBe('other');
  });
});
