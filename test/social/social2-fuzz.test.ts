// Social, stage 2, under random use: random sequences of asking, approving, unfollowing, removing, blocking and
// unblocking, switching areas on and off, sending cards, the week turning, deleting (erased at once), a profile hidden
// as a delete before 21 Dec left it, the run and coming back, by four made-up people. After every step, for every viewer and owner, the
// cards the viewer receives (Friends' list and each profile) are exactly what the rules allow, worked out here from the
// tables independently of the server's own query: only areas switched on now, only from an owner the viewer follows
// (approved), with no block either way, neither paused, for the current week; and no answer holds an email.
import fc from 'fast-check';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { _resetLimitsForTest } from '../../src/worker/api.ts';
import { weekNow } from '../../src/worker/cards.ts';
import { purgeKept } from '../../src/worker/gen.ts';
import { FMT } from '../../src/shared/model/carry.ts';
import { addD } from '../../src/shared/model/dates.ts';
import { type Card, SHARE_KEYS, type Share, type ShareKey } from '../../src/shared/social.ts';
import { call, db, setUpServerTests, sqlite, token } from '../harness.ts';

setUpServerTests();
const PEOPLE = ['alex@example.com', 'sam@example.com', 'kim@example.com', 'jo@example.com'] as const;
const HANDLES = ['zz_alex', 'zz_sam', 'zz_kim', 'zz_jo'] as const;
type Who = 0 | 1 | 2 | 3;
const jwt: string[] = [];
beforeAll(async () => {
  for (const e of PEOPLE) jwt.push(await token({ email: e }));
});
const TABLES = ['docs', 'gens', 'push', 'profiles', 'follows', 'blocks', 'held_handles', 'shares', 'cards'];
const wipe = (): void => {
  for (const t of TABLES) sqlite.exec(`DELETE FROM ${t}`);
};
beforeEach(async () => {
  await call('/api/social', { jwt: jwt[0] });
  wipe();
});

type Op =
  | { k: 'request' | 'approve' | 'link' | 'unfollow' | 'remove' | 'block' | 'unblock'; who: Who; to: Who }
  | { k: 'share'; who: Who; on: Share }
  | { k: 'card'; who: Who; areas: ShareKey[] }
  | { k: 'delete' | 'forever' | 'hide' | 'rejoin' | 'save' | 'stale'; who: Who }
  | { k: 'purge' };
const who = fc.constantFrom<Who>(0, 1, 2, 3);
const shareArb = fc.record(
  Object.fromEntries(SHARE_KEYS.map((k) => [k, fc.boolean()])) as Record<ShareKey, fc.Arbitrary<boolean>>,
);
const op: fc.Arbitrary<Op> = fc.oneof(
  {
    weight: 12,
    arbitrary: fc.record({
      k: fc.constantFrom(
        'request' as const,
        'approve' as const,
        'link' as const,
        'link' as const,
        'unfollow' as const,
        'remove' as const,
        'block' as const,
        'unblock' as const,
      ),
      who,
      to: who,
    }),
  },
  { weight: 5, arbitrary: fc.record({ k: fc.constant('share' as const), who, on: shareArb }) },
  {
    weight: 6,
    arbitrary: fc.record({ k: fc.constant('card' as const), who, areas: fc.subarray([...SHARE_KEYS]) }),
  },
  {
    weight: 6,
    arbitrary: fc.record({
      k: fc.constantFrom(
        'delete' as const,
        'forever' as const,
        'hide' as const,
        'rejoin' as const,
        'save' as const,
        'stale' as const,
      ),
      who,
    }),
  },
  { weight: 1, arbitrary: fc.record({ k: fc.constant('purge' as const) }) },
);

/** A card with the areas asked for (the owner's app may send any it builds; the server keeps those switched on). */
function cardWith(areas: ShareKey[]): Card {
  const w = weekNow(),
    c: Card = { week: w };
  for (const a of areas) {
    if (a === 'workouts') c.workouts = { n: 2, last: { name: 'Lower A', d: w, mins: 40 } };
    if (a === 'tops') c.tops = [{ name: 'Squat', w: 60, r: 5 }];
    if (a === 'target') c.target = true;
    if (a === 'names') c.names = { hit: ['Practice Exam'], done: [{ plan: 'Practice Exam', d: w }] };
    if (a === 'protein') c.protein = { days: 1 };
  }
  return c;
}

