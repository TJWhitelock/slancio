// Delete all my data, in the app: it erases at once and can't be undone (owner, 21 Dec); deleting keeps you signed in
// and starts set-up again (the page reloads with this phone's copy gone), and a phone whose copy is from before a
// delete elsewhere drops it, unsaved changes included, and reloads. Storage and the server are fakes in memory.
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
type Call = { method: string; path: string; headers: Record<string, string> };
function fakeServer(answers: (() => Response)[]) {
  const calls: Call[] = [];
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    calls.push({ method: init.method ?? 'GET', path, headers: init.headers as Record<string, string> });
    const a = answers.shift();
    if (!a) throw new Error(`no answer left for ${init.method} ${path}`);
    return a();
  });
  return calls;
}
const ok =
  (body: unknown, status = 200) =>
  () =>
    Response.json(body, { status });
const ALEX = 'alex@example.com';
/** Alex's account name after a delete: the same email, with the case of a letter changed (the worker
 *  changes letters from the end, gen.ts; any change of case is the same to the app). */
const NEXT = 'alEx@example.com';
const cfg = { t: 100, data: { ...defaultCfg(), settings: { ...defaultCfg().settings, goal: 'old plan' } } };
const month = { t: 100, data: { '2026-11-20': { brisk: 30 } } };

let ls: Storage;
beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  ls = fakeStorage();
  vi.stubGlobal('localStorage', ls);
  vi.stubGlobal('location', { assign: vi.fn(), reload: vi.fn() });
  vi.stubGlobal('caches', { keys: async () => [], delete: async () => true });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
async function load() {
  const sync = await import('../../src/app/lib/sync.ts');
  const docs = await import('../../src/app/lib/docs.ts');
  const journal = await import('../../src/app/lib/journal.ts');
  sync.loadPhoneCopy();
  return { sync, docs, journal };
}
/** Logs brisk minutes on a day, as the app does. */
function log(docs: typeof import('../../src/app/lib/docs.ts'), d: string, brisk: number): void {
  docs.editDay(d).brisk = brisk;
  docs.saveDay(d);
}
/** This phone, with Alex's plan and a month, loaded from the account. */
async function signedIn(extra: (() => Response)[] = []) {
  const calls = fakeServer([ok({ user: ALEX, docs: { cfg, 'm-2026-11': month } }), ...extra]);
  const app = await load();
  await app.sync.pull();
  expect(app.docs.hasPlan()).toBe(true);
  return { ...app, calls };
}

