// The signed-in person's documents: the plan ("cfg"), the body log ("body") and one per month of days.
// This phone keeps a copy of each in storage; journal.ts records what changed; sync.ts sends it to the account.
import { isDocName, isMonthName, type DocName, type MonthName } from '../../shared/limits.ts';
import { defaultCfg } from '../../shared/model/defaults.ts';
import { beforeHas, FMT, FMT_I, OWNED, ownedValue, saveFmt, unknownTo } from '../../shared/model/carry.ts';
import { historyOf, ledgerDay, stable } from '../../shared/model/history.ts';
import type { AnyStored, Body, Cfg, Day, Docs, Month, Stored } from '../../shared/model/types.ts';
import { cleanBody, cleanCfg, cleanDay, cleanDoc, cleanDocs, cleanSetup } from '../../shared/model/validate.ts';
import { today } from '../../shared/model/dates.ts';
import { placeStudyIn } from './studyplace.ts';
import { emit } from './events.ts';
import { noteChange } from './journal.ts';
import { BOOKKEEPING, CARRY, LS, lsClear, lsDel, lsKeys, lsGet, lsPut, readJson } from './storage.ts';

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
/** Writes a document to this phone's storage, with the format it was written in (shared/model/carry.ts), so a later
 *  version knows what this one could not have known. */
