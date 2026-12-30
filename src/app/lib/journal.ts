// What has changed on this phone and not yet reached the account, kept in storage so it survives a reload.
//   pending: documents waiting to be sent.
//   dirty:   which days of a month changed here, which part of the plan (PLAN_PART, RECIPES_PART), or WHOLE for the
//            whole document, used when merging.
//   sv:      the server version each document was last seen at, sent as "base" with every save.
//   gen:     a counter per document, so a save that finishes after a newer edit doesn't mark it as sent.
import { isDocName, type DocName } from '../../shared/limits.ts';
import { PLAN_PART, RECIPES_PART, WHOLE } from '../../shared/model/merge.ts';
import { DIRTY, PEND, SV, lsGet, lsPut, readJson } from './storage.ts';

const pending = new Set<DocName>();
let sv: Partial<Record<DocName, number>> = {};
let dirty: Partial<Record<DocName, string[]>> = {};
let gen: Partial<Record<DocName, number>> = {};
/** The change count when the whole document was last marked changed (a reset or a new plan). */
let wholeAt: Partial<Record<DocName, number>> = {};

/** Reads the journal from storage. Anything malformed is ignored. */
export function loadJournal(): void {
  pending.clear();
  try {
    for (const n of JSON.parse(lsGet(PEND) ?? '[]') as unknown[])
      if (typeof n === 'string' && isDocName(n)) pending.add(n);
  } catch {
    /* ignore */
  }
  sv = {};
  for (const [k, v] of Object.entries(readJson(SV)))
    if (isDocName(k) && typeof v === 'number' && Number.isFinite(v)) sv[k] = v;
  dirty = {};
  for (const [k, v] of Object.entries(readJson(DIRTY)))
    if (isDocName(k) && Array.isArray(v)) dirty[k] = v.filter((x): x is string => typeof x === 'string').slice(0, 40);
  gen = {};
  wholeAt = {};
}
loadJournal();

const keepPending = (): void => void lsPut(PEND, JSON.stringify([...pending]));
const keepSv = (): void => void lsPut(SV, JSON.stringify(sv));
const keepDirty = (): void => void lsPut(DIRTY, JSON.stringify(dirty));

/* Someone else (the sync) wants to know when something changes here. */
const listeners = new Set<(name: DocName) => void>();
export function onLocalChange(l: (name: DocName) => void): void {
  listeners.add(l);
}

/** Records a change made on this phone: one day of a month; for the plan, its saved recipes and Logged before
 *  (RECIPES_PART), the whole plan (WHOLE: a new plan or a reset) or any other change (PLAN_PART); or the whole document. */
export function noteChange(name: DocName, day?: string): void {
  const what =
    name === 'cfg'
      ? day === RECIPES_PART || day === WHOLE
        ? day
        : PLAN_PART
      : day && name.startsWith('m-')
        ? day
        : WHOLE;
  const cur = dirty[name] ?? [];
  if (!cur.includes(what) && !cur.includes(WHOLE)) dirty[name] = what === WHOLE ? [WHOLE] : [...cur, what];
  keepDirty();
  gen[name] = (gen[name] ?? 0) + 1;
  if (what === WHOLE) wholeAt[name] = gen[name];
  pending.add(name);
  keepPending();
  for (const l of listeners) l(name);
}

export const pendingNames = (): DocName[] => [...pending];
export const isPending = (n: DocName): boolean => pending.has(n);
export const pendingCount = (): number => pending.size;
/** Queues a document to be sent without marking anything as changed (it exists here but not on the server). */
export function markPending(n: DocName): void {
  pending.add(n);
  keepPending();
}
/** The document no longer needs sending (saved, refused for good, or gone). */
export function clearPending(n: DocName): void {
  pending.delete(n);
  keepPending();
}
export const changeCount = (n: DocName): number => gen[n] ?? 0;
/** Saved: nothing left to send or merge, unless it changed again while it was being sent. */
export function markSaved(n: DocName, sentAt: number): void {
  if (changeCount(n) !== sentAt) {
    // A reset (or new plan) has landed with changes made since: those are a part of the plan, combined field by field
    // on a clash, not another reset (review of K).
    if (n === 'cfg' && dirty[n]?.includes(WHOLE) && (wholeAt[n] ?? 0) <= sentAt) {
      dirty[n] = [PLAN_PART];
      keepDirty();
    }
    return;
  }
  clearPending(n);
  delete dirty[n];
  keepDirty();
}
export const dirtyDays = (n: DocName): string[] | undefined => dirty[n];
/** Combined into exactly the account's copy (sync.ts mergeIn): nothing left to send or merge. */
export function markSynced(n: DocName): void {
  markSaved(n, changeCount(n));
}

export const serverVersion = (n: DocName): number | undefined => sv[n];
export function setServerVersion(n: DocName, t: number | undefined): void {
  if (t === undefined) delete sv[n];
  else sv[n] = t;
  keepSv();
}

/** Forget everything (another person signed in, or the phone copy expired). Storage is cleared by the caller. */
export function resetJournal(): void {
  pending.clear();
  sv = {};
  dirty = {};
  gen = {};
  wholeAt = {};
  keepPending();
}
