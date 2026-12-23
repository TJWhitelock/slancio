// Social, stage 1, in the app: the fixes from the security review (r1). An email typed into Find people is never sent
// (S2); a change from a list names the follow it showed (S5); the name and handle rules shared with the server (N1,
// N2); and nothing of the last person's Friends is left when another person signs in on the phone (N5). Storage and
// the server are fakes in memory. Made-up people only.
import { fileURLToPath } from 'node:url';
import type { FunctionComponent } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handleProblem, isHandle, looksLikeEmail, searchQuery, socialName } from '../../src/shared/social.ts';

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
function fakeServer(answers: (() => Response)[]) {
  const calls: Call[] = [];
  vi.stubGlobal('fetch', async (path: string, init: RequestInit = {}) => {
    calls.push({ method: init.method ?? 'GET', path, ...(typeof init.body === 'string' ? { body: init.body } : {}) });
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
const ALEX = 'alex@example.com',
  SAM = 'sam@example.com';
const LISTS = {
  me: { handle: 'alex_k', name: 'Alex' },
  requests: [
    { handle: 'jo_b', name: 'Jo', since: 300 },
    { handle: 'kim_r', name: 'Kim', since: 301 },
  ],
  following: [{ handle: 'sam_p', name: 'Sam', since: 100 }],
  followers: [{ handle: 'kim_r', name: 'Kim', since: 200 }],
  blocked: [],
  counts: { requests: 2, following: 1, followers: 1 },
  unseen: 2,
};
const EMPTY_LISTS = {
  me: null,
  requests: [],
  following: [],
  followers: [],
  blocked: [],
  counts: { requests: 0, following: 0, followers: 0 },
};

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal('localStorage', fakeStorage());
  vi.stubGlobal('location', { assign: vi.fn(), reload: vi.fn() });
  vi.stubGlobal('caches', { keys: async () => [], delete: async () => true });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
/** The app's sync and social, fresh, signed in as `who` (the account has answered once). */
async function signedIn(who: string, after: (() => Response)[] = []) {
  const calls = fakeServer([ok({ user: who, docs: {} }), ...after]);
  const sync = await import('../../src/app/lib/sync.ts');
  const social = await import('../../src/app/lib/social.ts');
  sync.loadPhoneCopy();
  await sync.pull();
  return { sync, social, calls };
}

describe('S2: an email typed into Find people never leaves the phone', () => {
  it('a search holding any @ but one at the start is no search at all', () => {
    for (const q of ['bob@example.com', 'sam@', '@@sam', '@sam@x', 'sa@m', 'sam＠example', 'sam﹫x']) {
      expect(searchQuery(q), q).toBeNull();
      expect(looksLikeEmail(q), q).toBe(true);
    }
    expect(searchQuery('@Sam')).toBe('sam');
    expect(searchQuery(' @Al ')).toBe('al');
    for (const q of ['@sam', 'sam', 'a', '@a']) expect(looksLikeEmail(q), q).toBe(false);
  });
  it('findPeople sends nothing for one, and says to search by name or @handle', async () => {
    const { social, calls } = await signedIn(ALEX, [ok({ results: [] })]);
    const before = calls.length;
    expect(await social.findPeople('bob@example.com')).toBe('Search by name or username, not email');
    expect(await social.findPeople('a')).toBe('Type at least two characters');
    expect(calls.length).toBe(before);
    expect(await social.findPeople('@Sam')).toEqual([]);
    expect(calls.at(-1)?.path).toBe('/api/social/search?q=sam');
    for (const c of calls) expect(c.path).not.toMatch(/%40|@/);
  });
});

describe('S5: a change from a list names the follow it showed', () => {
  it('the lists keep when each follow began; Block, Remove and Unfollow send it with the handle', async () => {
    const { social, calls } = await signedIn(ALEX, [
      ok(LISTS),
      ok({ ok: true }),
      ok(LISTS),
      ok({ ok: true }),
      ok(LISTS),
    ]);
    await social.loadSocial();
    expect(social.social.followers).toEqual([{ handle: 'kim_r', name: 'Kim', since: 200 }]);
    expect(social.social.following).toEqual([{ handle: 'sam_p', name: 'Sam', since: 100 }]);
    expect(await social.socialAct('block', 'kim_r', 200)).toBe(true);
    expect(calls.find((c) => c.path === '/api/social/block')?.body).toBe(
      JSON.stringify({ handle: 'kim_r', since: 200 }),
    );
    expect(await social.socialAct('unblock', 'kim_r')).toBe(true);
    expect(calls.find((c) => c.path === '/api/social/unblock')?.body).toBe(JSON.stringify({ handle: 'kim_r' }));
  });
  it('a follow that is no longer the one shown: "can’t be found", and the lists are loaded again', async () => {
    const { social, calls } = await signedIn(ALEX, [ok(LISTS), ok({ error: 'not found' }, 404), ok(EMPTY_LISTS)]);
    await social.loadSocial();
    expect(await social.socialAct('remove', 'kim_r', 199)).toBe('That person can’t be found');
    await vi.waitFor(() => expect(calls.filter((c) => c.path === '/api/social')).toHaveLength(2));
  });
  it('approving a request that has gone says so', async () => {
    const { social } = await signedIn(ALEX, [ok({ error: 'not found' }, 404), ok(EMPTY_LISTS)]);
    expect(await social.socialAct('approve', 'jo_b')).toBe('That request has gone');
  });
  it('the follow cap says what to do', async () => {
    const { social } = await signedIn(ALEX, [ok({ error: 'too many' }, 409)]);
    expect(await social.socialAct('request', 'jo_b')).toBe(
      'You can follow or ask up to 500 people. Cancel or unfollow someone first.',
    );
  });
});

describe('B1: a block on someone who has left Slancio', () => {
  const REF = 'ab'.repeat(16);
  const WITH_LEFT = {
    ...LISTS,
    blocked: [
      { handle: 'jo_b', name: 'Jo' },
      { left: true, ref: REF },
      { left: true, ref: 'nope' },
    ],
  };
  it('shows as "Someone who left Slancio", and Unblock sends only its ref', async () => {
    const { social, calls } = await signedIn(ALEX, [ok(WITH_LEFT), ok({ ok: true }), ok(LISTS)]);
    await social.loadSocial();
    // A ref that isn't one is dropped.
    expect(social.social.blocked).toEqual([
      { handle: 'jo_b', name: 'Jo' },
      { left: true, ref: REF },
    ]);
    const { createElement } = await import('react');
    const { renderToStaticMarkup } = await import('react-dom/server');
    // As the other page tests load a screen (social-app.test.ts), so the type check doesn't need JSX.
    const sheets = (await import(
      /* @vite-ignore */ fileURLToPath(new URL('../../src/app/components/sheets/social.tsx', import.meta.url))
    )) as Record<string, FunctionComponent>;
    const h = renderToStaticMarkup(createElement(sheets.SocialSettingsSheet as FunctionComponent));
    expect(h).toContain('Someone who left Slancio');
    expect(h).toContain('aria-label="Unblock Someone who left Slancio"');
    expect(h).toContain('aria-label="Unblock Jo"');
    expect(await social.unblock({ left: true, ref: REF })).toBe(true);
    expect(calls.find((c) => c.path === '/api/social/unblock')?.body).toBe(JSON.stringify({ ref: REF }));
  });
});

describe('N1 and N2: the name and handle rules shared with the server', () => {
  it('a name never holds an @ of any kind, nor only invisible characters', () => {
    for (const n of ['alex＠example', 'alex﹫x', '＠', 'a@b']) expect(socialName(n), n).toBeNull();
    for (const n of ['​​', '‎', ' ﻿ ', '⁦⁩', '‪‮', '‌‍‏', '⁠؜']) expect(socialName(n), JSON.stringify(n)).toBeNull();
    expect(socialName('‎A​l‏e‪x⁦ K﻿')).toBe('Alex K');
    expect(socialName('Zoë')).toBe('Zoë');
  });
  it('a handle that reads as slancio, admin or support, or as another reserved word, is reserved', () => {
    for (const h of [
      'slancio_team',
      's1ancio',
      'slanci0',
      'admin_1',
      'a_d_m_i_n',
      'supp0rt',
      'he1p',
      'm_e',
      'y0u',
      'friends_',
    ])
      expect([isHandle(h), handleProblem(h)], h).toEqual([false, 'That username is reserved']);
    for (const h of ['slancy', 'admiral', 'helper', 'mel', 'youth', 'friend', 'supper', 'alex_k'])
      expect([isHandle(h), handleProblem(h)], h).toEqual([true, null]);
  });
});

describe('N5: another person signing in on the phone', () => {
  it('leaves nothing of the last person’s Friends, and the next look asks the account at once', async () => {
    const { sync, social, calls } = await signedIn(ALEX, [ok(LISTS), ok({ user: SAM, docs: {} }), ok(EMPTY_LISTS)]);
    social.loadSocialSoon();
    await vi.waitFor(() => expect(social.social.loaded).toBe(true));
    expect(social.friendsDot()).toBe(true);
    expect(social.newWords()).toBe('2 new notifications');
    // Sam signs in on this phone.
    await sync.pull();
    expect(sync.account).toBe(SAM);
    expect(social.friendsDot()).toBe(false);
    expect(social.newWords()).toBe('0 new notifications');
    expect(social.social.loaded).toBe(false);
    expect(social.social.requests).toEqual([]);
    expect(social.social.followers).toEqual([]);
    // Not a minute later: Today asks for Sam's at once.
    social.loadSocialSoon();
    await vi.waitFor(() => expect(calls.filter((c) => c.path === '/api/social')).toHaveLength(2));
    await vi.waitFor(() => expect(social.social.loaded).toBe(true));
    expect(social.social.me).toBeNull();
  });
});

describe('your picture on the You tab at once (the owner, 13 Dec)', () => {
  const PIC = { ...LISTS, me: { handle: 'alex_k', name: 'Alex', pic: 4 } };
  it('the picture last seen on this phone shows before Friends has loaded, and follows what the account says', async () => {
    const { social } = await signedIn(ALEX, [ok(PIC), ok(LISTS)]);
    expect(social.myPic()).toBeNull();
    await social.loadSocial();
    expect(social.myPic()).toBe('/api/social/pic/alex_k?v=4');
    // The app opened again: nothing loaded yet, and the picture is there already.
    vi.resetModules();
    const again = await import('../../src/app/lib/social.ts');
    expect(again.social.loaded).toBe(false);
    expect(again.myPic()).toBe('/api/social/pic/alex_k?v=4');
    // Taken away since (on another phone): gone once the account says so, and not shown on the next opening either.
    await again.loadSocial();
    expect(again.myPic()).toBeNull();
    vi.resetModules();
    expect((await import('../../src/app/lib/social.ts')).myPic()).toBeNull();
  });
  it('a kept value that isn’t a picture address of the same shape is ignored', async () => {
    const { social } = await signedIn(ALEX);
    for (const bad of [
      '/api/social/pic/../export',
      '/api/social/pic/a?v=1&x=2',
      'javascript:alert(1)',
      '//example.com/a?v=1',
      '/api/social/pic/a/b?v=1',
    ]) {
      localStorage.setItem('plantracker:mypic', bad);
      expect(social.myPic(), bad).toBeNull();
    }
    localStorage.setItem('plantracker:mypic', '/api/social/pic/alex_k?v=4');
    expect(social.myPic()).toBe('/api/social/pic/alex_k?v=4');
  });
  it('none while Friends is paused, and none kept for the next person on this phone', async () => {
    const { sync, social } = await signedIn(ALEX, [
      ok(PIC),
      ok({ ...PIC, paused: { until: Date.now() + 86_400_000 } }),
      ok({ user: SAM, docs: {} }),
    ]);
    await social.loadSocial();
    await social.loadSocial();
    expect(social.myPic()).toBeNull();
    // Alex's picture is kept again, then Sam signs in.
    localStorage.setItem('plantracker:mypic', '/api/social/pic/alex_k?v=4');
    await sync.pull();
    expect(sync.account).toBe(SAM);
    expect(social.myPic()).toBeNull();
    expect(localStorage.getItem('plantracker:mypic')).toBeNull();
  });
});

describe('review r2: the name and handle rules shared with the server', () => {
  it('a name of only blank-looking fillers is no name; with letters it is kept as typed', () => {
    for (const n of ['\u3164', '\u2800\u2800', '\u115F', '\u1160', '\uFFA0', ' \u3164 \u2800 '])
      expect(socialName(n), JSON.stringify(n)).toBeNull();
    expect(socialName('Alex\u3164')).toBe('Alex\u3164');
  });
  it('a handle is reserved if it reads as one with 1 as i or as l', () => {
    for (const h of ['adm1n', 'sett1ngs', 'fr1ends', 'slancl0', 'he1p', 'h3lp', 'sl4ncio'])
      expect([isHandle(h), handleProblem(h)], h).toEqual([false, 'That username is reserved']);
    for (const h of ['adm1ral', 'he1per', 'a1ex_k', 'fr1end'])
      expect([isHandle(h), handleProblem(h)], h).toEqual([true, null]);
  });
});
