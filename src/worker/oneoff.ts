// One-off changes to stored data, each run once for the whole database. Deploys don't run migrations, so the Worker
// runs them on first use (gen.ts) and from the 15-minute run (index.ts); a row in `oneoff` says a job has run, so it
// never runs again. A job must be safe to run twice (two servers can start at once).
import type { Db } from './api.ts';

/** The "Your health" answers (20 Dec), erased on 22 Dec: taken out of every account's stored plan at once, not only
 *  when each person next opens the app (api.ts eraseHealth). The version (`t`) stays, as eraseHealth leaves it; a row
 *  that isn't valid JSON is left as it is. */
const HEALTH_JOB = 'erase-health-22dec',
  HEALTH_PATH = '$.settings.health';

let done = false;
export async function runOneOffs(db: Db): Promise<void> {
  if (done) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS oneoff (job TEXT PRIMARY KEY, at INTEGER NOT NULL)').bind().run();
  if (!(await db.prepare('SELECT 1 AS ran FROM oneoff WHERE job = ?').bind(HEALTH_JOB).first())) {
    await db
      .prepare(
        'UPDATE docs SET data = json_remove(data, ?) WHERE name = ? AND (CASE WHEN json_valid(data) THEN json_type(data, ?) END) IS NOT NULL',
      )
      .bind(HEALTH_PATH, 'cfg', HEALTH_PATH)
      .run();
    await db
      .prepare('INSERT INTO oneoff (job, at) VALUES (?, ?) ON CONFLICT(job) DO NOTHING')
      .bind(HEALTH_JOB, Date.now())
      .run();
  }
  done = true;
}
export const _resetOneOffsForTest = (): void => {
  done = false;
};
