// Backup, restore and profile files, as text. Handing a file to the phone is done by the caller.
import { addD, later } from '../../../shared/model/dates.ts';
import { cleanDocs } from '../../../shared/model/validate.ts';
import { allDocs, cfg, replaceDocs } from '../docs.ts';
import { buildIcs } from '../ics.ts';
import { planEnd, planStart } from '../plan.ts';

/** Files larger than this are refused before they are read. */
export const MAX_FILE = 5_000_000;

/** Everything: the plan and every logged day. */
export function backupText(today: string): string {
  return JSON.stringify({ app: 'plan-tracker', v: 1, exported: today, docs: allDocs() });
}
/** Only the plan (schedule, workouts, meals, targets), never the logged history. */
export function profileText(today: string): string {
  const c = allDocs().cfg;
  return JSON.stringify(
    {
      app: 'plan-tracker',
      kind: 'setup',
      v: 1,
      exported: today,
      docs: { cfg: c ? { t: c.t, data: c.data } : undefined },
    },
    null,
    1,
  );
}
export type Restored = { ok: true; kind: 'setup' | 'backup' } | { ok: false; problem: string };
/** Loads a backup (replacing everything) or a profile (replacing only the plan). Every field is cleaned first. */
export function restoreFrom(txt: string): Restored {
  const bad: Restored = { ok: false, problem: 'That is not a valid setup or backup file' };
  if (txt.length > MAX_FILE) return bad;
  let o: { app?: unknown; kind?: unknown; docs?: unknown } | null;
  try {
    o = JSON.parse(txt) as typeof o;
  } catch {
    return bad;
  }
  if (!o || typeof o !== 'object' || o.app !== 'plan-tracker' || !o.docs) return bad;
  const c = cleanDocs(o.docs);
  if (!c.cfg) return bad;
  const setup = o.kind === 'setup';
  replaceDocs(c, setup);
  return { ok: true, kind: setup ? 'setup' : 'backup' };
}
/** The weekly schedule as a calendar file, repeating until the plan ends (or for 12 weeks if it already has). */
export function calendarText(today: string, now: Date): string {
  const end = planEnd(),
    from = later(planStart(), today);
  return buildIcs(cfg(), from, end > from ? end : addD(from, 12 * 7), now);
}
