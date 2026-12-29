// Security B-02, B-06: signing out. It never says it worked when it didn't: with no connection it changes nothing and
// says so (the Cloudflare sign-in would still be alive, so the next person could open the account), and changes not yet
// saved are saved first. When it goes ahead, the documents go from memory as well as from storage, so nothing still
// running can write them back. (B-05, the reminders: signout-push.test.ts.)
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
let ls: Storage;
const paths: string[] = [];
let answer: (path: string) => Promise<Response>;
beforeEach(() => {
  vi.resetModules();
  ls = fakeStorage();
  paths.length = 0;
  answer = async () => Response.json({ ok: true });
  vi.stubGlobal('localStorage', ls);
  vi.stubGlobal('location', { assign: vi.fn() });
  vi.stubGlobal('caches', { keys: async () => ['app'], delete: vi.fn(async () => true) });
  vi.stubGlobal('fetch', async (path: string) => {
    paths.push(path);
    return answer(path);
  });
  ls.setItem('plantracker:who', 'alex@example.com');
  ls.setItem('plantracker:cfg', JSON.stringify({ t: 5, data: defaultCfg() }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.doUnmock('../../src/app/lib/notify.ts');
});
async function load() {
  const sync = await import('../../src/app/lib/sync.ts');
  const docs = await import('../../src/app/lib/docs.ts');
  sync.loadPhoneCopy();
  return { sync, docs };
}
const OFFLINE = /connection/i;

describe('signing out with no connection (B-02)', () => {
  it('the phone says it is offline: nothing is cleared, nothing is asked, and it does not leave for the sign-out page', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    const { sync, docs } = await load();
    const r = await sync.signOut();
    expect(r).toMatch(OFFLINE);
    expect(location.assign).not.toHaveBeenCalled();
    expect(paths).toEqual([]);
    expect(ls.getItem('plantracker:who')).toBe('alex@example.com');
    expect(ls.getItem('plantracker:cfg')).not.toBeNull();
    expect(docs.hasPlan()).toBe(true);
    expect(sync.account).toBe('alex@example.com');
  });
  it('the site gives no answer: the same, and the reminders are left on', async () => {
    answer = () => Promise.reject(new TypeError('Failed to fetch'));
    const pushed = vi.fn();
    vi.doMock('../../src/app/lib/notify.ts', () => ({ forgetThisPhone: pushed, unsubscribeOnly: pushed }));
    const { sync, docs } = await load();
    const r = await sync.signOut();
    expect(r).toMatch(OFFLINE);
    expect(location.assign).not.toHaveBeenCalled();
    expect(pushed).not.toHaveBeenCalled();
    expect(ls.getItem('plantracker:who')).toBe('alex@example.com');
    expect(docs.hasPlan()).toBe(true);
  });
  it('the sign-in has already ended (the site redirects): it goes ahead', async () => {
    answer = async () => new Response(null, { status: 302, headers: { Location: '/cdn-cgi/access/login' } });
    const { sync } = await load();
    expect(await sync.signOut()).toBe(true);
    expect(location.assign).toHaveBeenCalledWith('/cdn-cgi/access/logout');
    expect(ls.getItem('plantracker:who')).toBeNull();
  });
});

describe('changes not yet saved (review of the security fixes)', () => {
  const pending = async () => {
    const { sync, docs } = await load();
    const journal = await import('../../src/app/lib/journal.ts');
    journal.markPending('cfg');
    return { sync, docs, journal };
  };
  it('are saved to the account before signing out', async () => {
    answer = async (path) =>
      path === '/api/docs/cfg' ? Response.json({ ok: true, t: 10 }) : Response.json({ ok: true });
    const { sync } = await pending();
    sync._setConfirmedForTest(true);
    let savedFirst = false;
    vi.mocked(location.assign).mockImplementation(() => {
      savedFirst = paths.includes('/api/docs/cfg');
    });
    expect(await sync.signOut()).toBe(true);
    expect(savedFirst).toBe(true);
  });
  it('a copy not yet confirmed in this visit is loaded first, then saved', async () => {
    // The account's copy differs from this phone's (one that came out the same would have nothing to send).
    const theirs = { ...defaultCfg(), settings: { ...defaultCfg().settings, goal: 'from the account' } };
    answer = async (path) =>
      path === '/api/docs'
        ? Response.json({ user: 'alex@example.com', docs: { cfg: { t: 5, data: theirs } } })
        : path === '/api/docs/cfg'
          ? Response.json({ ok: true, t: 10 })
          : Response.json({ ok: true });
    const { sync } = await pending();
    expect(await sync.signOut()).toBe(true);
    expect(paths).toContain('/api/docs/cfg');
  });
  it('if they can’t be saved, nothing is cleared and it says so', async () => {
    answer = (path) =>
      path === '/api/docs/cfg' ? Promise.reject(new TypeError('Failed to fetch')) : Promise.resolve(Response.json({}));
    const { sync, docs, journal } = await pending();
    sync._setConfirmedForTest(true);
    expect(await sync.signOut()).toMatch(OFFLINE);
    expect(location.assign).not.toHaveBeenCalled();
    expect(journal.pendingCount()).toBe(1);
    expect(ls.getItem('plantracker:who')).toBe('alex@example.com');
    expect(docs.hasPlan()).toBe(true);
  });
  it('if the sign-in has already ended, it goes ahead (the sheet says they will be lost)', async () => {
    answer = async (path) => (path === '/api/docs/cfg' ? new Response(null, { status: 401 }) : Response.json({}));
    const { sync } = await pending();
    sync._setConfirmedForTest(true);
    expect(await sync.signOut()).toBe(true);
    expect(location.assign).toHaveBeenCalledWith('/cdn-cgi/access/logout');
  });
});

describe('signing out when it goes ahead', () => {
  it('wipes memory too, and nothing written afterwards reaches storage (B-06)', async () => {
    const { sync, docs } = await load();
    const storage = await import('../../src/app/lib/storage.ts');
    expect(docs.hasPlan()).toBe(true);
    expect(await sync.signOut()).toBe(true);
    expect(docs.hasPlan()).toBe(false);
    expect(sync.account).toBe('');
    expect(sync.confirmed).toBe(false);
    // A load or timer finishing after sign-out (a late answer, a second tab's event) writes nothing back.
    docs.putDoc('cfg', { t: 9, data: defaultCfg() });
    storage.lsPut('plantracker:who', 'alex@example.com');
    expect(storage.lsKeys()).toEqual([]);
    expect(location.assign).toHaveBeenCalledWith('/cdn-cgi/access/logout');
  });
});
