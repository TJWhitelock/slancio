// Social, stage 2, in the app: sending your weekly card. Nothing is sent before the account has confirmed who is
// signed in, or before "What I share" has been saved; once saved, the card is sent with this account's name, only the
// areas switched on, and again only when it changes. Storage and the server are fakes in memory. Made-up people only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addD } from '../../src/shared/model/dates.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { type Card, parseCard, SHARE_OFF } from '../../src/shared/social.ts';
/** Finished workouts and the week's study target on (the defaults before 17 Dec, now off until chosen). */
const WT = { ...SHARE_OFF, workouts: true, target: true };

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
type Call = { method: string; path: string; body?: string; account?: string };
/** A fake account: answers each path from `routes` (the last answer repeats). */
function fakeServer(routes: Record<string, () => Response>) {
  const calls: Call[] = [];
  vi.stubGlobal('fetch', async (path: string, init: RequestInit = {}) => {
    const h = new Headers(init.headers);
    const method = init.method ?? 'GET';
    calls.push({
      method,
      path,
      ...(typeof init.body === 'string' ? { body: init.body } : {}),
      ...(h.get('X-Slancio-Account') ? { account: h.get('X-Slancio-Account') as string } : {}),
    });
    const a = routes[`${method} ${path}`];
    if (!a) throw new Error(`no answer for ${method} ${path}`);
    return a();
  });
  return calls;
}
const ok =
  (body: unknown, status = 200) =>
  () =>
    Response.json(body, { status });
const ALEX = 'alex@example.com';
const WEEK = '2026-11-23',
  TODAY = addD(WEEK, 3);