async function apply(o: Op): Promise<number> {
  if (o.k === 'purge') {
    await purgeKept(db, Date.now() + 8 * 86_400_000);
    return 200;
  }
  const j = jwt[o.who] as string;
  const tag = async (): Promise<string> => JSON.parse((await call('/api/docs', { jwt: j })).text).user as string;
  const post = (what: string, handle: string, as = j) =>
    call(`/api/social/${what}`, { method: 'POST', jwt: as, body: JSON.stringify({ handle }) });
  switch (o.k) {
    case 'request':
    case 'unfollow':
    case 'block':
    case 'unblock':
      return (await post(o.k, HANDLES[o.to])).status;
    case 'approve':
    case 'remove':
      return (await post(o.k, HANDLES[o.to])).status;
    case 'link': {
      const r = await post('request', HANDLES[o.to]);
      if (r.status !== 200) return r.status;
      return (await post('approve', HANDLES[o.who], jwt[o.to])).status;
    }
    case 'share':
      return (
        await call('/api/social/share', {
          method: 'PUT',
          jwt: j,
          body: JSON.stringify(o.on),
          headers: { 'X-Slancio-Account': await tag() },
        })
      ).status;
    case 'card':
      return (
        await call('/api/social/card', {
          method: 'PUT',
          jwt: j,
          body: JSON.stringify(cardWith(o.areas)),
          headers: { 'X-Slancio-Account': await tag() },
        })
      ).status;
    case 'stale':
      // The week turns for this card: as if it was sent last week.
      sqlite
        .prepare('UPDATE cards SET week = ?, data = ? WHERE user = ?')
        .run(
          addD(weekNow(), -7),
          JSON.stringify({ ...cardWith([...SHARE_KEYS]), week: addD(weekNow(), -7) }),
          PEOPLE[o.who],
        );
      return 200;
    case 'save':
      return (
        await call('/api/docs/m-2026-11', {
          method: 'PUT',
          jwt: j,
          body: JSON.stringify({ t: Date.now(), data: { '2026-11-20': { brisk: 5 } }, base: 0, fmt: FMT }),
          headers: { 'X-Slancio-Account': await tag() },
        })
      ).status;
    case 'rejoin':
      return (
        await call('/api/social/me', {
          method: 'PUT',
          jwt: j,
          body: JSON.stringify({ handle: HANDLES[o.who], name: `Zz ${o.who}` }),
        })
      ).status;
    case 'delete':
    case 'forever':
      return (
        await call(`/api/docs${o.k === 'forever' ? '?forever=1' : ''}`, {
          method: 'DELETE',
          jwt: j,
          body: '',
          headers: { 'X-Slancio-Account': await tag() },
        })
      ).status;
    case 'hide':
      // As a delete before 21 Dec left a profile: hidden until the run removes it.
      sqlite.prepare('UPDATE profiles SET until = ? WHERE user = ?').run(Date.now() + 5 * 86_400_000, PEOPLE[o.who]);
      return 200;
  }
}

/** What viewer `v` may see of owner `o`, worked out here from the tables: null for nothing, else the areas. */
function allowed(v: string, o: string): ShareKey[] | null {
  const prof = (u: string) =>
    sqlite.prepare('SELECT until FROM profiles WHERE user = ?').get(u) as { until: number | null } | undefined;
  const pv = prof(v),
    po = prof(o);
  if (!pv || !po || pv.until !== null || po.until !== null) return null;
  const follow = sqlite
    .prepare("SELECT 1 AS y FROM follows WHERE follower = ? AND followee = ? AND status = 'approved'")
    .get(v, o);
  if (v !== o && !follow) return null;
  const block = sqlite
    .prepare('SELECT 1 AS y FROM blocks WHERE (blocker = ? AND blocked = ?) OR (blocker = ? AND blocked = ?)')
    .get(v, o, o, v);
  if (block) return null;
  const s = sqlite.prepare('SELECT * FROM shares WHERE user = ?').get(o) as Record<string, number> | undefined,
    c = sqlite.prepare('SELECT week, data FROM cards WHERE user = ?').get(o) as
      | { week: string; data: string }
      | undefined;
  if (!s || !c || c.week !== weekNow()) return [];
  const stored = JSON.parse(c.data) as Card;
  return SHARE_KEYS.filter(
    (k) =>
      s[k] === 1 &&
      stored[k] !== undefined &&
      (k !== 'names' || !!stored.names?.done || (s.target === 1 && !!stored.target)),
  );
}

