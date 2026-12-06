// The signed-in person's documents: the plan ("cfg"), the body log ("body") and one per month of days.
// This phone keeps a copy of each in storage; journal.ts records what changed; sync.ts sends it to the account.
import { isDocName, isMonthName, type DocName, type MonthName } from '../../shared/limits.ts';
import { defaultCfg } from '../../shared/model/defaults.ts';
import type { AnyStored, Body, Cfg, Day, Docs, Month, Stored } from '../../shared/model/types.ts';
import { cleanBody, cleanCfg, cleanDay, cleanDoc, cleanDocs } from '../../shared/model/validate.ts';
import { emit } from './events.ts';
import { noteChange } from './journal.ts';
import { BOOKKEEPING, LS, lsClear, lsDel, lsKeys, lsGet, lsPut } from './storage.ts';

let docs: Docs = {};

/* ---------- reading and writing one document by name ---------- */
export const getDoc = (n: DocName): AnyStored | undefined => docs[n];
/** Cleans a document by the rules for its name, keeps it, and writes it to this phone. */
export function putDoc(n: DocName, raw: { t: number; data: unknown }): AnyStored {
  let doc: AnyStored;
  if (n === 'cfg') doc = docs.cfg = cleanDoc('cfg', raw);
  else if (n === 'body') doc = docs.body = cleanDoc('body', raw);
  else doc = docs[n] = cleanDoc(n, raw);
  lsPut(LS + n, JSON.stringify(doc));
  return doc;
}
/** Removes a document here (it was deleted from another device). */
export function dropDoc(n: DocName): void {
  delete docs[n];
  lsDel(LS + n);
}
export const docNames = (): DocName[] => Object.keys(docs).filter(isDocName);
export const allDocs = (): Docs => docs;

/** Every person has a plan and a body log, even if only the blank starter ones. */
export function ensure(): void {
  if (!docs.cfg?.t) docs.cfg = { t: 0, data: cleanCfg(defaultCfg()) };
  if (!docs.body) docs.body = { t: 0, data: cleanBody({}) };
}
/** Reads this phone's copy from storage. */
export function loadLocal(): void {
  const raw: Record<string, unknown> = {};
  for (const k of lsKeys()) {
    if (!k.startsWith(LS) || BOOKKEEPING.has(k)) continue;
    try {
      raw[k.slice(LS.length)] = JSON.parse(lsGet(k) ?? 'null');
    } catch {
      /* skip a damaged entry */
    }
  }
  docs = cleanDocs(raw);
  ensure();
}
/** Forgets every document here and on this phone's storage. */
export function wipeLocal(): void {
  lsClear();
  docs = {};
  ensure();
}

/* ---------- the plan, the body log and days ---------- */
export const hasPlan = (): boolean => !!docs.cfg?.t;
export const cfg = (): Cfg => (docs.cfg ??= { t: 0, data: cleanCfg(defaultCfg()) }).data;
export const body = (): Body => (docs.body ??= { t: 0, data: cleanBody({}) }).data;

export const monthDoc = (d: string): MonthName => `m-${d.slice(0, 7)}`;
const EMPTY: Day = Object.freeze({}) as Day;
/** A day, to read. Never changes anything. */
export const readDay = (d: string): Day => docs[monthDoc(d)]?.data[d] ?? EMPTY;
/** A day, to change. Call saveDay(d) afterwards. */
export function editDay(d: string): Day {
  const m: Stored<Month> = (docs[monthDoc(d)] ??= { t: 0, data: {} });
  return (m.data[d] ??= {});
}
/** Every day with anything logged, oldest first. */
export function allDays(): string[] {
  const out: string[] = [];
  for (const n of Object.keys(docs)) if (isMonthName(n)) out.push(...Object.keys(docs[n]?.data ?? {}));
  return out.sort();
}

/* ---------- saving ---------- */
/** Keeps a changed document on this phone and queues it for the account. Pass the day for a month document. */
export function save(name: DocName, day?: string): void {
  const doc = docs[name];
  if (!doc) return;
  noteChange(name, day);
  doc.t = Math.max(Date.now(), doc.t + 1);
  lsPut(LS + name, JSON.stringify(doc));
  emit();
}
export const saveDay = (d: string): void => save(monthDoc(d), d);

/** Replace everything (restore a full backup), or only the plan (load a setup file). */
export function replaceDocs(next: Docs, onlyPlan: boolean): void {
  if (onlyPlan) {
    // Only the plan is saved. Marking the months or the body log as changed would send this phone's copy over
    // anything another device has logged since this phone last caught up.
    if (next.cfg) docs.cfg = next.cfg;
    ensure();
    save('cfg');
    return;
  } else {
    // Only the stored documents go. The owner record and the sync bookkeeping stay, so the restored copy still
    // belongs to the person who restored it (and is never handed to whoever signs in next).
    for (const k of lsKeys()) if (k.startsWith(LS) && !BOOKKEEPING.has(k)) lsDel(k);
    docs = next;
  }
  ensure();
  for (const n of docNames()) save(n);
}
/** Save a brand new plan made in the setup screens. */
export function setPlan(c: Cfg): void {
  docs.cfg = { t: 0, data: c };
  save('cfg');
}
export function resetPlan(): void {
  docs.cfg = { t: docs.cfg?.t ?? 0, data: cleanCfg(defaultCfg()) };
  save('cfg');
}

/** Copy documents now so a change to them can be undone. Returns the function that puts them back.
 *  With a day, a month document puts back only that day, so only that day counts as changed here: a merge with
 *  another device then keeps that device's other days. */
export function snapshot(names: DocName[], day?: string): () => void {
  const saved = names.map((n) => {
    const doc = docs[n];
    if (day && isMonthName(n)) {
      const d = docs[n]?.data[day];
      return { n, day, json: d === undefined ? null : JSON.stringify(d) };
    }
    return { n, day: undefined, json: doc ? JSON.stringify(doc.data) : null };
  });
  return () => {
    for (const s of saved) {
      if (s.day && isMonthName(s.n)) {
        const m: Stored<Month> = (docs[s.n] ??= { t: 0, data: {} });
        if (s.json == null) delete m.data[s.day];
        else m.data[s.day] = cleanDay(JSON.parse(s.json) as unknown);
        save(s.n, s.day);
      } else if (s.json != null) {
        putDoc(s.n, { t: docs[s.n]?.t ?? 0, data: JSON.parse(s.json) as unknown });
        save(s.n);
      }
    }
  };
}
/** What snapshot() copies, as text, so an Undo can tell whether it has been changed again since. */
export function fingerprint(names: DocName[], day?: string): string {
  return JSON.stringify(
    names.map((n) => (day && isMonthName(n) ? (docs[n]?.data[day] ?? null) : (docs[n]?.data ?? null))),
  );
}

/** Tests only: start from a given set of documents without touching storage or the network. */
export function _setDocsForTest(next: Docs): void {
  docs = next;
  ensure();
}