/** The account's copy: the starter plan, and a finished workout on Monday. */
function account() {
  const c = defaultCfg();
  c.settings.start = '2026-11-16';
  return {
    user: ALEX,
    docs: {
      cfg: { t: 1, data: c },
      'm-2026-11': { t: 1, data: { [WEEK]: { gym: { choice: 'lowerA', done: true, s: '18:00', e: '18:52' } } } },
    },
  };
}

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T20:00:00`));
  vi.stubGlobal('localStorage', fakeStorage());
  vi.stubGlobal('location', { assign: vi.fn(), reload: vi.fn() });
  vi.stubGlobal('caches', { keys: async () => [], delete: async () => true });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
async function app(routes: Record<string, () => Response>, load = true) {
  const calls = fakeServer({ 'GET /api/docs': ok(account()), ...routes });
  const sync = await import('../../src/app/lib/sync.ts');
  const docs = await import('../../src/app/lib/docs.ts');
  const share = await import('../../src/app/lib/sharecard.ts');
  sync.loadPhoneCopy();
  if (load) await sync.pull();
  return { sync, docs, share, calls };
}
const sentCards = (calls: Call[]): Card[] =>
  calls.filter((c) => c.method === 'PUT' && c.path === '/api/social/card').map((c) => JSON.parse(c.body ?? '{}'));

describe('sending your card', () => {
  it('sends nothing before the account has confirmed who is signed in', async () => {
    const { share, calls } = await app({}, false);
    await share.publish();
    expect(calls).toEqual([]);
  });
  it('sends nothing before "What I share" has been saved, or with no profile, or while paused', async () => {
    for (const answer of [ok({ share: null }), ok({ error: 'no profile' }, 409), ok({ error: 'paused' }, 409)]) {
      vi.resetModules();
      const { share, calls } = await app({ 'GET /api/social/share': answer });
      await share.publish();
      expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(['GET /api/docs', 'GET /api/social/share']);
      expect(sentCards(calls)).toEqual([]);
    }
  });
  it('once saved: the card for the areas switched on, with this account’s name, and again only when it changes', async () => {
    const { share, docs, calls } = await app({
      'GET /api/social/share': ok({ share: WT }),
      'PUT /api/social/card': ok({ ok: true }),
    });
    await share.publish();
    const [first] = sentCards(calls);
    expect(first).toEqual({ week: WEEK, workouts: { n: 1, last: { name: 'Lower A', d: WEEK, mins: 52 } } });
    expect(parseCard(first, WEEK)).toEqual(first);
    expect(calls.find((c) => c.path === '/api/social/card')?.account).toBe(ALEX);
    // The same card is not sent again.
    await share.publish();
    expect(sentCards(calls)).toHaveLength(1);
    // A change made here: a second workout, so a new card.
    docs.editDay(addD(WEEK, 1)).gym = { choice: 'upper', done: true };
    docs.saveDay(addD(WEEK, 1));
    await share.publish();
    expect(sentCards(calls).map((c) => c.workouts?.n)).toEqual([1, 2]);
    for (const c of calls) expect(c.body ?? '').not.toContain('example.com');
  });
  it('switching everything off sends a card with nothing on it', async () => {
    const { share, calls } = await app({
      'GET /api/social/share': ok({ share: SHARE_OFF }),
      'PUT /api/social/card': ok({ ok: true }),
    });
    await share.publish();
    expect(sentCards(calls)).toEqual([{ week: WEEK }]);
  });
  it('when the week turns, the new week’s card is sent', async () => {
    const { share, calls } = await app({
      'GET /api/social/share': ok({ share: WT }),
      'PUT /api/social/card': ok({ ok: true }),
    });
    await share.publish();
    vi.setSystemTime(new Date(`${addD(WEEK, 7)}T08:00:00`));
    await share.publish();
    expect(sentCards(calls).map((c) => c.week)).toEqual([WEEK, addD(WEEK, 7)]);
    expect(sentCards(calls)[1]).toEqual({ week: addD(WEEK, 7) });
  });
});

describe('the week is London’s, wherever the phone is (review leftovers, 13 Dec)', () => {
  it('a phone already on Monday (Auckland) while London is still on Sunday sends London’s week', async () => {
    const tz = process.env.TZ;
    process.env.TZ = 'Pacific/Auckland';
    try {
      const { share, calls } = await app({
        'GET /api/social/share': ok({ share: WT }),
        'PUT /api/social/card': ok({ ok: true }),
      });
      // Sunday 20:00 in London is Monday 09:00 in Auckland.
      vi.setSystemTime(new Date(`${addD(WEEK, 6)}T20:00:00Z`));
      await share.publish();
      expect(sentCards(calls).map((c) => c.week)).toEqual([WEEK]);
    } finally {
      // Unset again if it was unset (assigning undefined would set the text "undefined").
      if (tz === undefined) delete process.env.TZ;
      else process.env.TZ = tz;
    }
  });
  it('in summer time too, on a phone in New York: Monday 00:30 in London is the next week there (review r2)', async () => {
    const tz = process.env.TZ;
    // A phone whose own date is still Sunday when London's is Monday, so only London's week can pass.
    process.env.TZ = 'America/New_York';
    try {
      const { share, calls } = await app({
        'GET /api/social/share': ok({ share: WT }),
        'PUT /api/social/card': ok({ ok: true }),
      });
      // A week in June (British Summer Time): its Sunday at 22:30 UTC is 23:30 in London (18:30 in New York).
      const june = '2026-06-15';
      vi.setSystemTime(new Date(`${addD(june, 6)}T22:30:00Z`));
      await share.publish();
      expect(sentCards(calls).map((c) => c.week)).toEqual([june]);
      // An hour later London is on Monday (New York still Sunday evening): the next week.
      vi.setSystemTime(new Date(`${addD(june, 6)}T23:30:00Z`));
      await share.publish();
      expect(sentCards(calls).map((c) => c.week)).toEqual([june, addD(june, 7)]);
    } finally {
      if (tz === undefined) delete process.env.TZ;
      else process.env.TZ = tz;
    }
  });
});

describe('reading someone’s card', () => {
  const card = { week: WEEK, workouts: { n: 1, last: { name: 'Lower A', d: WEEK } } };
  it('is read as strictly as the account reads it: anything off the list and the card is nothing', async () => {
    const { calls } = await app({
      'GET /api/social/cards': ok({
        cards: [
          { handle: 'sam_p', card },
          { handle: 'kim_r', card: { ...card, weight: 70 } },
          { handle: 'jo_b', card: null },
        ],
      }),
      'GET /api/social/p/kim_r': ok({
        profile: { handle: 'kim_r', name: 'Kim', state: 'following', card: { ...card, meals: [] } },
      }),
      'GET /api/social/p/sam_p': ok({ profile: { handle: 'sam_p', name: 'Sam', state: 'following', card } }),
    });
    const social = await import('../../src/app/lib/social.ts');
    await social.loadCards();
    expect(social.social.cards).toEqual({ sam_p: card, kim_r: null, jo_b: null });
    await social.loadFriend('kim_r');
    expect(social.social.seen).toEqual({ handle: 'kim_r', name: 'Kim', state: 'following', card: null });
    await social.loadFriend('sam_p');
    expect(social.social.seen?.card).toEqual(card);
    expect(calls.length).toBeGreaterThan(0);
  });
});
