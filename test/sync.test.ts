// The account sync, with storage and the server replaced by fakes in memory.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { defaultCfg } from '../src/shared/model/defaults.ts';

function fakeStorage(init: Record<string, string> = {}): Storage {
  const m = new Map(Object.entries(init));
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

type Call = { method: string; path: string; headers: Record<string, string>; body: unknown };
/** A stand-in for the server: answers each request with the next function in `answers`, and records it. */
function fakeServer(answers: ((c: Call) => Response | Promise<Response>)[]) {
  const calls: Call[] = [];
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    const c: Call = {
      method: init.method ?? 'GET',
      path,
      headers: init.headers as Record<string, string>,
      body: init.body ? JSON.parse(String(init.body)) : undefined,
    };
    calls.push(c);
    const a = answers.shift();
    if (!a) throw new Error(`no answer left for ${c.method} ${path}`);
    return a(c);
  });
  return calls;
}
const ok =
  (body: unknown, status = 200) =>
  () =>
    Response.json(body, { status });
const down = () => () => Promise.reject(new TypeError('Failed to fetch'));
const plan = (goal: string) => ({ ...defaultCfg(), settings: { ...defaultCfg().settings, goal } });

let ls: Storage;
beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  ls = fakeStorage();
  vi.stubGlobal('localStorage', ls);
  vi.stubGlobal('location', { assign: vi.fn() });
  vi.stubGlobal('caches', { keys: async () => [], delete: async () => true });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
async function load() {
  const sync = await import('../src/app/lib/sync.ts');
  const docs = await import('../src/app/lib/docs.ts');
  const journal = await import('../src/app/lib/journal.ts');
  sync.loadPhoneCopy();
  return { sync, docs, journal };
}

describe('loading from the account', () => {
  it("loads the account's documents and remembers who they belong to", async () => {
    fakeServer([ok({ user: 'alex@example.com', docs: { cfg: { t: 100, data: plan('from server') } } })]);
    const { sync, docs } = await load();
    await sync.pull();
    expect(sync.sync).toBe('ok');
    expect(sync.account).toBe('alex@example.com');
    expect(docs.cfg().settings.goal).toBe('from server');
    expect(ls.getItem('plantracker:who')).toBe('alex@example.com');
  });
  it("drops the previous person's copy when someone else signs in on the phone", async () => {
    ls.setItem('plantracker:who', 'alex@example.com');
    ls.setItem('plantracker:m-2026-11', JSON.stringify({ t: 5, data: { '2026-11-20': { brisk: 30 } } }));
    fakeServer([ok({ user: 'sam@example.com', docs: {} })]);
    const { sync, docs } = await load();
    expect(docs.readDay('2026-11-20').brisk).toBe(30);
    await sync.pull();
    expect(sync.account).toBe('sam@example.com');
    expect(docs.readDay('2026-11-20').brisk).toBeUndefined();
    expect(ls.getItem('plantracker:m-2026-11')).toBeNull();
  });
  it('calls it offline only when there is no answer, and "not saving" when the server answers badly', async () => {
    fakeServer([down(), ok({ error: 'boom' }, 500)]);
    const { sync } = await load();
    await sync.pull();
    expect(sync.sync).toBe('offline');
    await sync.pull();
    expect(sync.sync).toBe('error');
    expect(console.error).toHaveBeenCalled();
  });
});

