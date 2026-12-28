// Social: the rules for an @handle, a display name and a search (stage 1), and for the weekly card and its switches
// (stage 2), shared by the app and the server so both say
// the same thing about what is allowed. Nothing here touches anyone's data.
import { addD } from './model/dates.ts';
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
  if (isReserved(v)) return 'That username is reserved';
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

/** Characters that show nothing: every format character (zero-width spaces and joiners, direction marks,
 *  embeddings, overrides and isolates, the word joiner, the byte-order mark, the soft hyphen, the annotation marks,
 *  the tag characters), the grapheme joiner, and the extra variation selectors (which can carry hidden bytes). The
 *  usual variation selectors stay: emoji need them. */
const INVISIBLE = /\p{Cf}|\u034f|[\u{e0100}-\u{e01ef}]/gu;
/** C0 and C1 control characters and DEL. */
// biome-ignore lint/suspicious/noControlCharactersInRegex: matching them is the point
const CONTROLS = /[\u0000-\u001f\u007f-\u009f]/g;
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

/** One name everywhere, set once (owner, 15 and 16 Dec; security B-04): the name Friends show for a plan's settings,
 *  or null while the plan has none (or one Friends can't show). Built as the app builds it (app areas.ts fullName). */
export function planFriendsName(settings: unknown): string | null {
  const s = settings && typeof settings === 'object' ? (settings as Record<string, unknown>) : {};
  const first = cleanName(s.name);
  if (!first) return null;
  return socialName([first, cleanName(s.lastName)].filter(Boolean).join(' '));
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

/* ---------- Social, stage 2: what you share ---------- */
// The owner's own app builds a small weekly card from their own data and sends it; the server never reads anyone's
// documents for anyone else. The card is an allow-list: each area its own fields, numbers in range, short names
// cleaned like a display name, the week it is for, and nothing else. Both sides read it with parseCard. Weight,
// measurements and meals have no place on it at all.

/** The switches on "What I share", one per thing followers can see: finished workouts (name and length), top sets
 *  (the heaviest set of each lift), hitting the week's study target, finished plans and exams (and the names of the
 *  plans that hit their target), and the days the protein target was hit. */
export const SHARE_KEYS = ['workouts', 'tops', 'target', 'names', 'protein'] as const;
export type ShareKey = (typeof SHARE_KEYS)[number];
export type Share = Record<ShareKey, boolean>;
/** Nothing is shared until the person has saved "What I share". */
export const SHARE_OFF: Share = { workouts: false, tops: false, target: false, names: false, protein: false };
/** What the page shows the first time it opens, until saved: every switch off (ranked list 12, 17 Dec, the study and
 *  habits research: sharing is chosen, never pre-ticked). */
export const SHARE_DEFAULTS: Share = { ...SHARE_OFF };

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
/** Only the keys given (each optional unless listed in `need`), so nothing else ever rides along. */
const onlyKeys = (o: Record<string, unknown>, keys: readonly string[], need: readonly string[] = []): boolean =>
  Object.keys(o).every((k) => keys.includes(k)) && need.every((k) => Object.hasOwn(o, k));

/** The switches as sent or stored: exactly the five, each true or false. Null for anything else. */
export function parseShare(v: unknown): Share | null {
  if (!isObj(v) || !onlyKeys(v, SHARE_KEYS, SHARE_KEYS)) return null;
  if (!SHARE_KEYS.every((k) => typeof v[k] === 'boolean')) return null;
  return Object.fromEntries(SHARE_KEYS.map((k) => [k, v[k] === true])) as Share;
}

/** The most a card can be, in bytes (UTF-8 JSON), and the most of each thing on it. */
export const CARD_MAX = 2048;
export const CARD_TEXT = 40;
export const MAX_TOPS = 10,
  MAX_PLANS_SHOWN = 6,
  MAX_WORKOUTS = 14,
  MAX_MINS = 600,
  MAX_KG = 1000,
  MAX_REPS = 100,
  MAX_SETS = 500;
/** A lift's set: its name, kg and reps. */
export interface Top {
  name: string;
  w: number;
  r: number;
}

/** A week's card: what a follower may see of it, area by area. Only positives: a study target only once hit, protein
 *  only as the days it was hit, a finished plan or exam only once it happens. */
export interface Card {
  /** The Monday of the week, YYYY-MM-DD. A card from another week shows nothing. */
  week: string;
  /** Finished workouts (and classes) this week, and the last one: its name, day and, if timed, its length. */
  /** The last workout: its name, day and length, and (combined review, 14 Dec) its sets, new bests and best set. The
   *  best set shows only with tops ("Heaviest lifts") on too. */
  workouts?: {
    n: number;
    last: { name: string; d: string; mins?: number; sets?: number; bests?: number; best?: Top };
  };
  /** The heaviest set of each lift this week (kg × reps). */
  tops?: { name: string; w: number; r: number }[];
  /** This week's study target was hit (for any study plan). */
  target?: true;
  /** With "Finished a plan or an exam": the plans that hit this week's target (shown only with the target), and the
   *  exams sat or plans finished this week (`end`: the plan's last exam). */
  names?: { hit?: string[]; done?: { plan: string; exam?: string; end?: true; d: string }[] };
  /** The days this week the protein target was hit. Never the days so far: that would show the days missed, and
   *  the last day the app was opened. */
  protein?: { days: number };
}

/** A name on a card: already cleaned exactly as a display name is (one line, trimmed, 40 characters at most, no
 *  invisible characters, no @), else null. */
export function cardText(v: unknown): string | null {
  if (typeof v !== 'string' || v.length > CARD_TEXT) return null;
  return socialName(v) === v ? v : null;
}
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const int = (v: unknown, lo: number, hi: number): v is number =>
  Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
/** A weight in kg: more than 0, at most 1000, to two decimal places at most. */
const kg = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= MAX_KG && Math.abs(Math.round(v * 100) - v * 100) < 1e-6;
/** A list of 1 to `max` things, each read by `each` (null: the whole list is refused). */
function listOf<T>(v: unknown, max: number, each: (x: unknown) => T | null): T[] | null {
  if (!Array.isArray(v) || v.length < 1 || v.length > max) return null;
  const out: T[] = [];
  for (const x of v) {
    const y = each(x);
    if (y === null) return null;
    out.push(y);
  }
  return out;
}

/** A lift's set as sent: exactly a name, kg and reps, each in range. Null for anything else. */
function topOf(x: unknown): Top | null {
  if (!isObj(x) || !onlyKeys(x, ['name', 'w', 'r'], ['name', 'w', 'r'])) return null;
  const name = cardText(x.name);
  return name !== null && kg(x.w) && int(x.r, 1, MAX_REPS) ? { name, w: x.w, r: x.r } : null;
}

/**
 * A card as sent (the owner's app) or stored, read strictly for the week `week` (a Monday): only the fields on the
 * list, each in range, every day inside the week, no larger than CARD_MAX. It is built afresh, so nothing else can
 * ride along. Null if anything is wrong.
 */
export function parseCard(v: unknown, week: string): Card | null {
  if (!isObj(v) || !onlyKeys(v, ['week', ...SHARE_KEYS], ['week']) || v.week !== week || !DATE.test(week)) return null;
  const inWeek = (d: unknown): d is string => typeof d === 'string' && DATE.test(d) && d >= week && d <= addD(week, 6);
  const out: Card = { week };
  if (v.workouts !== undefined) {
    const w = v.workouts;
    if (!isObj(w) || !onlyKeys(w, ['n', 'last'], ['n', 'last']) || !int(w.n, 1, MAX_WORKOUTS)) return null;
    const l = w.last;
    if (!isObj(l) || !onlyKeys(l, ['name', 'd', 'mins', 'sets', 'bests', 'best'], ['name', 'd'])) return null;
    const name = cardText(l.name),
      best = l.best === undefined ? undefined : topOf(l.best);
    if (name === null || !inWeek(l.d) || (l.mins !== undefined && !int(l.mins, 1, MAX_MINS))) return null;
    if ((l.sets !== undefined && !int(l.sets, 1, MAX_SETS)) || (l.bests !== undefined && !int(l.bests, 1, MAX_TOPS)))
      return null;
    if (best === null) return null;
    out.workouts = {
      n: w.n,
      last: {
        name,
        d: l.d,
        ...(l.mins === undefined ? {} : { mins: l.mins as number }),
        ...(l.sets === undefined ? {} : { sets: l.sets as number }),
        ...(l.bests === undefined ? {} : { bests: l.bests as number }),
        ...(best ? { best } : {}),
      },
    };
  }
  if (v.tops !== undefined) {
    const tops = listOf(v.tops, MAX_TOPS, topOf);
    if (!tops) return null;
    out.tops = tops;
  }
  if (v.target !== undefined) {
    if (v.target !== true) return null;
    out.target = true;
  }
  if (v.names !== undefined) {
    const n = v.names;
    if (!isObj(n) || !onlyKeys(n, ['hit', 'done']) || (n.hit === undefined && n.done === undefined)) return null;
    const names: NonNullable<Card['names']> = {};
    if (n.hit !== undefined) {
      const hit = listOf(n.hit, MAX_PLANS_SHOWN, cardText);
      if (!hit) return null;
      names.hit = hit;
    }
    if (n.done !== undefined) {
      const done = listOf(n.done, MAX_PLANS_SHOWN, (x) => {
        if (!isObj(x) || !onlyKeys(x, ['plan', 'exam', 'end', 'd'], ['plan', 'd'])) return null;
        const plan = cardText(x.plan),
          exam = x.exam === undefined ? undefined : cardText(x.exam);
        if (plan === null || exam === null || !inWeek(x.d) || (x.end !== undefined && x.end !== true)) return null;
        return { plan, ...(exam === undefined ? {} : { exam }), ...(x.end ? { end: true as const } : {}), d: x.d };
      });
      if (!done) return null;
      names.done = done;
    }
    out.names = names;
  }
  if (v.protein !== undefined) {
    const p = v.protein;
    if (!isObj(p) || !onlyKeys(p, ['days'], ['days']) || !int(p.days, 1, 7)) return null;
    out.protein = { days: p.days };
  }
  return new TextEncoder().encode(JSON.stringify(out)).length <= CARD_MAX ? out : null;
}

/** The card with only the areas switched on. The plans that hit their target show only with the target on too. */
export function filterCard(c: Card, s: Share): Card {
  const out: Card = { week: c.week };
  if (s.workouts && c.workouts) {
    // The best set is a lift's weight: only with "Heaviest lifts" on too.
    const { best, ...last } = c.workouts.last;
    out.workouts = { n: c.workouts.n, last: s.tops && best ? { ...last, best } : last };
  }
  if (s.tops && c.tops) out.tops = c.tops;
  if (s.target && c.target) out.target = true;
  if (s.names && c.names) {
    const hit = s.target && c.target ? c.names.hit : undefined,
      done = c.names.done;
    if (hit?.length || done?.length) out.names = { ...(hit?.length ? { hit } : {}), ...(done?.length ? { done } : {}) };
  }
  if (s.protein && c.protein) out.protein = c.protein;
  return out;
}
/** The card made to fit the account's limit (CARD_MAX bytes): the lifts go first, then the exams and plans finished,
 *  then the plans that hit their target, each from the end. Long names in some scripts take several bytes a letter. */
export function fitCard(c: Card): Card {
  const out: Card = { ...c, ...(c.names ? { names: { ...c.names } } : {}) },
    big = (): boolean => new TextEncoder().encode(JSON.stringify(out)).length > CARD_MAX;
  while (out.tops && big()) out.tops = out.tops.length > 1 ? out.tops.slice(0, -1) : undefined;
  while (out.names?.done && big()) out.names.done = out.names.done.length > 1 ? out.names.done.slice(0, -1) : undefined;
  while (out.names?.hit && big()) out.names.hit = out.names.hit.length > 1 ? out.names.hit.slice(0, -1) : undefined;
  if (out.names) {
    if (!out.names.done) delete out.names.done;
    if (!out.names.hit) delete out.names.hit;
    if (!out.names.done && !out.names.hit) delete out.names;
  }
  if (!out.tops) delete out.tops;
  return out;
}
/** The areas a card has. */
export const cardAreas = (c: Card): ShareKey[] => SHARE_KEYS.filter((k) => c[k] !== undefined);

/* ---------- stage 3: the feed, kudos and comments ---------- */
/** The most a comment may be, in characters. */
export const COMMENT_MAX = 280;
/** Anything that could be a link, checked on the comment once its look-alike characters are made plain (fullwidth
 *  letters, ideographic full stops):
 *  - an address with a scheme (https://, ftp://) or www.;
 *  - written tight, a word, a dot and an ending that isn't a word, in any case ("example.com", "EXAMPLE.CO.UK"), or
 *    one that is a word only in lowercase ("shop.app", "goo.gl"), so "Great job.So proud" and "Done.nice one" are
 *    fine; or anything with a path ("bit.do/x");
 *  - hidden ("example[.]com", "example (.) top", "example[dot]com"), with any ending;
 *  - spaced out ("example . com", "example dot com"), only with endings that are not words, so "Well done. So
 *    proud", "Nice. Me too" and "Good effort. De-load week" are fine. */
const W = String.raw`(?<![\p{L}\p{N}_-])[\p{L}\p{N}_-]`;
/** The end of an ending: not followed by more of a word (letters, digits, an apostrophe or a hyphen). */
const END = String.raw`(?![\p{L}\p{N}_'’-])`;
const NOT_WORDS = 'com|co|net|org|io|uk|xyz|biz|ly|gg|nl|ru|cn|tk';
const WORDLIKE = 'so|to|me|it|in|us|do|be|ai|gl|tv|app|dev|top|club|shop|site|page|store|online|link|info';
const LINK_TESTS: RegExp[] = [
  /[a-z][a-z0-9+.-]*:\/\/|www\./iu,
  new RegExp(`${W}+\\.(?:${NOT_WORDS})${END}`, 'iu'),
  new RegExp(`${W}+\\.(?:${WORDLIKE})${END}`, 'u'),
  new RegExp(`${W}+\\.[\\p{L}\\p{N}-]+\\/`, 'u'),
  new RegExp(`${W}+\\s*(?:\\[\\.\\]|\\(\\.\\)|\\[dot\\]|\\(dot\\))\\s*\\p{L}{2,}`, 'iu'),
  new RegExp(`${W}+(?:\\s*\\.\\s*|\\s+dot\\s+)(?:${NOT_WORDS.replace('co|', '')})${END}`, 'iu'),
];
const linkish = (t: string): boolean => {
  const plain = t.normalize('NFKC').replace(/[\u3002\uff61\ufe12]/gu, '.');
  return LINK_TESTS.some((r) => r.test(plain));
};
/**
 * A comment as stored: without invisible characters, one paragraph (line breaks and runs of spaces become one space),
 * trimmed, 1 to 280 characters, with no link of any kind and no @ (no mentions, nothing that looks like an email
 * address). Null if any of that fails.
 */
export function commentText(v: unknown): string | null {
  const c = checkComment(v);
  return typeof c === 'object' ? c.text : null;
}
/** Why a comment can't be kept (for the phone's words), or the comment as stored. */
export function checkComment(v: unknown): { text: string } | 'empty' | 'long' | 'link' {
  if (typeof v !== 'string') return 'empty';
  if (v.length > COMMENT_MAX * 4) return 'long';
  const t = v
    .replace(INVISIBLE, '')
    // Control characters (security A-11): a space, folded below with the white space.
    .replace(CONTROLS, ' ')
    .replace(/[\s\u2028\u2029]+/gu, ' ')
    .trim();
  if (!t || t.replace(BLANK, '') === '') return 'empty';
  if ([...t].length > COMMENT_MAX) return 'long';
  if (hasAt(t) || linkish(t)) return 'link';
  return { text: t };
}