describe('deleting all data', () => {
  it('then asks /api/forget apart to clear the browser cache, and reloads even if that never answers (hotfix, 14 Dec)', async () => {
    const { sync, calls } = await signedIn([
      ok({ ok: true, deleted: 2, user: NEXT }),
      () => new Promise<Response>(() => {}) as unknown as Response,
    ]);
    const r = sync.deleteAccountData();
    await vi.advanceTimersByTimeAsync(3000);
    expect(await r).toBe(true);
    expect(calls.slice(1).map((c) => `${c.method} ${c.path}`)).toEqual(['DELETE /api/docs', 'POST /api/forget']);
    expect(calls[2]?.headers['X-Slancio-Account']).toBe(NEXT);
    expect(location.reload).toHaveBeenCalled();
  });
  it('no answer in 20 seconds, but a change made meanwhile: says so, keeps it, no reload (review, 14 Dec)', async () => {
    const { sync, docs } = await signedIn([() => new Promise<Response>(() => {}) as unknown as Response]);
    const r = sync.deleteAccountData();
    await vi.advanceTimersByTimeAsync(10_000);
    log(docs, '2026-11-22', 15);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await r).toMatch(/could not reach/i);
    expect(location.reload).not.toHaveBeenCalled();
    expect(docs.readDay('2026-11-22').brisk).toBe(15);
  });
  it('the 20 seconds start once waiting saves have landed, not before (review, 14 Dec)', async () => {
    let land: (r: Response) => void = () => {};
    const saving = new Promise<Response>((r) => (land = r));
    const { sync, docs, calls } = await signedIn([
      () => saving as unknown as Response,
      ok({ ok: true, deleted: 2, user: NEXT }),
      ok({ ok: true }),
    ]);
    log(docs, '2026-11-21', 12);
    const r = sync.deleteAccountData();
    await vi.advanceTimersByTimeAsync(25_000);
    expect(location.reload).not.toHaveBeenCalled();
    land(Response.json({ ok: true, t: 200 }));
    await vi.advanceTimersByTimeAsync(0);
    expect(await r).toBe(true);
    expect(calls.slice(1).map((c) => `${c.method} ${c.path}`)).toEqual([
      'PUT /api/docs/m-2026-11',
      'DELETE /api/docs',
      'POST /api/forget',
    ]);
  });
  it('a delete with no answer in 20 seconds reloads anyway: the account shows as it is (hotfix, 14 Dec)', async () => {
    const { sync, docs } = await signedIn([() => new Promise<Response>(() => {}) as unknown as Response]);
    const r = sync.deleteAccountData();
    await vi.advanceTimersByTimeAsync(19_000);
    expect(location.reload).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await r).toBe(true);
    expect(location.reload).toHaveBeenCalled();
    // Everything had been saved before the delete was sent, so the copy can go; the reload loads the account afresh.
    expect(docs.hasPlan()).toBe(false);
  });

  it('keeps you signed in: clears this phone, takes the new account name and reloads into set-up', async () => {
    const { sync, docs, calls } = await signedIn([ok({ ok: true, deleted: 2, user: NEXT })]);
    expect(await sync.deleteAccountData()).toBe(true);
    expect(calls[1]).toMatchObject({ method: 'DELETE', path: '/api/docs' });
    expect(calls[1]?.headers['X-Slancio-Account']).toBe(ALEX);
    expect(location.assign).not.toHaveBeenCalled(); // no sign-out
    expect(location.reload).toHaveBeenCalled();
    expect(sync.account).toBe(NEXT);
    expect(ls.getItem('plantracker:who')).toBe(NEXT);
    expect(docs.hasPlan()).toBe(false);
    expect(ls.getItem('plantracker:cfg')).toBeNull();
    expect(ls.getItem('plantracker:m-2026-11')).toBeNull();
  });
  it('sends unsaved changes first, so nothing waiting is left on the phone', async () => {
    const { sync, docs, calls } = await signedIn([ok({ ok: true, t: 200 }), ok({ ok: true, deleted: 2, user: NEXT })]);
    log(docs, '2026-11-21', 12);
    expect(await sync.deleteAccountData()).toBe(true);
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      'GET /api/docs',
      'PUT /api/docs/m-2026-11',
      'DELETE /api/docs',
      // Then the browser cache, asked apart (hotfix, 14 Dec).
      'POST /api/forget',
    ]);
  });
  it('an unsent change that fails to save stops it: nothing is deleted and the phone is unchanged', async () => {
    const { sync, docs, calls } = await signedIn([ok({ error: 'boom' }, 500)]);
    log(docs, '2026-11-21', 12);
    expect(await sync.deleteAccountData()).toMatch(/could not reach/i);
    expect(calls.map((c) => c.method)).toEqual(['GET', 'PUT']);
    expect(docs.hasPlan()).toBe(true);
    expect(location.reload).not.toHaveBeenCalled();
  });
  it.each([['Delete', 'deleteAccountData', 'DELETE /api/docs']] as const)(
    '%s tapped while a save is on its way waits for it to land, then goes ahead',
    async (_, fn, then) => {
      let land: (r: Response) => void = () => {};
      const saving = new Promise<Response>((r) => (land = r));
      const answers: (() => Response | Promise<Response>)[] = [
        () => Response.json({ user: ALEX, docs: { cfg, 'm-2026-11': month } }),
        () => saving,
        () => Response.json({ ok: true, deleted: 2, user: NEXT }),
      ];
      const calls: string[] = [];
      vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
        calls.push(`${init.method ?? 'GET'} ${path}`);
        const a = answers.shift();
        if (!a) throw new Error(`no answer left for ${init.method} ${path}`);
        return a();
      });
      const { sync, docs } = await load();
      await sync.pull();
      log(docs, '2026-11-21', 12);
      vi.advanceTimersByTime(1300); // the save starts a moment after the change
      expect(calls).toEqual(['GET /api/docs', 'PUT /api/docs/m-2026-11']);
      const r = sync[fn]();
      setTimeout(() => land(Response.json({ ok: true, t: 200 })), 0);
      vi.advanceTimersByTime(10);
      expect(await r).toBe(true);
      // (Delete then asks /api/forget apart, hotfix 14 Dec.)
      expect(calls.slice(0, 3)).toEqual(['GET /api/docs', 'PUT /api/docs/m-2026-11', then]);
    },
  );
  it.each([['Delete', 'deleteAccountData']] as const)(
    '%s with an unsent change another device also changed (409): says so, and nothing is deleted or lost',
    async (_, fn) => {
      // The other device logged a different day of the same month first: the save is refused with its copy.
      const theirs = { t: 150, data: { ...month.data, '2026-11-22': { brisk: 40 } } };
      const { sync, docs, journal, calls } = await signedIn([ok({ error: 'changed elsewhere', doc: theirs }, 409)]);
      log(docs, '2026-11-21', 12);
      const r = await sync[fn]();
      expect(r).toMatch(/changed on another device/);
      expect(r).toMatch(/nothing was deleted\./i);
      expect(r).not.toMatch(/could not reach/i);
      // Nothing went to the account after the refused save, and the phone keeps both devices' days, still to send.
      expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(['GET /api/docs', 'PUT /api/docs/m-2026-11']);
      expect(docs.readDay('2026-11-21').brisk).toBe(12);
      expect(docs.readDay('2026-11-22').brisk).toBe(40);
      expect(journal.pendingCount()).toBe(1);
      expect(docs.hasPlan()).toBe(true);
      expect(location.reload).not.toHaveBeenCalled();
    },
  );
  it.each([['Delete', 'deleteAccountData']] as const)(
    '%s with an unsent change refused as from before (deleted elsewhere): says so, not "could not reach"',
    async (_, fn) => {
      // Final review r1 N2. The account was deleted on another device: this phone's save is refused.
      const { sync, docs, calls } = await signedIn([ok({ error: 'wrong account' }, 403), ok({ user: NEXT, docs: {} })]);
      log(docs, '2026-11-21', 12);
      const r = await sync[fn]();
      expect(r).toMatch(/changed on another device/);
      expect(r).toMatch(/nothing was deleted\./i);
      expect(r).not.toMatch(/could not reach/i);
      await vi.runAllTimersAsync();
      // Nothing went to the account after the refused save: the phone loads the account again instead.
      expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([
        'GET /api/docs',
        'PUT /api/docs/m-2026-11',
        'GET /api/docs',
      ]);
      expect(location.reload).toHaveBeenCalled();
    },
  );
  it('changes nothing on this phone when the server refuses or there is no signal', async () => {
    const { sync, docs } = await signedIn([ok({ error: 'too many requests' }, 429)]);
    expect(await sync.deleteAccountData()).not.toBe(true);
    expect(docs.hasPlan()).toBe(true);
    expect(location.reload).not.toHaveBeenCalled();
  });
});

