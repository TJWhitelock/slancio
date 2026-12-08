// This phone's storage (localStorage). Every read and write is wrapped, because storage can be full,
// switched off (private browsing) or blocked, and the app must still work.

/** Prefix for every key Slancio keeps. Kept as "plantracker:" so existing setup files and backups still load. */
export const LS = 'plantracker:';
/** Which sections are open, so they stay open next time. */
export const UI_KEY = 'plantracker-ui';
/* Sync bookkeeping, stored next to the documents but never treated as one. */
export const PEND = `${LS}pending`; // documents changed here and not yet saved to the account
export const WHO = `${LS}who`; // the email this phone's copy belongs to
export const SV = `${LS}sv`; // the server version this phone last had, per document
export const DIRTY = `${LS}dirty`; // which days (or the whole document) changed here and aren't saved yet
export const SEEN = `${LS}seen`; // when the server last confirmed this phone's sign-in
/** When each recent workout started and finished on this phone (clock.ts). Not a document and never synced. */
export const CLOCK = `${LS}clock`;
/** The reminder times this phone last saved (notify.ts). Not a document and never synced. */
export const REMIND = `${LS}reminders`;
/** What has been ticked off on this week's shopping list (shopping.tsx). Not a document and never synced. */
export const SHOP = `${LS}shop`;
export const BOOKKEEPING: ReadonlySet<string> = new Set([PEND, WHO, SV, DIRTY, SEEN, CLOCK, REMIND, SHOP]);

export function lsGet(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}
export function lsPut(k: string, v: string): boolean {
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
      if (k && (k.startsWith(LS) || k === UI_KEY)) ks.push(k);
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
