// This phone's storage (localStorage). Every read and write is wrapped, because storage can be full,
// switched off (private browsing) or blocked, and the app must still work.

/** Prefix for every key Slancio keeps. Kept as "plantracker:" so data already on phones still loads. */
export const LS = 'plantracker:';
/** Which sections are open, so they stay open next time. */
export const UI_KEY = 'plantracker-ui';
/** The area Track was last on (layout D): this phone's, like UI_KEY, and not a document (not under LS). */
export const AREA_KEY = 'plantracker-area';
/* Sync bookkeeping, stored next to the documents but never treated as one. */
export const PEND = `${LS}pending`; // documents changed here and not yet saved to the account
export const WHO = `${LS}who`; // the email this phone's copy belongs to
export const SV = `${LS}sv`; // the server version this phone last had, per document
export const DIRTY = `${LS}dirty`; // which days (or the whole document) changed here and aren't saved yet
export const SEEN = `${LS}seen`; // when the server last confirmed this phone's sign-in
/** The plan as last saved to the account, `{t, data}` (base.ts), for combining it field by field with another device's. */
export const BASE = `${LS}base-cfg`;
/** When each recent workout started and finished on this phone (clock.ts). Not a document and never synced. */
export const CLOCK = `${LS}clock`;
/** The reminder times this phone last saved (notify.ts). Not a document and never synced. */
export const REMIND = `${LS}reminders`;
/** The plan schedule this phone last sent for reminders (16 Dec), so it is sent again only when it changes. */
export const REMIND_SENT = `${LS}remindsent`;
/** When each reminder on this phone was switched on, and its "Still want it?" answers at 4 and 10 weeks (Tom, 28 Dec;
 *  lib/remindask.ts). Not a document and never synced. */
export const REMIND_ASK = `${LS}remindask`;
/** Whether a recipe import was live when the server last said (lib/recipestatus.ts): '1' or '0', so the Nutrition
 *  tab's book icon still shows after a reload with no connection. Not a document and never synced. */
export const RECIPE_LIVE = `${LS}recipelive`;
/** "Another snack" (food rework PR 8, 22 Dec): per recipe meal type, the largest size seen in the Recipes list when
 *  every recipe for that meal was at its largest size (lib/largest.ts), so Settings › Nutrition can offer another
 *  snack. On this phone only, never synced. */
export const LARGEST = `${LS}largest`;
/** The address of your own profile picture, as Friends last said (social.ts), so the You tab shows it as the app opens
 *  rather than the initial until Friends has loaded (the owner, 13 Dec). Not a document and never synced; it goes with
 *  the rest of this phone's copy when someone else signs in. */
export const MYPIC = `${LS}mypic`;
/** Macros (owner, 18 Dec): whether this phone last logged the day's total or meal by meal ('day' or 'meal').
 *  Not a document and never synced: only which way the meals card opens. */
/** Set-up answers not yet saved (owner, 19 Dec): `{v:1, exercise: {...}}`, so closing the app part-way through a
 *  set-up step keeps them. On this phone only, never synced; gone once the area is saved or dropped, or set-up ends. */
export const SETUP_DRAFT = `${LS}setupdraft`;
/** The slim first run (23 Dec): '1' while this phone's first run shows the short pages (lib/flow.ts quickNow). On this
 *  phone only, never synced; gone when the set-up flow ends. */
export const SETUP_QUICK = `${LS}setupquick`;
/** "Training for an event? Set it up after this." ticked on set-up's Cardio page (batch D): '1' until Your first week
 *  opens the goal sheet over it. On this phone only, never synced; gone when it opens or the set-up flow ends. */
export const SETUP_EVENT = `${LS}setupevent`;
/** The recipe page while cooking (UX review, 23 Dec): the ingredients ticked and the method's step, per recipe, for
 *  today only (lib/recipepage.ts). On this phone only, never synced. */
export const COOK = `${LS}cook`;
/** The recipes opened lately (UX review, 23 Dec; at most 50 from the cookbook at scale): their codes only, for Recent
 *  on the Recipes list (the last three) and for the search to put them after the rest of their band (lib/recipes.ts).
 *  Kept on this phone and never synced; sent with each search (in its body), and the Worker never stores or logs them. */
export const RECENT = `${LS}recentrecipes`;
/** Shopping lists (31 Dec, lib/lists.ts): the lists and invites as last loaded, and each list opened, with its items
 *  and ver, so a list works with no signal in the shop. Not a document: the account keeps lists in tables of their own. */
export const LISTS = `${LS}lists`;
/** Changes to shopping lists made on this phone and not yet taken by the server, per list, with the batch being sent. */
export const LISTQ = `${LS}listq`;
/** The last 50 items added on this phone, with their aisles, for the add box's suggestions. Never synced. */
export const LISTRECENT = `${LS}listrecent`;
/** The shop names and aisles of the live recipes (GET /api/lists/names), with the import they came from. */
export const SHOPNAMES = `${LS}shopnames`;
export const BOOKKEEPING: ReadonlySet<string> = new Set([
  PEND,
  WHO,
  SV,
  DIRTY,
  SEEN,
  BASE,
  CLOCK,
  REMIND,
  REMIND_SENT,
  REMIND_ASK,
  RECIPE_LIVE,
  LARGEST,
  MYPIC,
  SETUP_DRAFT,
  SETUP_QUICK,
  SETUP_EVENT,
  COOK,
  RECENT,
  LISTS,
  LISTQ,
  LISTRECENT,
  SHOPNAMES,
  // Left over on phones from the meal ideas and the kept recipes (both gone, 29 Dec): never read, so not loaded.
  `${LS}ideas`,
  `${LS}recipes`,
]);

export function lsGet(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}
/** Signing out (sync.ts): from then on this tab writes nothing, so a load or a timer in it finishing late can't put
 *  the copy that has just gone back on this phone. Only this tab: another tab open on the site is not stopped. The
 *  page then leaves (or reloads), which ends it. */
let frozen = false;
export function freezeStorage(): void {
  frozen = true;
}
export function lsPut(k: string, v: string): boolean {
  if (frozen) return false;
  try {
    localStorage.setItem(k, v);
    return true;
  } catch {
    return false;
  }
}
export function lsDel(k: string): void {
  try {
    localStorage.removeItem(k);
  } catch {
    /* storage unavailable */
  }
}
/** Every key Slancio keeps on this phone (and nothing else on this website). */
export function lsKeys(): string[] {
  const ks: string[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && (k.startsWith(LS) || k === UI_KEY || k === AREA_KEY)) ks.push(k);
    }
  } catch {
    /* storage unavailable */
  }
  return ks;
}
/** Removes everything Slancio keeps on this phone. */
export function lsClear(): void {
  for (const k of lsKeys()) lsDel(k);
}
/** A stored JSON object, or {} if it is missing, damaged or not an object. */
export function readJson(k: string): Record<string, unknown> {
  try {
    const o = JSON.parse(lsGet(k) ?? '{}') as unknown;
    return o && typeof o === 'object' && !Array.isArray(o) ? (o as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
