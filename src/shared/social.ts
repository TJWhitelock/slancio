// Social, stage 1: the rules for an @handle, a display name and a search, shared by the app and the server so both say
// the same thing about what is allowed. Nothing here touches anyone's data.
import { cleanName } from './model/validate.ts';

export const HANDLE_MIN = 3,
  HANDLE_MAX = 20;
/** 3 to 20 characters: lowercase a–z, 0–9 and underscore, starting with a letter. */
const HANDLE = /^[a-z][a-z0-9_]{2,19}$/;
/** Handles nobody can take: they could be mistaken for the app or its pages. */
export const RESERVED: readonly string[] = ['slancio', 'admin', 'support', 'help', 'settings', 'me', 'you', 'friends'];
/** Reserved as the start of a handle too (slancio_team, admin1), not only as the whole of it. */
const RESERVED_START: readonly string[] = ['slancio', 'admin', 'support'];
/** A handle as it reads, without underscores: 0, 3, 4 and 5 as o, e, a and s, and 1, l and i as one letter (so 1
 *  reads as l and as i, and l and i pass for each other). */
const asRead = (v: string): string =>
  v.replace(/_/g, '').replace(/0/g, 'o').replace(/3/g, 'e').replace(/4/g, 'a').replace(/5/g, 's').replace(/[1l]/g, 'i');
const READ_START = RESERVED_START.map(asRead),
  READ_WORDS = RESERVED.map(asRead);
/** Whether a handle is, or could be read as, a reserved one (s1ancio, slancl0, adm1n, adm_in, he1p). */
export function isReserved(v: string): boolean {
  const r = asRead(v);
  return READ_START.some((w) => r.startsWith(w)) || READ_WORDS.includes(r);
}

/** A handle that can be chosen: the right shape and not reserved. */
export const isHandle = (v: unknown): v is string => typeof v === 'string' && HANDLE.test(v) && !isReserved(v);

/** What is wrong with a handle, in the app's words, or null if it can be chosen. (Whether it is taken is the server's
 *  to say.) */
export function handleProblem(v: string): string | null {
  if (v.length < HANDLE_MIN) return 'Use at least three characters';
  if (v.length > HANDLE_MAX) return 'Use 20 characters at most';
  if (!/^[a-z]/.test(v)) return 'Start with a letter';
  if (!/^[a-z0-9_]+$/.test(v)) return 'Use only lowercase letters, numbers and _';
  if (isReserved(v)) return 'That handle is reserved';
  return null;
}

/** What someone types into the handle box, as a handle could be: lowercase, without a leading @ or spaces. */
export const typedHandle = (v: string): string =>
  v
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
    .replace(/\s+/g, '')
    .slice(0, HANDLE_MAX + 5);

/** Characters that show nothing: zero-width spaces and joiners, direction marks, embeddings, overrides and isolates,
 *  the word joiner and the byte-order mark. */
const INVISIBLE = /[\u200b-\u200f\u202a-\u202e\u2060\u2066-\u2069\u061c\ufeff]/g;
/** Whether a text holds an @ however it is written: the fullwidth ＠ and small ﹫ read as @ once normalised (NFKC). */
const hasAt = (s: string): boolean => s.normalize('NFKC').includes('@');
/** Fillers that look blank (Hangul fillers, the Braille blank): like spaces, a name of only these is no name. */
const BLANK = /[\s\u115f\u1160\u2800\u3164\uffa0]/gu;

/** A display name as it is stored: without invisible characters, then the same cleaning as the Slancio name (no line
 *  breaks, 40 characters at most), and never an @ of any kind, so nothing that looks like an email address is shown
 *  to anyone. Null if nothing is left or it holds an @. */
export function socialName(v: unknown): string | null {
  const n = cleanName(typeof v === 'string' ? v.replace(INVISIBLE, '') : v);
  const shows = n.replace(BLANK, '') !== '';
  return shows && !hasAt(n) ? n : null;
}

/** A name or handle folded for search: lower case, in one Unicode form, so "ZOË" finds "Zoë". */
export const fold = (s: string): string => s.normalize('NFC').toLowerCase();

export const SEARCH_MIN = 2,
  SEARCH_MAX = 40,
  /** The most results one search returns. */
  SEARCH_CAP = 20;
/** A search as the server runs it (folded, without the one @ it may start with, trimmed), or null when it is too
 *  short or too long, or holds any other @: no name or handle can, so that is an email address, and it never goes in
 *  a URL. */
export function searchQuery(v: unknown): string | null {
  if (typeof v !== 'string' || v.length > SEARCH_MAX * 2) return null;
  const t = v.trim(),
    rest = t.startsWith('@') ? t.slice(1) : t;
  if (hasAt(rest)) return null;
  const q = fold(rest.trim());
  return [...q].length >= SEARCH_MIN && [...q].length <= SEARCH_MAX ? q : null;
}
/** Whether a search was refused for holding an email address (for the app's hint). */
export const looksLikeEmail = (v: string): boolean => {
  const t = v.trim();
  return hasAt(t.startsWith('@') ? t.slice(1) : t);
};
