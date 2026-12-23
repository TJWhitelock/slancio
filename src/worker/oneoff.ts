// One-off changes to stored data, each run once for the whole database. Deploys don't run migrations, so the Worker
// runs them on first use (gen.ts) and from the 15-minute run (index.ts); a row in `oneoff` says a job has run, so it
// never runs again. A job must be safe to run twice (two servers can start at once).
import { fold, planFriendsName } from '../shared/social.ts';
import type { Db } from './api.ts';

/** The "Your health" answers (20 Dec), erased on 22 Dec: taken out of every account's stored plan at once, not only
 *  when each person next opens the app (api.ts eraseHealth). The version (`t`) stays, as eraseHealth leaves it; a row
 *  that isn't valid JSON is left as it is. */
const HEALTH_JOB = 'erase-health-22dec',
  HEALTH_PATH = '$.settings.health';

/** The name Friends show is the plan's (security B-04), checked on every change from 23 Dec: a Friends name stored
 *  before then that differs takes the plan's, as the next change would. Only shown profiles, and only while the name is
 *  still the one read. A plan with no name, or a first name only that the Friends name starts with, keeps it. */
const FRIENDS_JOB = 'friends-name-23dec';

async function eraseHealth(db: Db): Promise<void> {
  await db
    .prepare(
      'UPDATE docs SET data = json_remove(data, ?) WHERE name = ? AND (CASE WHEN json_valid(data) THEN json_type(data, ?) END) IS NOT NULL',
    )
    .bind(HEALTH_PATH, 'cfg', HEALTH_PATH)
    .run();
}
async function friendsNames(db: Db): Promise<void> {
  // The profiles table may not exist yet on a database that has never used Friends.
  const has = await db
    .prepare("SELECT 1 AS y FROM sqlite_master WHERE type = 'table' AND name = ?")
    .bind('profiles')
    .first();
  if (!has) return;
  const { results } = await db
    .prepare(
      'SELECT p.user AS user, p.name AS name, d.data AS data FROM profiles p JOIN docs d ON d.user = p.user AND d.name = ? WHERE p.until IS NULL',
    )
    .bind('cfg')
    .all<{ user: string; name: string; data: string }>();
  for (const r of results) {
    let want: string | null = null;
    try {
      want = planFriendsName((JSON.parse(r.data) as { settings?: unknown }).settings, r.name);
    } catch {
      /* a plan that can't be read keeps its Friends name */
    }
    if (want === null || want === r.name) continue;
    await db
      .prepare('UPDATE profiles SET name = ?, fold = ? WHERE user = ? AND name = ? AND until IS NULL')
      .bind(want, fold(want), r.user, r.name)
      .run();
  }
}
const JOBS: [string, (db: Db) => Promise<void>][] = [
  [HEALTH_JOB, eraseHealth],
  [FRIENDS_JOB, friendsNames],
];

let done = false;
export async function runOneOffs(db: Db): Promise<void> {
  if (done) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS oneoff (job TEXT PRIMARY KEY, at INTEGER NOT NULL)').bind().run();
  for (const [job, run] of JOBS) {
    if (await db.prepare('SELECT 1 AS ran FROM oneoff WHERE job = ?').bind(job).first()) continue;
    await run(db);
    await db
      .prepare('INSERT INTO oneoff (job, at) VALUES (?, ?) ON CONFLICT(job) DO NOTHING')
      .bind(job, Date.now())
      .run();
  }
  done = true;
}
export const _resetOneOffsForTest = (): void => {
  done = false;
};
