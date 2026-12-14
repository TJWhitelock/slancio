// Social, stage 1, under random use: random sequences of choosing handles, switching search on and off, finding,
// asking, approving, declining, cancelling, unfollowing, removing, blocking, unblocking, deleting (kept 7 days, or for
// good), restoring and the 7-day run, by four made-up people. After every step, for everyone:
// - search never returns a hidden, blocked, blocking, deleted or own profile, and does return everyone else it matches;
// - each list and its count match the rows in the database, read here independently of the server's own queries;
// - no follow or request ever exists between a blocked pair, across deletes and coming back with a new handle;
// - a block stays until its blocker lifts it or leaves (blocks stick: a blocked person's delete doesn't lift it);
// - nobody deleted for good leaves a row behind but the blocks others placed on them, and no held handle holds an email.
import fc from 'fast-check';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { _resetLimitsForTest } from '../../src/worker/api.ts';
import { purgeKept } from '../../src/worker/gen.ts';
import { FMT } from '../../src/shared/model/carry.ts';
import { call, db, setUpServerTests, sqlite, token } from '../harness.ts';

setUpServerTests();
const PEOPLE = ['alex@example.com', 'sam@example.com', 'kim@example.com', 'jo@example.com'] as const;
type Who = 0 | 1 | 2 | 3;
// Every handle and name holds "zz", so one search should match everyone it is allowed to.
const HANDLES = ['zz_alex', 'zz_sam', 'zz_kim', 'zz_jo', 'zzz', 'zz_new'] as const;
const jwt: string[] = [];
beforeAll(async () => {
  for (const e of PEOPLE) jwt.push(await token({ email: e }));
});
const wipe = (): void => {
  for (const t of ['docs', 'kept', 'gens', 'push', 'profiles', 'follows', 'blocks', 'held_handles'])
    sqlite.exec(`DELETE FROM ${t}`);
};
beforeEach(wipe);

type Op =
  | { k: 'setMe'; who: Who; h: number; findable: boolean }
  | { k: 'find'; who: Who }
  | {
      k: 'request' | 'cancel' | 'approve' | 'decline' | 'unfollow' | 'remove' | 'block' | 'unblock';
      who: Who;
      to: number;
    }
  /** Asks and is approved at once, by whoever holds that handle now. */
  | { k: 'link'; who: Who; to: number }
  | { k: 'delete' | 'forever' | 'restore' | 'save'; who: Who }
  | { k: 'purge' };
const who = fc.constantFrom<Who>(0, 1, 2, 3);
/** Mostly the four starting handles, sometimes one nobody has yet. */
const to = fc.oneof({ weight: 5, arbitrary: fc.nat(3) }, { weight: 1, arbitrary: fc.integer({ min: 4, max: 5 }) });
const op: fc.Arbitrary<Op> = fc.oneof(
  { weight: 4, arbitrary: fc.record({ k: fc.constant('setMe' as const), who, h: fc.nat(5), findable: fc.boolean() }) },
  { weight: 6, arbitrary: fc.record({ k: fc.constant('link' as const), who, to }) },
  { weight: 2, arbitrary: fc.record({ k: fc.constant('find' as const), who }) },
  {
    weight: 14,
    arbitrary: fc.record({
      k: fc.constantFrom(
        'request' as const,
        'request' as const,
        'approve' as const,
        'approve' as const,
        'cancel' as const,
        'decline' as const,
        'unfollow' as const,
        'remove' as const,
        'block' as const,
        'unblock' as const,
      ),
      who,
      to,
    }),
  },
  {
    weight: 8,
    arbitrary: fc.record({
      k: fc.constantFrom(
        'delete' as const,
        'delete' as const,
        'forever' as const,
        'restore' as const,
        'restore' as const,
        'save' as const,
      ),
      who,
    }),
  },
  { weight: 1, arbitrary: fc.record({ k: fc.constant('purge' as const) }) },
);

