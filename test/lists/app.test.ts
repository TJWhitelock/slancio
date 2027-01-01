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

describe('list ids that aren’t one (CodeQL, 1 Jan)', () => {
  const BAD = ['__proto__', 'constructor', 'prototype', 'toString', '../docs', `${LIST}/../x`, '0123456789ABCDEF'];
  it('nothing is asked, stored or shown for them, and nothing leaks onto every object', async () => {
    const { lists } = await boot();
    calls = [];
    for (const id of BAD) {
      expect(await lists.pullList(id)).toBe('gone');
      expect(await lists.refresh(id)).toBe('gone');
      expect(lists.addItem(id, 'Eggs')).toBe('That list has gone');
      lists.tickItem(id, 'aaaaaaaaaaaaaaaa', true);
      expect(lists.editItem(id, 'aaaaaaaaaaaaaaaa', { text: 'x' })).toBe('That list has gone');
      lists.deleteItem(id, 'aaaaaaaaaaaaaaaa')();
      expect(lists.clearTicked(id)).toBeNull();
      expect(await lists.flush(id)).toBe('gone');
      expect(await lists.renameList(id, 'New')).toBe('That list has gone');
      expect(await lists.dropList(id, true)).toBe('That list has gone');
      expect(await lists.invite(id, 'sam_l')).toBe('That list has gone');
      expect(await lists.removeMember(id, 'sam_l')).toBe('That list has gone');
      expect(await lists.answerInvite(id, true)).toBe('That list has gone');
      expect(lists.snapOf(id)).toBeNull();
      expect(lists.itemsOf(id)).toEqual({});
      expect(lists.waiting(id)).toBe(false);
      expect(lists.listHead(id)).toBeNull();
      lists.showing(id);
    }
    await vi.advanceTimersByTimeAsync(2000);
    expect(calls).toEqual([]);
    expect(localStorage.getItem('plantracker:listq')).toBeNull();
    expect(({} as Record<string, unknown>).ops).toBeUndefined();
    expect(({} as Record<string, unknown>).items).toBeUndefined();
    expect(Object.keys(Object.prototype)).toEqual([]);
    // The real list still works.
    routes[`POST /api/lists/${LIST}/ops`] = () => Response.json({ ver: 1 });
    expect(lists.addItem(LIST, 'Milk')).toBe(true);
    await lists.flush(LIST);
    expect(sentOps()).toHaveLength(1);
  });
  it('an answer carrying a bad list id is ignored: the overview, an invite, a new list', async () => {
    const { lists } = await boot();
    routes['GET /api/lists'] = () =>
      Response.json({
        lists: [
          ...BAD.map((id) => ({ id, name: 'Bad', mine: true, members: [] })),
          { id: LIST, name: 'Weekly shop', mine: true, members: [] },
        ],
        invites: BAD.map((id) => ({ id, name: 'Bad', from: { handle: 'sam_l', name: 'Sam' }, at: 1 })),
      });
    expect(await lists.loadLists()).toBe(true);
    expect(lists.listsState().lists.map((l) => l.id)).toEqual([LIST]);
    expect(lists.listsState().invites).toEqual([]);
    for (const id of BAD) {
      routes['POST /api/lists'] = () => Response.json({ id });
      expect(await lists.createList('New')).toBe("Can't reach your account. Check your connection and try again.");
    }
    expect(lists.listsState().lists.map((l) => l.id)).toEqual([LIST]);
    expect(Object.keys(Object.prototype)).toEqual([]);
  });
  it('the queue and the copies survive __proto__ kept on the phone', async () => {
    const kept = (id: string) => ({ id, name: 'Bad', mine: true, ver: 1, members: [], items: {} });
    localStorage.setItem(
      'plantracker:lists',
      `{"lists":[],"invites":[],"snaps":{"__proto__":${JSON.stringify(kept('__proto__'))},"${LIST}":${JSON.stringify(kept(LIST))}}}`,
    );
    localStorage.setItem(
      'plantracker:listq',
      `{"__proto__":{"ops":[{"k":"tick","id":"aaaaaaaaaaaaaaaa"}]},"constructor":{"ops":[{"k":"tick","id":"aaaaaaaaaaaaaaaa"}]}}`,
    );
    const lists = await import('../../src/app/lib/lists.ts');
    expect(lists.snapOf(LIST)?.name).toBe('Bad');
    expect(lists.snapOf('__proto__')).toBeNull();
    expect(lists.waiting('__proto__')).toBe(false);
    expect(lists.waiting('constructor')).toBe(false);
    expect(({} as Record<string, unknown>).ops).toBeUndefined();
    expect(Object.keys(Object.prototype)).toEqual([]);
  });
});

