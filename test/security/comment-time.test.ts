// Security D-09 (28 Dec audit): comment times went to everyone who can see the post to the millisecond, so a viewer
// could tell exactly when each commenter was active, while the post itself hides when it was made for that reason.
// They now go to the minute, as the bell's do. Made-up people only.
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { weekNow } from '../../src/worker/cards.ts';
import { call, setUpServerTests, sqlite, token } from '../harness.ts';

setUpServerTests();
const ALEX = 'alex@example.com',
  SAM = 'sam@example.com';
const jwt: Record<string, string> = {};
beforeAll(async () => {
  for (const e of [ALEX, SAM]) jwt[e] = await token({ email: e });
});
beforeEach(async () => {
  await call('/api/social', { jwt: jwt[ALEX] });
  for (const t of ['profiles', 'follows', 'blocks', 'held_handles', 'shares', 'cards', 'posts', 'kudos', 'comments'])
    sqlite.exec(`DELETE FROM ${t}`);
});
const api = async (who: string, path: string, body?: unknown) => {
  const r = await call(path, {
    method:
      body === undefined
        ? 'GET'
        : path === '/api/social/me' || path.endsWith('/share') || path.endsWith('/card')
          ? 'PUT'
          : 'POST',
    jwt: jwt[who],
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  expect(r.status, path).toBe(200);
  return JSON.parse(r.text);
};

describe('comment times go to the minute', () => {
  it('on a post page, for every viewer', async () => {
    await api(ALEX, '/api/social/me', { handle: 'alex_k', name: 'Alex' });
    await api(SAM, '/api/social/me', { handle: 'sam_p', name: 'Sam' });
    await api(ALEX, '/api/social/request', { handle: 'sam_p' });
    await api(SAM, '/api/social/approve', { handle: 'alex_k' });
    await api(SAM, '/api/social/share', { workouts: true, tops: true, target: true, names: true, protein: true });
    const week = weekNow();
    await api(SAM, '/api/social/card', { week, workouts: { n: 1, last: { name: 'Lower A', d: week, mins: 52 } } });
    const { posts } = await api(ALEX, '/api/social/feed');
    const pid = (posts as { pid: string; kind: string }[]).find((p) => p.kind === 'w')?.pid ?? '';
    await api(ALEX, '/api/social/comment', { pid, text: 'Well done' });
    // As stored: to the millisecond.
    const exact = Math.floor(Date.now() / 60_000) * 60_000 + 12_345;
    sqlite.prepare('UPDATE comments SET created = ?').run(exact);
    for (const who of [SAM, ALEX]) {
      const page = await api(who, `/api/social/post/${pid}`);
      const [c] = page.comments as { created: number }[];
      expect(c?.created).toBe(exact - 12_345);
      expect((c?.created ?? 1) % 60_000).toBe(0);
    }
  });
});
