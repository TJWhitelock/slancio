// Deleting erases everything at once (owner, 21 Dec), and no phone can bring it back by saving an old copy.
//
// Each person has a generation: 0 until they first delete, then one more for each delete (and, before 21 Dec, each
// restore). The account name
// the server hands to the app (`user` in GET /api/docs) is their email with the case of some letters changed for that
// generation (generation 0: the email as it is, so nothing changes for anyone who never deletes). Every version of the
// app, the ones already on phones included, keeps that name and sends it back with each save (X-Slancio-Account).
// The account is still the email, compared without case (api.ts checkWrite); the exact name says which generation
// the phone's copy is from. A save from a copy made before the latest delete is refused as "wrong account",
// which every version of the app answers by loading the account again; it then sees a different name and drops its
// copy, unsaved changes included, before taking the account's (sync.ts load). So an old copy never reaches the account.
import type { Db } from './api.ts';
import { runOneOffs } from './oneoff.ts';
import { purgeSocial } from './socialdb.ts';

/** The account name for a generation: the email (lower case, from the sign-in), with letters counted from the end put
 *  in capitals by the bits of a number that changes with every generation. Never the plain email after a delete, and
 *  never the same for two generations in a row (an address has at least two letters, in its ending). Known limit
 *  (docs/sync.md): with n letters a–z (at most 24) the names repeat every 2^n − 1 generations, and an address with
 *  fewer than two such letters keeps its plain name. Only case changes, so every app version shows and sends it as before. */
export function accountTag(user: string, gen: number): string {
  if (!(gen > 0)) return user;
  const at: number[] = [];
  for (let i = user.length - 1; i >= 0 && at.length < 24; i--) if (/[a-z]/.test(user[i] ?? '')) at.push(i);
  if (at.length < 2) return user;
  const k = ((gen - 1) % (2 ** at.length - 1)) + 1,
    out = [...user];
  at.forEach((i, b) => {
    if (k & (1 << b)) out[i] = (out[i] ?? '').toUpperCase();
  });
  return out.join('');
}

/** The generations table. Deploys don't run schema.sql, so the Worker makes it on first use (once per instance), as
 *  it does the reminders table. The same statement is in schema.sql. The one-off data jobs (oneoff.ts) run here too:
 *  one that fails never fails the request, and is tried again by the 15-minute run. */
let ready = false;
export async function ensureGenTable(db: Db): Promise<void> {
  if (ready) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS gens (user TEXT PRIMARY KEY, gen INTEGER NOT NULL)').bind().run();
  ready = true;
  await runOneOffs(db).catch(() => undefined);
}
export const _resetGenTableForTest = (): void => {
  ready = false;
};

/** The person's generation (0 if they have never deleted). */
export async function readGen(db: Db, user: string): Promise<number> {
  await ensureGenTable(db);
  return (await db.prepare('SELECT gen FROM gens WHERE user = ?').bind(user).first<{ gen: number }>())?.gen ?? 0;
}

/** The scheduled run: erases what deletes before 21 Dec kept for 7 days to restore (the whole table goes), and the
 *  Friends profiles those deletes hid (socialdb.ts). Nothing is kept any more, so after the first run this finds
 *  nothing. */
export async function purgeKept(db: Db, now = Date.now()): Promise<void> {
  await db.prepare('DROP TABLE IF EXISTS kept').bind().run();
  await purgeSocial(db, now);
}