describe('changes wait on the phone', () => {
  it('show at once, survive a reload offline, and are sent once when online', async () => {
    let { lists } = await boot();
    routes[`POST /api/lists/${LIST}/ops`] = () => null; // offline
    expect(lists.addItem(LIST, 'oat milk')).toBe(true);
    // Kept as typed (review, 31 Dec: no capital added).
    expect(texts(lists.itemsOf(LIST))).toEqual(['oat milk']);
    await vi.advanceTimersByTimeAsync(700);
    expect(sentOps()).toHaveLength(1);
    const batch = sentOps()[0].batch;
    // The app closed and opened again, still offline: the change is still there.
    vi.resetModules();
    ({ lists } = await boot());
    expect(texts(lists.itemsOf(LIST))).toEqual(['oat milk']);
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
            text: 'oat milk',
            note: '',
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
    expect(texts(lists.itemsOf(LIST))).toEqual(['oat milk']);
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
  it('changes left from last time go once the account has answered, with nothing tapped (review, 31 Dec)', async () => {
    let { lists } = await boot();
    routes[`POST /api/lists/${LIST}/ops`] = () => null;
    lists.addItem(LIST, 'Bread');
    vi.resetModules();
    routes[`POST /api/lists/${LIST}/ops`] = () => Response.json({ ver: 1 });
    calls = [];
    ({ lists } = await boot());
    await vi.advanceTimersByTimeAsync(10);
    expect(sentOps()).toHaveLength(1);
    expect(lists.waiting(LIST)).toBe(false);
  });
  it('a change taken stays on screen until the list read back holds it (review, 31 Dec)', async () => {
    const { lists } = await boot();
    routes[`POST /api/lists/${LIST}/ops`] = () => Response.json({ ver: 5 });
    // The read back is from before the batch (ver 4): the item isn't in it yet.
    routes[`GET /api/lists/${LIST}`] = () =>
      Response.json({
        list: { id: LIST, name: 'Weekly shop', mine: true, ver: 4, members: [] },
        ver: 4,
        full: true,
        items: [],
      });
    lists.addItem(LIST, 'Jam');
    await lists.flush(LIST);
    expect(texts(lists.itemsOf(LIST))).toEqual(['Jam']);
    // Read back at the batch's ver, holding it: from the account's copy now.
    routes[`GET /api/lists/${LIST}`] = () =>
      Response.json({
        list: { id: LIST, name: 'Weekly shop', mine: true, ver: 5, members: [] },
        ver: 5,
        full: true,
        items: [{ id: sentOps()[0].ops[0].id, text: 'Jam', note: '', ticked: false, by: null, added: 160, ver: 5 }],
      });
    await lists.pullList(LIST);
    expect(texts(lists.itemsOf(LIST))).toEqual(['Jam']);
    routes[`GET /api/lists/${LIST}`] = () =>
      Response.json({
        list: { id: LIST, name: 'Weekly shop', mine: true, ver: 6, members: [] },
        ver: 6,
        full: true,
        items: [],
      });
    await lists.pullList(LIST);
    expect(texts(lists.itemsOf(LIST))).toEqual([]);
  });
  it('a change taken stays on screen after a reload before the list is read back (review, 31 Dec)', async () => {
    let { lists } = await boot();
    routes[`POST /api/lists/${LIST}/ops`] = () => Response.json({ ver: 5 });
    routes[`GET /api/lists/${LIST}`] = () => null; // offline once taken
    lists.addItem(LIST, 'Jam');
    await lists.flush(LIST);
    expect(texts(lists.itemsOf(LIST))).toEqual(['Jam']);
    vi.resetModules();
    ({ lists } = await boot());
    expect(texts(lists.itemsOf(LIST))).toEqual(['Jam']);
    expect(lists.waiting(LIST)).toBe(false);
  });
  it('many adds waiting keep their order (review, 31 Dec)', async () => {
    const { lists } = await boot();
    routes[`POST /api/lists/${LIST}/ops`] = () => null;
    const want = Array.from({ length: 60 }, (_, i) => `T${i}`);
    for (const t of want) lists.addItem(LIST, t);
    const { groupItems } = await import('../../src/shared/lists.ts');
    expect(groupItems(lists.itemsOf(LIST)).toGet.map((i) => i.text)).toEqual(want);
  });
  it('Clear ticked names the ticked items it can see, each with the ver it saw', async () => {
    const { lists } = await boot();
    routes[`GET /api/lists/${LIST}`] = () =>
      Response.json({
        list: { id: LIST, name: 'Weekly shop', mine: true, ver: 3, members: [] },
        ver: 3,
        full: true,
        items: [
          { id: 'aaaaaaaaaaaaaaaa', text: 'A', note: '', ticked: true, by: null, added: 32, ver: 2 },
          { id: 'bbbbbbbbbbbbbbbb', text: 'B', note: '', ticked: false, by: null, added: 33, ver: 2 },
          { id: 'cccccccccccccccc', text: 'C', note: '', ticked: false, by: null, added: 34, ver: 3 },
        ],
      });
    await lists.pullList(LIST);
    routes[`POST /api/lists/${LIST}/ops`] = () => null;
    lists.tickItem(LIST, 'cccccccccccccccc', true);
    lists.clearTicked(LIST);
    await vi.advanceTimersByTimeAsync(700);
    expect(sentOps()[0].ops.at(-1)).toEqual({
      k: 'clear',
      items: [
        { id: 'aaaaaaaaaaaaaaaa', seen: 2 },
        { id: 'cccccccccccccccc', seen: -1 },
      ],
    });
  });
  it('a delete can be undone', async () => {
    const { lists } = await boot();
    routes[`POST /api/lists/${LIST}/ops`] = () => null;
    lists.addItem(LIST, 'Eggs');
    const id = Object.keys(lists.itemsOf(LIST))[0] ?? '';
    const undo = lists.deleteItem(LIST, id);
    expect(texts(lists.itemsOf(LIST))).toEqual([]);
    undo();
    expect(texts(lists.itemsOf(LIST))).toEqual(['Eggs']);
  });
  it('a list gone while open says so to the page (refresh answers "gone")', async () => {
    const { lists } = await boot();
    routes[`GET /api/lists/${LIST}`] = () => Response.json({ error: 'not found' }, { status: 404 });
    expect(await lists.refresh(LIST)).toBe('gone');
  });
  it('“their lists are full” in neutral words', async () => {
    const { lists } = await boot();
    routes[`POST /api/lists/${LIST}/invite`] = () => Response.json({ error: 'their lists are full' }, { status: 409 });
    expect(await lists.invite(LIST, 'meha_k')).toBe('They can’t be added to another list right now.');
  });
  it('Clear ticked can be undone, bringing the items back (persona walkthrough, 31 Dec)', async () => {
    const { lists } = await boot();
    routes[`POST /api/lists/${LIST}/ops`] = () => null;
    lists.addItem(LIST, 'Eggs');
    lists.addItem(LIST, 'Milk');
    lists.addItem(LIST, 'Rice');
    const ids = Object.keys(lists.itemsOf(LIST));
    lists.tickItem(LIST, ids[0] ?? '', true);
    lists.tickItem(LIST, ids[1] ?? '', true);
    const cleared = lists.clearTicked(LIST);
    expect(cleared?.n).toBe(2);
    expect(texts(lists.itemsOf(LIST))).toEqual(['Rice']);
    cleared?.undo();
    expect(texts(lists.itemsOf(LIST)).sort()).toEqual(['Eggs', 'Milk', 'Rice']);
    // Back as they were: ticked, in the trolley (re-check, 1 Jan); Rice untouched.
    const byText = (t: string) => Object.values(lists.itemsOf(LIST)).find((i) => i.text === t);
    expect([byText('Eggs')?.ticked, byText('Milk')?.ticked, byText('Rice')?.ticked]).toEqual([true, true, false]);
  });
  it('Clear then Undo before it is sent: nothing goes to the account (final re-check)', async () => {
    const { lists } = await boot();
    routes[`POST /api/lists/${LIST}/ops`] = () => Response.json({ ver: 1 });
    lists.addItem(LIST, 'Eggs');
    await lists.flush(LIST);
    const id = Object.keys(lists.itemsOf(LIST))[0] ?? '';
    lists.tickItem(LIST, id, true);
    await lists.flush(LIST);
    calls = [];
    lists.clearTicked(LIST)?.undo();
    await vi.advanceTimersByTimeAsync(700);
    expect(sentOps()).toEqual([]);
    expect(lists.waiting(LIST)).toBe(false);
    expect(texts(lists.itemsOf(LIST))).toEqual(['Eggs']);
  });
  it('Undo after the clear was taken: a restore for each, at the clear’s ver (final re-check)', async () => {
    const { lists } = await boot();
    let ver = 0;
    routes[`POST /api/lists/${LIST}/ops`] = () => Response.json({ ver: ++ver });
    lists.addItem(LIST, 'Eggs');
    lists.addItem(LIST, 'Milk');
    await lists.flush(LIST);
    const ids = Object.keys(lists.itemsOf(LIST));
    for (const i of ids) lists.tickItem(LIST, i, true);
    await lists.flush(LIST);
    const c = lists.clearTicked(LIST);
    await lists.flush(LIST); // the clear: ver 3
    calls = [];
    c?.undo();
    await lists.flush(LIST);
    expect(sentOps()[0].ops).toEqual(ids.map((i) => ({ k: 'restore', id: i, at: 3 })));
  });
  it('Undo of a sent clear, offline: the items are back in the trolley at once, until the restore is read back (last re-check)', async () => {
    const { lists } = await boot();
    const A = 'aaaaaaaaaaaaaaaa',
      B = 'bbbbbbbbbbbbbbbb';
    const read = (ver: number, items: unknown[]) => () =>
      Response.json({ list: { id: LIST, name: 'Weekly shop', mine: true, ver, members: [] }, ver, full: true, items });
    routes[`GET /api/lists/${LIST}`] = read(3, [
      { id: A, text: 'A', note: '', ticked: true, by: null, added: 32, ver: 2 },
      { id: B, text: 'B', note: 'two', ticked: true, by: null, added: 33, ver: 3 },
    ]);
    await lists.pullList(LIST);
    routes[`POST /api/lists/${LIST}/ops`] = () => Response.json({ ver: 5 });
    routes[`GET /api/lists/${LIST}`] = read(5, []); // the account's copy after the clear: deleted items aren't sent
    const c = lists.clearTicked(LIST);
    await lists.flush(LIST);
    expect(lists.itemsOf(LIST)).toEqual({});
    // No signal now: Undo shows both straight away, ticked, as they were.
    routes[`POST /api/lists/${LIST}/ops`] = () => null;
    c?.undo();
    await vi.advanceTimersByTimeAsync(700);
    expect(lists.offline(LIST)).toBe(true);
    const shown = lists.itemsOf(LIST);
    expect([shown[A], shown[B]].map((i) => [i?.text, i?.note, i?.ticked, i?.deleted])).toEqual([
      ['A', '', true, false],
      ['B', 'two', true, false],
    ]);
    // Back online: the restores are taken and read back. The account's copy decides from then on (only A came back).
    routes[`POST /api/lists/${LIST}/ops`] = () => Response.json({ ver: 6 });
    routes[`GET /api/lists/${LIST}`] = read(6, [
      { id: A, text: 'A', note: '', ticked: true, by: null, added: 32, ver: 6 },
    ]);
    await lists.flush(LIST);
    expect(Object.keys(lists.itemsOf(LIST))).toEqual([A]);
    expect(lists.itemsOf(LIST)[A]?.ticked).toBe(true);
  });
  it('Undo while the clear is on its way: the restore learns the clear’s ver once taken', async () => {
    const { lists } = await boot();
    routes[`POST /api/lists/${LIST}/ops`] = () => Response.json({ ver: 1 });
    lists.addItem(LIST, 'Eggs');
    await lists.flush(LIST);
    const id = Object.keys(lists.itemsOf(LIST))[0] ?? '';
    lists.tickItem(LIST, id, true);
    routes[`POST /api/lists/${LIST}/ops`] = () => null; // the batch with the clear goes, no answer
    const c = lists.clearTicked(LIST);
    await lists.flush(LIST);
    c?.undo();
    routes[`POST /api/lists/${LIST}/ops`] = () => Response.json({ ver: 7 });
    calls = [];
    await lists.flush(LIST);
    const batches = sentOps();
    expect(batches[0].ops.at(-1)).toMatchObject({ k: 'clear' });
    expect(batches[1].ops).toEqual([{ k: 'restore', id, at: 7 }]);
  });
  it('a plain-text server error is not "signed out": no reload, the offline line, and no posts in a loop', async () => {
    const { lists } = await boot();
    routes[`POST /api/lists/${LIST}/ops`] = () =>
      new Response('Something went wrong. Please try again.', {
        status: 500,
        headers: { 'Content-Type': 'text/plain' },
      });
    calls = [];
    lists.addItem(LIST, 'Eggs'); // sent 600 ms later, once
    await vi.advanceTimersByTimeAsync(10_000);
    expect(calls.some((c) => c.path === '/api/docs')).toBe(false);
    expect(sentOps()).toHaveLength(1);
    expect(lists.offline(LIST)).toBe(true);
  });
  it('nothing ticked: nothing to clear', async () => {
    const { lists } = await boot();
    expect(lists.clearTicked(LIST)).toBeNull();
  });
  it('Clear ticked’s Undo leaves alone an item the clear skipped (re-check, 1 Jan)', async () => {
    const { lists } = await boot();
    // The account's copy: A ticked at ver 2, B ticked at ver 3.
    routes[`GET /api/lists/${LIST}`] = () =>
      Response.json({
        list: { id: LIST, name: 'Weekly shop', mine: true, ver: 3, members: [] },
        ver: 3,
        full: true,
        items: [
          { id: 'aaaaaaaaaaaaaaaa', text: 'A', note: '', ticked: true, by: null, added: 32, ver: 2 },
          { id: 'bbbbbbbbbbbbbbbb', text: 'B', note: '', ticked: true, by: null, added: 33, ver: 3 },
        ],
      });
    await lists.pullList(LIST);
    routes[`POST /api/lists/${LIST}/ops`] = () => Response.json({ ver: 5 });
    const cleared = lists.clearTicked(LIST);
    await lists.flush(LIST);
    // Someone else changed B first, so the account kept it: read back, only A went.
    routes[`GET /api/lists/${LIST}`] = () =>
      Response.json({
        list: { id: LIST, name: 'Weekly shop', mine: true, ver: 5, members: [] },
        ver: 5,
        full: true,
        items: [{ id: 'bbbbbbbbbbbbbbbb', text: 'B', note: 'big', ticked: true, by: null, added: 33, ver: 4 }],
      });
    await lists.pullList(LIST);
    calls = [];
    cleared?.undo();
    await vi.advanceTimersByTimeAsync(700);
    const sent = sentOps().flatMap((b) => b.ops);
    // A restore for each the clear named, at the clear's ver: the account brings back only what that clear took.
    expect(sent).toEqual([
      { k: 'restore', id: 'aaaaaaaaaaaaaaaa', at: 5 },
      { k: 'restore', id: 'bbbbbbbbbbbbbbbb', at: 5 },
    ]);
  });
  it('a list gone says why: removed, or deleted, with its name (persona walkthrough, 31 Dec)', async () => {
    const { lists } = await boot();
    routes[`GET /api/lists/${LIST}`] = () =>
      Response.json({ error: 'not found', gone: 'removed', name: 'Weekly shop' }, { status: 404 });
    expect(await lists.refresh(LIST)).toBe('gone');
    expect(lists.goneWords(LIST)).toBe('You were removed from Weekly shop');
    routes[`GET /api/lists/${LIST}`] = () =>
      Response.json({ error: 'not found', gone: 'deleted', name: 'Weekly shop' }, { status: 404 });
    await lists.pullList(LIST);
    expect(lists.goneWords(LIST)).toBe('Weekly shop was deleted');
    routes[`GET /api/lists/${LIST}`] = () => Response.json({ error: 'not found' }, { status: 404 });
    await lists.pullList(LIST);
    expect(lists.goneWords(LIST)).toBe('That list has gone');
  });
  it('says it is offline only while changes wait and the account can’t be reached (persona walkthrough)', async () => {
    const { lists } = await boot();
    routes[`POST /api/lists/${LIST}/ops`] = () => null;
    expect(lists.offline(LIST)).toBe(false);
    lists.addItem(LIST, 'Eggs');
    await lists.flush(LIST);
    expect(lists.offline(LIST)).toBe(true);
    routes[`POST /api/lists/${LIST}/ops`] = () => Response.json({ ver: 1 });
    await lists.flush(LIST);
    expect(lists.offline(LIST)).toBe(false);
  });
  it.each([
    [401, 'application/json'],
    [403, 'text/html'],
  ])(
    'a sign-in answer (%i %s) isn’t "offline": the app checks the sign-in, as it does elsewhere (re-check)',
    async (status, type) => {
      const { lists } = await boot();
      routes[`POST /api/lists/${LIST}/ops`] = () =>
        new Response(type === 'text/html' ? '<html>sign in</html>' : '{}', {
          status,
          headers: { 'Content-Type': type },
        });
      lists.addItem(LIST, 'Eggs');
      calls = [];
      await lists.flush(LIST);
      expect(lists.offline(LIST)).toBe(false);
      expect(lists.waiting(LIST)).toBe(true);
      await vi.advanceTimersByTimeAsync(10);
      expect(calls.some((c) => c.method === 'GET' && c.path === '/api/docs')).toBe(true);
    },
  );
  it('a page that isn’t JSON, even a 200 or a 404, keeps the change waiting and says offline (final re-check)', async () => {
    const { lists } = await boot();
    for (const status of [200, 404]) {
      routes[`POST /api/lists/${LIST}/ops`] = () =>
        new Response('<html>hello</html>', { status, headers: { 'Content-Type': 'text/html' } });
      lists.addItem(LIST, `Eggs ${status}`);
      calls = [];
      expect(await lists.flush(LIST)).toBe('offline');
      expect(lists.waiting(LIST)).toBe(true);
      expect(lists.offline(LIST)).toBe(true);
      await vi.advanceTimersByTimeAsync(10);
      expect(calls.some((c) => c.path === '/api/docs')).toBe(false);
    }
  });
  it('refuses an add at the limit that would only copy an item already there (persona walkthrough)', async () => {
    const { lists } = await boot();
    routes[`POST /api/lists/${LIST}/ops`] = () => null;
    const long = 'x'.repeat(120);
    expect(lists.addItem(LIST, long)).toBe(true);
    expect(lists.addItem(LIST, long)).toBe('That’s already on the list. Only the first 120 characters are kept.');
    // A short item can be on twice (two lots of the same thing).
    expect(lists.addItem(LIST, 'Eggs')).toBe(true);
    expect(lists.addItem(LIST, 'Eggs')).toBe(true);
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
        names: ['chickpeas', 'chilli flakes', 'red chilli', 'spinach'],
      });
    const { lists } = await boot();
    routes[`POST /api/lists/${LIST}/ops`] = () => null;
    await lists.loadShopNames();
    lists.addItem(LIST, 'Chia seeds');
    expect(lists.suggest('c')).toEqual([]);
    expect(lists.suggest('chi')).toEqual([
      { text: 'Chia seeds', recent: true, at: 0 },
      { text: 'chickpeas', recent: false, at: 0 },
      { text: 'chilli flakes', recent: false, at: 0 },
      { text: 'red chilli', recent: false, at: 4 },
    ]);
    // Not what's on the list to get already.
    expect(lists.suggest('chi', ['Chickpeas']).map((s) => s.text)).not.toContain('chickpeas');
    // What goes to the account has no aisle (31 Dec: one list, not sections).
    expect(JSON.stringify(calls.filter((c) => c.method === 'POST'))).not.toContain('aisle');
  });
});