async function apply(o: Op): Promise<number> {
  if (o.k === 'purge') {
    await purgeKept(db, Date.now() + 8 * 86_400_000);
    return 200;
  }
  const j = jwt[o.who] as string;
  const tag = async (): Promise<string> => JSON.parse((await call('/api/docs', { jwt: j })).text).user as string;
  switch (o.k) {
    case 'setMe':
      return (
        await call('/api/social/me', {
          method: 'PUT',
          jwt: j,
          // `findable` as an older app might send it: ignored since 13 Dec (everyone can be found).
          body: JSON.stringify({ handle: HANDLES[o.h], name: `Zz ${o.who}`, findable: o.findable }),
        })
      ).status;
    case 'link': {
      const asked = await call('/api/social/request', {
        method: 'POST',
        jwt: j,
        body: JSON.stringify({ handle: HANDLES[o.to] }),
      });
      if (asked.status !== 200) return asked.status;
      const holder = sqlite.prepare('SELECT user FROM profiles WHERE handle = ?').get(HANDLES[o.to] ?? '') as {
        user: string;
      };
      const mine = sqlite.prepare('SELECT handle FROM profiles WHERE user = ?').get(PEOPLE[o.who]) as {
        handle: string;
      };
      const by = PEOPLE.indexOf(holder.user as (typeof PEOPLE)[number]);
      return (
        await call('/api/social/approve', {
          method: 'POST',
          jwt: jwt[by],
          body: JSON.stringify({ handle: mine.handle }),
        })
      ).status;
    }
    case 'find':
      return (await call('/api/social/search?q=zz', { jwt: j })).status;
    case 'save':
      return (
        await call('/api/docs/m-2026-11', {
          method: 'PUT',
          jwt: j,
          body: JSON.stringify({ t: Date.now(), data: { '2026-11-20': { brisk: 5 } }, base: 0, fmt: FMT }),
          headers: { 'X-Slancio-Account': await tag() },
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
    case 'restore': {
      // Whoever has something kept, from this person on, so most restores have something to put back.
      const by = ([0, 1, 2, 3].map((i) => (o.who + i) % 4) as Who[]).find(
        (i) => sqlite.prepare('SELECT 1 FROM kept WHERE user = ?').get(PEOPLE[i]) !== undefined,
      );
      const jj = jwt[by ?? o.who] as string;
      const t = JSON.parse((await call('/api/docs', { jwt: jj })).text).user as string;
      return (
        await call('/api/kept/restore', { method: 'POST', jwt: jj, body: '', headers: { 'X-Slancio-Account': t } })
      ).status;
    }
    default: {
      // Mostly someone the change could apply to (a follow or request of theirs), so most changes do something.
      const me = PEOPLE[o.who];
      const rows: Record<string, string> = {
        approve:
          "SELECT p.handle FROM follows f JOIN profiles p ON p.user = f.follower WHERE f.followee = ? AND f.status = 'pending'",
        decline:
          "SELECT p.handle FROM follows f JOIN profiles p ON p.user = f.follower WHERE f.followee = ? AND f.status = 'pending'",
        remove:
          "SELECT p.handle FROM follows f JOIN profiles p ON p.user = f.follower WHERE f.followee = ? AND f.status = 'approved'",
        cancel:
          "SELECT p.handle FROM follows f JOIN profiles p ON p.user = f.followee WHERE f.follower = ? AND f.status = 'pending'",
        unfollow:
          "SELECT p.handle FROM follows f JOIN profiles p ON p.user = f.followee WHERE f.follower = ? AND f.status = 'approved'",
        unblock: 'SELECT p.handle FROM blocks b JOIN profiles p ON p.user = b.blocked WHERE b.blocker = ?',
      };
      // Sometimes a block on someone who has left, by its ref, as the Blocked list offers it.
      const left =
        o.k === 'unblock' && o.to % 3 === 1
          ? (sqlite
              .prepare(
                'SELECT b.ref FROM blocks b LEFT JOIN profiles p ON p.user = b.blocked WHERE b.blocker = ? AND p.user IS NULL',
              )
              .get(me) as { ref: string } | undefined)
          : undefined;
      if (left)
        return (await call('/api/social/unblock', { method: 'POST', jwt: j, body: JSON.stringify({ ref: left.ref }) }))
          .status;
      const sql = rows[o.k];
      const near = sql ? (sqlite.prepare(`${sql} ORDER BY p.handle`).all(me) as { handle: string }[]) : [];
      const handle = near.length && o.to % 3 !== 2 ? near[o.to % near.length]?.handle : HANDLES[o.to];
      return (await call(`/api/social/${o.k}`, { method: 'POST', jwt: j, body: JSON.stringify({ handle }) })).status;
    }
  }
}

type Prof = { user: string; handle: string; name: string; findable: number; until: number | null };
type Fol = { follower: string; followee: string; status: string };
type Blk = { blocker: string; blocked: string };
/** The truth, read straight from the tables and worked out here. */
function truth() {
  const profiles = sqlite.prepare('SELECT user, handle, name, findable, until FROM profiles').all() as Prof[];
  const follows = sqlite.prepare('SELECT follower, followee, status FROM follows').all() as Fol[];
  const blocks = sqlite.prepare('SELECT blocker, blocked FROM blocks').all() as Blk[];
  const prof = new Map(profiles.map((p) => [p.user, p]));
  const shown = (u: string): boolean => prof.get(u)?.until === null;
  const blocked = (a: string, b: string): boolean =>
    blocks.some((x) => (x.blocker === a && x.blocked === b) || (x.blocker === b && x.blocked === a));
  return { profiles, follows, blocks, prof, shown, blocked };
}

async function check(): Promise<void> {
  const t = truth();
  // No follow between a blocked pair; every row belongs to people who still have a profile.
  for (const f of t.follows) {
    expect(t.blocked(f.follower, f.followee)).toBe(false);
    expect(t.prof.has(f.follower) && t.prof.has(f.followee)).toBe(true);
    expect(f.follower).not.toBe(f.followee);
  }
  // A block belongs to a blocker who still has a profile; the person blocked may have left (blocks stick).
  for (const b of t.blocks) expect(t.prof.has(b.blocker)).toBe(true);
  for (let i = 0; i < PEOPLE.length; i++) {
    const me = PEOPLE[i] as string,
      j = jwt[i] as string;
    const mine = await call('/api/social', { jwt: j });
    expect(mine.status).toBe(200);
    expect(mine.text).not.toContain('example.com');
    const m = JSON.parse(mine.text) as {
      me: { handle: string } | null;
      paused?: { until: number };
      requests: { handle: string }[];
      following: { handle: string }[];
      followers: { handle: string }[];
      blocked: { handle: string }[];
      counts: { requests: number; following: number; followers: number };
    };
    const p = t.prof.get(me);
    expect(m.me?.handle ?? null).toBe(p && p.until === null ? p.handle : null);
    expect(m.paused?.until ?? null).toBe(p && p.until !== null ? p.until : null);
    const hs = (l: { handle: string }[]) => l.map((x) => x.handle).sort();
    const handleOf = (u: string): string => t.prof.get(u)?.handle ?? '?';
    const live = p?.until === null;
    const want = {
      requests: live
        ? t.follows
            .filter((f) => f.followee === me && f.status === 'pending' && t.shown(f.follower))
            .map((f) => handleOf(f.follower))
        : [],
      following: live
        ? t.follows
            .filter((f) => f.follower === me && f.status === 'approved' && t.shown(f.followee))
            .map((f) => handleOf(f.followee))
        : [],
      followers: live
        ? t.follows
            .filter((f) => f.followee === me && f.status === 'approved' && t.shown(f.follower))
            .map((f) => handleOf(f.follower))
        : [],
    };
    expect(hs(m.requests)).toEqual(want.requests.sort());
    expect(hs(m.following)).toEqual(want.following.sort());
    expect(hs(m.followers)).toEqual(want.followers.sort());
    expect(m.counts).toEqual({
      requests: m.requests.length,
      following: m.following.length,
      followers: m.followers.length,
    });
    // Search: exactly the people it may show.
    const s = await call('/api/social/search?q=zz', { jwt: j });
    if (!live) {
      expect(s.status).toBe(409);
      continue;
    }
    expect(s.status).toBe(200);
    expect(s.text).not.toContain('example.com');
    const got = (JSON.parse(s.text).results as { handle: string }[]).map((x) => x.handle).sort();
    const may = t.profiles
      .filter((x) => x.user !== me && x.until === null && !t.blocked(me, x.user))
      .map((x) => x.handle)
      .sort();
    expect(got).toEqual(may);
  }
}

describe('Social under random use', () => {
  it('search shows exactly who it may, and lists and counts always match the rows', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(op, { minLength: 1, maxLength: 40 }), async (ops) => {
        wipe();
        _resetLimitsForTest();
        // Everyone starts with a month saved and a profile, so deletes have something to keep and restore.
        for (const w of [0, 1, 2, 3] as const) {
          await apply({ k: 'save', who: w });
          await apply({ k: 'setMe', who: w, h: w, findable: true });
        }
        for (const o of ops) {
          const before = truth().blocks;
          const status = await apply(o);
          // Every answer is one the server means to give, never a crash.
          expect([200, 400, 404, 409]).toContain(status);
          // A delete hides the person at once; deleting for good leaves nothing of them.
          if (o.k === 'delete' || o.k === 'forever') {
            const me = PEOPLE[o.who] as string,
              t = truth();
            const mine = t.prof.get(me);
            if (o.k === 'delete' && mine) expect(mine.until).not.toBeNull();
            if (o.k === 'forever') {
              expect(JSON.stringify([t.profiles, t.follows])).not.toContain(me);
              expect(t.blocks.filter((b) => b.blocker === me)).toEqual([]);
            }
          }
          // Blocks stick: one that went was lifted by its blocker, or went with the blocker's own profile.
          const now = truth();
          for (const b of before)
            if (!now.blocks.some((x) => x.blocker === b.blocker && x.blocked === b.blocked))
              expect(
                (o.k === 'unblock' && PEOPLE[o.who] === b.blocker) || !now.prof.has(b.blocker),
                `${o.k} lifted a block it shouldn't`,
              ).toBe(true);
          // A held handle names nobody: no email, ever (review S5).
          expect(JSON.stringify(sqlite.prepare('SELECT * FROM held_handles').all())).not.toContain('@');
          _resetLimitsForTest();
          await check();
        }
      }),
      { numRuns: 150 },
    );
  }, 180_000);
});