/** How many cards with something on them were seen, so the run is known to have tested more than empty answers. */
let shown = 0;
async function check(): Promise<void> {
  const week = weekNow();
  for (let i = 0; i < 4; i++) {
    const me = PEOPLE[i] as string;
    const list = await call('/api/social/cards', { jwt: jwt[i] });
    expect(list.text).not.toContain('example.com');
    const got: Record<string, Card | null> =
      list.status === 200
        ? Object.fromEntries(
            (JSON.parse(list.text).cards as { handle: string; card: Card | null }[]).map((x) => [x.handle, x.card]),
          )
        : {};
    if (list.status !== 200) expect(list.status).toBe(409);
    for (let k = 0; k < 4; k++) {
      if (k === i) continue;
      const owner = PEOPLE[k] as string,
        handle = (
          sqlite.prepare('SELECT handle FROM profiles WHERE user = ?').get(owner) as { handle: string } | undefined
        )?.handle,
        may = allowed(me, owner);
      const fromList = handle ? got[handle] : undefined;
      const prof = handle ? await call(`/api/social/p/${handle}`, { jwt: jwt[i] }) : null;
      expect(prof?.text ?? '').not.toContain('example.com');
      const fromProfile =
        prof?.status === 200 ? (JSON.parse(prof.text).profile.card as Card | null | undefined) : undefined;
      for (const c of [fromList, fromProfile]) {
        if (may === null) {
          // Not allowed: no card at all (not even an empty one).
          expect(c ?? null, `${me} sees ${owner}`).toBeNull();
          continue;
        }
        if (c === undefined) continue; // not on that read (e.g. a profile of someone blocked or paused)
        const areas = c ? SHARE_KEYS.filter((a) => c[a] !== undefined) : [];
        expect(areas, `${me} sees ${owner}`).toEqual(may);
        if (c) {
          expect(c.week).toBe(week);
          shown++;
        }
      }
      if (may !== null) expect(handle && Object.hasOwn(got, handle), `${me} lists ${owner}`).toBe(true);
    }
  }
}

describe('Cards under random use', () => {
  it('a viewer only ever receives areas switched on, from an owner they follow (approved), unblocked, unpaused, this week', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(op, { minLength: 1, maxLength: 30 }),
        fc.array(shareArb, { minLength: 4, maxLength: 4 }),
        async (ops, starts) => {
          wipe();
          _resetLimitsForTest();
          // Everyone starts with a month saved, a profile, some switches on and a full card sent, and follows the next
          // person round (approved), so most runs have cards to see before the random steps change things.
          for (const w of [0, 1, 2, 3] as const) {
            await apply({ k: 'save', who: w });
            await apply({ k: 'rejoin', who: w });
          }
          for (const w of [0, 1, 2, 3] as const) {
            await apply({ k: 'share', who: w, on: starts[w] as Share });
            await apply({ k: 'card', who: w, areas: [...SHARE_KEYS] });
            await apply({ k: 'link', who: w, to: ((w + 1) % 4) as Who });
          }
          await check();
          for (const o of ops) {
            const status = await apply(o);
            expect([200, 400, 403, 404, 409]).toContain(status);
            _resetLimitsForTest();
            await check();
          }
        },
      ),
      { numRuns: 120 },
    );
    expect(shown).toBeGreaterThan(50);
  }, 300_000);
});
