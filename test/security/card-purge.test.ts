// Security D-06 (28 Dec audit): a weekly card from a past week showed nothing, but its row stayed until the next card
// replaced it, so someone who stopped opening the app left their last workout names, lifts and exam names in the
// database with no end. The 15-minute run now erases cards from before this week; this week's stays. Made-up people.
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import worker from '../../src/worker/index.ts';
import { weekNow } from '../../src/worker/cards.ts';
import { call, env, setUpServerTests, sqlite, token } from '../harness.ts';

setUpServerTests();
beforeAll(async () => {
  // The Social tables are made on first use.
  await call('/api/social', { jwt: await token() });
});
beforeEach(() => {
  sqlite.exec('DELETE FROM cards');
});
const card = (user: string, week: string) =>
  sqlite
    .prepare('INSERT INTO cards (user, week, data, updated) VALUES (?, ?, ?, ?)')
    .run(user, week, JSON.stringify({ week, tops: [{ name: 'Squat', w: 80, r: 5 }] }), Date.now());
/** The Monday `n` weeks before `week`. */
const weeksBefore = (week: string, n: number) =>
  new Date(Date.parse(`${week}T12:00:00Z`) - n * 7 * 86_400_000).toISOString().slice(0, 10);
async function run(): Promise<void> {
  const jobs: Promise<unknown>[] = [];
  await worker.scheduled({}, env, { waitUntil: (p) => void jobs.push(p) });
  await Promise.all(jobs);
}
const weeks = () => sqlite.prepare('SELECT user, week FROM cards ORDER BY user').all() as { week: string }[];

describe('the scheduled run purges past weeks’ cards', () => {
  it('last week’s card and older go; this week’s stays', async () => {
    const now = weekNow();
    card('alex@example.com', weeksBefore(now, 1));
    card('sam@example.com', weeksBefore(now, 10));
    card('kim@example.com', now);
    await run();
    expect(weeks()).toEqual([{ user: 'kim@example.com', week: now }]);
  });
});