describe('no restore (owner, 21 Dec)', () => {
  it('the app has no restore or erase, and ignores a restore offer from an older server', async () => {
    fakeServer([ok({ user: NEXT, docs: {}, restore: { until: Date.now() + 86_400_000 } })]);
    const { sync } = await load();
    await sync.pull();
    for (const k of ['kept', 'restoreKept', 'eraseKept']) expect(k in sync, k).toBe(false);
    expect(await import('../../src/app/lib/ui.ts').then((u) => JSON.stringify(u.ui.sheet))).toBe('null');
  });
  it('the delete sheet says plainly that it can’t be undone, with one way to delete and nothing to restore', async () => {
    const { createElement } = await import('react');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { fileURLToPath } = await import('node:url');
    const m = (await import(
      /* @vite-ignore */ fileURLToPath(new URL('../../src/app/components/sheets/account.tsx', import.meta.url))
    )) as Record<string, () => null>;
    const html = renderToStaticMarkup(createElement(m.DeleteAllSheet as () => null)).replace(/&#x27;/g, "'"),
      h = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(h).toContain("This can't be undone.");
    expect(h).not.toMatch(/7 days|restore|for good now|backup/i);
    expect(html.match(/<button[^>]*>[^<]*Delete[^<]*<\/button>/g)).toEqual([
      expect.stringContaining('Delete all data'),
    ]);
    expect('RestoreKeptSheet' in m || 'EraseKeptSheet' in m).toBe(false);
  });
});

describe('another phone, after a delete elsewhere', () => {
  it('drops its copy, unsaved changes included, sends nothing, and reloads', async () => {
    ls.setItem('plantracker:who', ALEX);
    ls.setItem('plantracker:cfg', JSON.stringify(cfg));
    ls.setItem('plantracker:m-2026-11', JSON.stringify({ t: 150, data: { '2026-11-22': { brisk: 9 } } }));
    ls.setItem('plantracker:sv', JSON.stringify({ cfg: 100, 'm-2026-11': 100 }));
    ls.setItem('plantracker:pending', JSON.stringify(['m-2026-11']));
    ls.setItem('plantracker:dirty', JSON.stringify({ 'm-2026-11': ['2026-11-22'] }));
    const calls = fakeServer([ok({ user: NEXT, docs: {} })]);
    const { sync, docs, journal } = await load();
    await sync.pull();
    await vi.runAllTimersAsync();
    expect(calls).toHaveLength(1); // nothing was sent
    expect(docs.hasPlan()).toBe(false);
    expect(docs.readDay('2026-11-22').brisk).toBeUndefined();
    expect(journal.pendingCount()).toBe(0);
    expect(sync.account).toBe(NEXT);
    expect(location.reload).toHaveBeenCalled();
  });
  it('a save refused as from before (wrong account) makes it load again, and then the same happens', async () => {
    const { docs, calls } = await signedIn([ok({ error: 'wrong account' }, 403), ok({ user: NEXT, docs: {} })]);
    log(docs, '2026-11-23', 1);
    await vi.advanceTimersByTimeAsync(1500);
    await vi.runAllTimersAsync();
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      'GET /api/docs',
      'PUT /api/docs/m-2026-11',
      'GET /api/docs',
    ]);
    expect(docs.hasPlan()).toBe(false);
    expect(location.reload).toHaveBeenCalled();
  });
  it('a delete from it refused as from before (wrong account) says so, loads again and reloads; nothing is lost', async () => {
    // Final review r1 B1: phone A deleted and set up again; this phone hasn't loaded since, so its delete is refused.
    const setUp = { cfg: { t: 300, data: defaultCfg() } };
    const { sync, docs, journal, calls } = await signedIn([
      ok({ error: 'wrong account' }, 403),
      ok({ user: NEXT, docs: setUp }),
    ]);
    const r = await sync.deleteAccountData();
    expect(r).toBe('Your data was changed on another device. Slancio is loading it again.');
    await vi.runAllTimersAsync();
    // Only the refused delete went to the account; then the account was loaded again.
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(['GET /api/docs', 'DELETE /api/docs', 'GET /api/docs']);
    expect(calls[1]?.headers['X-Slancio-Account']).toBe(ALEX);
    // The phone's old copy goes for the account's (the new set-up).
    expect(sync.account).toBe(NEXT);
    expect(docs.allDocs().cfg?.t).toBe(300);
    expect(docs.readDay('2026-11-20').brisk).toBeUndefined();
    expect(journal.pendingCount()).toBe(0);
    expect(location.reload).toHaveBeenCalled();
  });
  it('a different person on the phone is unchanged: the copy goes, with no reload', async () => {
    ls.setItem('plantracker:who', ALEX);
    ls.setItem('plantracker:cfg', JSON.stringify(cfg));
    fakeServer([ok({ user: 'sam@example.com', docs: {} })]);
    const { sync, docs } = await load();
    await sync.pull();
    expect(docs.hasPlan()).toBe(false);
    expect(location.reload).not.toHaveBeenCalled();
  });
  it('shows the account as the email, whatever the case of the account name', async () => {
    fakeServer([ok({ user: NEXT, docs: {} })]);
    const { sync } = await load();
    await sync.pull();
    expect(sync.shownAccount()).toBe(ALEX);
  });
});