function writeLocal(n: DocName, doc: AnyStored): void {
  lsPut(LS + n, JSON.stringify({ ...doc, fmt: FMT }));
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
/** What this phone's stored copy could not have known when it was read (it was last written by an older version of
 *  the app, whose format is below the one that introduced it: shared/model/carry.ts): for the plan, each such key with
 *  the value cleaning filled in (as stable JSON); for a month, the format it was written in. They are taken from the
 *  account's copy the next time it loads (sync.ts), as the Worker does for a save: but only a plan key the person
 *  hasn't changed since (L6 r2 #1). One changed on this version, perhaps offline, is their choice and is never carried
 *  over. The record is kept on this phone (CARRY) until the account's copy has been seen, so closing the app first
 *  doesn't make the filled-in values look like choices. */
let carryKeys: Record<string, string> = {},
  carryDocs: Record<string, number> = {};
/** In carryDocs: the plan copy had no history of its own (the production app's, which predates it). */
const BASE = 'cfg:base';
const isOwned = (k: string): boolean => OWNED.some((o) => o.k === k);
/** Whether the person has changed an owned key since the older copy was read: its value is no longer the one cleaning
 *  filled in, or (for a dated key) a change of it is in the plan's history. Undo takes that change away again. */
function touched(k: string, filled: string): boolean {
  const c = docs.cfg?.data;
  if (!c) return false;
  if (stable(ownedValue(c, k) ?? null) !== filled) return true;
  if (!OWNED.find((o) => o.k === k)?.dated) return false;
  return !!historyOf(c)?.changes.some((ch) => beforeHas(ch.before, k));
}
/** What to carry from the account's copy: the plan keys the person hasn't changed; a month's fields its older copy
 *  could not have known. */
export function carryNeeded(n: DocName): string[] {
  if (n !== 'cfg') return carryDocs[n] === undefined ? [] : unknownTo(n, carryDocs[n]);
  // The items' parts are carried where the same item comes back without them; the history only for a copy that had
  // none (the production app's: it starts from the account's, basePlan).
  const f = carryDocs.cfg,
    items =
      f === undefined ? [] : unknownTo('cfg', f).filter((k) => !isOwned(k) && (k !== 'history' || !!carryDocs[BASE]));
  return [
    ...Object.entries(carryKeys)
      .filter(([k, v]) => !touched(k, v))
      .map(([k]) => k),
    ...items,
  ];
}
/** The keys the person has changed since (sync.ts passes them as carryForward's `changed`, so only their past is
 *  carried), with the value cleaning had filled in. */
export function carryChanged(n: DocName): Record<string, string> {
  if (n !== 'cfg') return {};
  return Object.fromEntries(Object.entries(carryKeys).filter(([k, v]) => touched(k, v)));
}
/** The account's copy has been seen: nothing is left to carry. */
export function carryDone(): void {
  carryKeys = {};
  carryDocs = {};
  lsDel(CARRY);
}
function keepCarry(): void {
  if (Object.keys(carryKeys).length || Object.keys(carryDocs).length)
    lsPut(CARRY, JSON.stringify({ keys: carryKeys, docs: carryDocs }));
  else lsDel(CARRY);
}
/** The record kept on this phone, if any: only owned keys, each with a string; month names, each with a format. */
function storedCarry(): { keys: Record<string, string>; docs: Record<string, number> } {
  const o = readJson(CARRY),
    k = o.keys && typeof o.keys === 'object' ? (o.keys as Record<string, unknown>) : {},
    d = o.docs && typeof o.docs === 'object' ? (o.docs as Record<string, unknown>) : {};
  return {
    keys: Object.fromEntries(
      Object.entries(k).filter(
        ([n, v]) => OWNED.some((x) => x.k === n) && typeof v === 'string' && v.length <= 100_000,
      ),
    ) as Record<string, string>,
    docs: Object.fromEntries(
      Object.entries(d).filter(
        ([n, v]) =>
          (isMonthName(n) || n === 'cfg' || n === BASE) && typeof v === 'number' && Number.isInteger(v) && v >= 0,
      ),
    ) as Record<string, number>,
  };
}
/** The "Your health" answers (20 Dec), erased on 22 Dec: taken out of a stored plan copy as it is, nothing else
 *  touched (its format stays, so what an older copy couldn't know is still worked out below). True if there were
 *  any. */
function eraseHealth(doc: unknown): boolean {
  const s = (doc as { data?: { settings?: Record<string, unknown> } } | null)?.data?.settings;
  if (!s || typeof s !== 'object' || !('health' in s)) return false;
  delete s.health;
  return true;
}
/** Reads this phone's copy from storage. */
export function loadLocal(): void {
  const raw: Record<string, unknown> = {},
    fmts: Record<string, number> = {};
  for (const k of lsKeys()) {
    if (!k.startsWith(LS) || BOOKKEEPING.has(k)) continue;
    try {
      const doc = JSON.parse(lsGet(k) ?? 'null') as { t?: unknown } | null;
      if (k === `${LS}cfg` && eraseHealth(doc)) lsPut(k, JSON.stringify(doc));
      raw[k.slice(LS.length)] = doc;
      // Only a copy that holds something counts (a blank starter plan has nothing to lose).
      if (doc && typeof doc.t === 'number' && doc.t > 0) fmts[k.slice(LS.length)] = saveFmt(doc);
    } catch {
      /* skip a damaged entry */
    }
  }
  docs = cleanDocs(raw);
  ensure();
  // A record kept from an earlier start (the app was closed before the account's copy was seen) keeps the value first
  // filled in; a key this copy's format can't know is recorded with what cleaning filled in this time.
  ({ keys: carryKeys, docs: carryDocs } = storedCarry());
  const c = docs.cfg?.data;
  if (c && fmts.cfg !== undefined && fmts.cfg < FMT) {
    // Only what the copy doesn't have: a key it has, the app that wrote it knew.
    const had = (raw.cfg as { data?: unknown } | undefined)?.data;
    for (const k of unknownTo('cfg', fmts.cfg))
      if (isOwned(k) && ownedValue(had, k) === undefined) carryKeys[k] ??= stable(ownedValue(c, k) ?? null);
    carryDocs.cfg = Math.min(carryDocs.cfg ?? fmts.cfg, fmts.cfg);
    const h = (raw.cfg as { data?: { history?: { v?: unknown } } } | undefined)?.data?.history;
    if (fmts.cfg < FMT_I && h?.v !== 1) carryDocs[BASE] = 1;
  }
  for (const [n, f] of Object.entries(fmts))
    if (isMonthName(n) && docs[n] && unknownTo(n, f).length) carryDocs[n] = Math.min(carryDocs[n] ?? f, f);
  keepCarry();
}
/** Forgets every document here and on this phone's storage. */
export function wipeLocal(): void {
  lsClear();
  carryKeys = {};
  carryDocs = {};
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
/** Keeps a changed document on this phone and queues it for the account. Pass the day for a month document, or
 *  'rewards' for the plan when only its rewards changed (merge.ts REWARDS_PART). */
export function save(name: DocName, part?: string): void {
  const doc = docs[name];
  if (!doc) return;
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
 * A plan that arrived from the account (another device, or an older app's save) with set-up's study on a workout:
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