describe('saving to the account', () => {
  it('sends a change with the version it was based on and the account it is for', async () => {
    const calls = fakeServer([ok({ user: 'alex@example.com', docs: {} }), ok({ ok: true, t: 500 })]);
    const { sync, docs, journal } = await load();
    await sync.pull();
    docs.editDay('2026-11-20').brisk = 20;
    docs.saveDay('2026-11-20');
    expect(journal.pendingCount()).toBe(1);
    await vi.runOnlyPendingTimersAsync();
    const put = calls[1];
    expect(put?.method).toBe('PUT');
    expect(put?.path).toBe('/api/docs/m-2026-11');
    expect(put?.headers['X-Slancio-Account']).toBe('alex@example.com');
    expect(put?.body).toMatchObject({ base: 0, data: { '2026-11-20': { brisk: 20 } } });
    expect(journal.pendingCount()).toBe(0);
    expect(journal.serverVersion('m-2026-11')).toBe(500);
  });
  it('sends nothing until the server has said who is signed in', async () => {
    const calls = fakeServer([]);
    const { sync, docs } = await load();
    docs.editDay('2026-11-20').brisk = 20;
    docs.saveDay('2026-11-20');
    await sync.pushAll();
    expect(calls).toHaveLength(0);
  });
  it('merges day by day when another device saved the same month first', async () => {
    const theirs = { t: 900, data: { '2026-11-19': { brisk: 45 }, '2026-11-20': { brisk: 5 } } };
    const calls = fakeServer([
      ok({ user: 'alex@example.com', docs: {} }),
      ok({ error: 'changed elsewhere', doc: theirs }, 409),
      ok({ ok: true, t: 901 }),
    ]);
    const { sync, docs, journal } = await load();
    await sync.pull();
    docs.editDay('2026-11-20').brisk = 20;
    docs.saveDay('2026-11-20');
    await vi.runOnlyPendingTimersAsync(); // first try: 409
    expect(docs.readDay('2026-11-19').brisk).toBe(45); // their day arrives
    expect(docs.readDay('2026-11-20').brisk).toBe(20); // this phone's day is kept
    await vi.runOnlyPendingTimersAsync(); // second try: based on their version
    expect(calls[2]?.body).toMatchObject({
      base: 900,
      data: { '2026-11-19': { brisk: 45 }, '2026-11-20': { brisk: 20 } },
    });
    expect(journal.pendingCount()).toBe(0);
  });
  it('keeps a change queued while offline and tries again later', async () => {
    fakeServer([ok({ user: 'alex@example.com', docs: {} }), down(), ok({ ok: true, t: 7 })]);
    const { sync, docs, journal } = await load();
    await sync.pull();
    docs.editDay('2026-11-20').brisk = 20;
    docs.saveDay('2026-11-20');
    await vi.runOnlyPendingTimersAsync();
    expect(sync.sync).toBe('offline');
    expect(journal.pendingCount()).toBe(1);
    await vi.runOnlyPendingTimersAsync(); // the retry
    expect(sync.sync).toBe('ok');
    expect(journal.pendingCount()).toBe(0);
  });
  it('checks again who is signed in if the server says a save is for the wrong account', async () => {
    const calls = fakeServer([
      ok({ user: 'alex@example.com', docs: {} }),
      ok({ error: 'wrong account' }, 403),
      ok({ user: 'sam@example.com', docs: {} }),
    ]);
    const { sync, docs } = await load();
    await sync.pull();
    docs.editDay('2026-11-20').brisk = 20;
    docs.saveDay('2026-11-20');
    await vi.runOnlyPendingTimersAsync();
    await vi.waitFor(() => expect(sync.account).toBe('sam@example.com'));
    expect(calls[2]?.method).toBe('GET');
    expect(docs.readDay('2026-11-20').brisk).toBeUndefined(); // Alex's change never reaches Sam
  });
});

describe('deleting everything', () => {
  it('sends DELETE with the account it is for, then signs out and clears the phone', async () => {
    const calls = fakeServer([ok({ user: 'alex@example.com', docs: {} }), ok({ ok: true, deleted: 3 })]);
    const { sync } = await load();
    await sync.pull();
    expect(await sync.deleteAccountData()).toBe(true);
    expect(calls[1]).toMatchObject({ method: 'DELETE', path: '/api/docs' });
    expect(calls[1]?.headers['X-Slancio-Account']).toBe('alex@example.com');
    expect(ls.length).toBe(0);
    expect(location.assign).toHaveBeenCalledWith('/cdn-cgi/access/logout');
  });
});
