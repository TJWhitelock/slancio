// The signed-in person's documents: the plan ("cfg"), the body log ("body") and one per month of days.
// This phone keeps a copy of each in storage; journal.ts records what changed; sync.ts sends it to the account.
import { isDocName, isMonthName, type DocName, type MonthName } from '../../shared/limits.ts';
import { defaultCfg } from '../../shared/model/defaults.ts';
import { ledgerDay } from '../../shared/model/history.ts';
import { WHOLE } from '../../shared/model/merge.ts';
import type { AnyStored, Body, Cfg, Day, Docs, Month, Stored } from '../../shared/model/types.ts';
import { cleanBody, cleanCfg, cleanDay, cleanDoc, cleanDocs, cleanSetup } from '../../shared/model/validate.ts';
import { today } from '../../shared/model/dates.ts';
import { placeStudyIn } from './studyplace.ts';
import { emit } from './events.ts';
import { noteChange } from './journal.ts';
import { dropBase } from './base.ts';
import { BASE, BOOKKEEPING, LS, lsClear, lsDel, lsKeys, lsGet, lsPut } from './storage.ts';

let docs: Docs = {};

/* ---------- reading and writing one document by name ---------- */
export const getDoc = (n: DocName): AnyStored | undefined => docs[n];
/** Cleans a document by the rules for its name, keeps it, and writes it to this phone. */
export function putDoc(n: DocName, raw: { t: number; data: unknown }): AnyStored {
  let doc: AnyStored;
  if (n === 'cfg') doc = docs.cfg = cleanDoc('cfg', raw);
  else if (n === 'body') doc = docs.body = cleanDoc('body', raw);
  else doc = docs[n] = cleanDoc(n, raw);
  writeLocal(n, doc);
  return doc;
}
/** Writes a document to this phone's storage. With storage full, the plan's base (base.ts) goes first to make room. */
function writeLocal(n: DocName, doc: AnyStored): void {
  const json = JSON.stringify(doc);
  for (let tries = 0; !lsPut(LS + n, json) && tries < 1 && lsGet(BASE) !== null; tries++) dropBase();
}
/** Removes a document here (it was deleted from another device). */
export function dropDoc(n: DocName): void {
  delete docs[n];
  lsDel(LS + n);
  if (n === 'cfg') dropBase();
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
      raw[k.slice(LS.length)] = JSON.parse(lsGet(k) ?? 'null') as unknown;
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
/** A day saved as it was (Phase I): its plan has been compacted away and its results frozen in the plan's ledger, so
 *  it is read-only. Its record is never changed again here. */
export const frozenDay = (d: string): boolean => ledgerDay(cfg(), d) !== null;
/** A day, to change. Call saveDay(d) afterwards. A day saved as it was hands back a copy that is never stored. */
export function editDay(d: string): Day {
  if (frozenDay(d)) return structuredClone(readDay(d));
  const m: Stored<Month> = (docs[monthDoc(d)] ??= { t: 0, data: {} });
  return (m.data[d] ??= {});
}
/** Marks or unmarks a day's period, even a day saved as it was (period review, 15 Dec): health data the person can
 *  always remove, and put back with Undo. Its figures live in the plan's ledger, so nothing shown for it changes. */
export function setPeriodMark(d: string, on: boolean): boolean {
  const m = docs[monthDoc(d)],
    r = m?.data[d];
  if (!m || !r || !!r.period === on) return false;
  if (on) r.period = true;
  else delete r.period;
  save(monthDoc(d), d);
  return true;
}
/** Every day with anything logged, oldest first. */
export function allDays(): string[] {
  const out: string[] = [];
  for (const n of Object.keys(docs)) if (isMonthName(n)) out.push(...Object.keys(docs[n]?.data ?? {}));
  return out.sort();
}

/* ---------- saving ---------- */
/** Keeps a changed document on this phone and queues it for the account. Pass the day for a month document; for the
 *  plan, RECIPES_PART or WHOLE when that is all that changed (anything else is PLAN_PART: journal.ts noteChange). */
/** What runs on the plan as it is saved, after every change (review of batch G: the physio's entries counted against a
 *  new set of workouts). Registered by the module that owns the rule, so this one imports none of them. */
const cfgHooks: ((c: Cfg) => void)[] = [];
export function onCfgSave(f: (c: Cfg) => void): void {
  if (!cfgHooks.includes(f)) cfgHooks.push(f);
}
/** Compaction of the plan's history (changes/dated.ts registers it, so this module and the sync import none of the
 *  app's judging): after the plan is combined with another device's (sync.ts), when past its budget; and, `tight`, once
 *  more before a plan too large to save is given up. */
const compactHooks: ((tight: boolean) => void)[] = [];
export function onCompact(f: (tight: boolean) => void): void {
  if (!compactHooks.includes(f)) compactHooks.push(f);
}
export function compactPlan(tight = false): void {
  for (const h of compactHooks) h(tight);
}
export function save(name: DocName, part?: string): void {
  const doc = docs[name];
  if (!doc) return;
  if (name === 'cfg') for (const h of cfgHooks) h(doc.data as Cfg);
  // The plan: set-up's study comes off the week's workouts as part of this save, whatever moved them (re-review 2:
  // the one point every change to the week goes through; a test keeps every write of the plan coming here). Dated
  // with the save, except while a first run's plan is being made (changes/dated.ts dated()).
  if (name === 'cfg') {
    const c = doc.data as Cfg;
    placeStudyIn(c, today(), !(cleanSetup(c.settings.setup).flow && !allDays().length));
  }
  noteChange(name, part);
  doc.t = Math.max(Date.now(), doc.t + 1);
  writeLocal(name, doc);
  emit();
}
/**
 * A plan that arrived from the account (another device) with set-up's study on a workout:
 * placed once on arrival and saved, so it is sent back (re-review 3). Nothing is saved when nothing moved, so two
 * devices agree and never send it back and forth. Returns whether it was saved.
 */
export function settlePlan(): boolean {
  const doc = docs.cfg;
  if (!doc) return false;
  const c = doc.data;
  if (!placeStudyIn(c, today(), !(cleanSetup(c.settings.setup).flow && !allDays().length))) return false;
  save('cfg');
  return true;
}
export const saveDay = (d: string): void => {
  if (!frozenDay(d)) save(monthDoc(d), d);
};

/** Puts a whole day in place (Phase I's changes hand back whole days), or removes its record (null), and saves it.
 *  The month keeps its timestamp moving forward as save() always does. */
export function putDay(d: string, day: Day | null): void {
  if (frozenDay(d)) return;
  const m: Stored<Month> = (docs[monthDoc(d)] ??= { t: 0, data: {} });
  if (day) m.data[d] = day;
  else delete m.data[d];
  saveDay(d);
}
/** Puts a whole plan in place (a Phase I change, or its Undo) and saves it. Unlike setPlan, which starts a brand new
 *  plan, the timestamp moves forward from the one it had, so the account sees it as the newer copy. */
export function putPlan(c: Cfg): void {
  const doc = (docs.cfg ??= { t: 0, data: c });
  doc.data = c;
  save('cfg');
}

/** Save a brand new plan made in the setup screens. It replaces the account's whole plan, even one changed on another
 *  device meanwhile (WHOLE). */
export function setPlan(c: Cfg): void {
  docs.cfg = { t: 0, data: c };
  save('cfg', WHOLE);
}
export function resetPlan(): void {
  // Saved recipes and Logged before stay (28 Dec): they are a record, like history, not a plan setting.
  const recipes = docs.cfg?.data.recipes,
    // So does the start date (G3a review): the history is kept, so no day already logged becomes one before the start.
    // Only finishing set-up dates a new plan from today.
    start = docs.cfg?.data.settings.start,
    c = defaultCfg();
  if (start) c.settings.start = start;
  dropBase();
  docs.cfg = { t: docs.cfg?.t ?? 0, data: cleanCfg({ ...c, ...(recipes ? { recipes } : {}) }) };
  // A deliberate reset: it replaces the account's whole plan, as a new plan does.
  save('cfg', WHOLE);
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
