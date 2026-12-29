// Plain words across the whole app (owner, 22 Dec): no health or performance claims, never "missed", no
// safe/safer/safely, no referral lines. Each area has its own words test (health-words, recipes/words, habit-words,
// coach, sport-aim, no-referrals); this one reads every string in src/ so a line in a new screen can't slip past.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../../src/', import.meta.url));
const TOP = fileURLToPath(new URL('../../', import.meta.url));
// The words outside src/ the app also shows: the page itself and the web manifest (install name, description).
const PAGES = ['index.html', 'public/manifest.webmanifest'];
const files = (d: string): string[] =>
  readdirSync(d).flatMap((f) => {
    const p = join(d, f);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) ? [p] : [];
  });
// What a file says, as one line (as no-referrals reads it): comment lines (JS, JSX and HTML) dropped, the rest
// joined, so copy wrapped over two lines is read whole.
const said = (src: string): string =>
  src
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => !/^(\/\/|\/\*|\*|\{\/\*|<!--)/.test(l))
    .join(' ');

/** Each banned word, with what it may be as code (a stored value, a field name, a CSS name), which the app never says.
 *  `allow` is copy kept word for word, each with its reason. */
const BANNED: { what: string; re: RegExp; code?: RegExp[]; allow?: string[] }[] = [
  // 'missed' is a day's stored state (dated.ts, plan.ts), never shown.
  { what: 'missed', re: /\bmiss(ed|es)?\b/gi, code: [/'missed'/g] },
  { what: 'safe', re: /\b(safe|safer|safely)\b/gi, code: [/\bsafe-area\b/g] },
  // The set-up's `nudge` setting: a field name, never shown.
  {
    what: 'nudge',
    re: /\bnudg(e|es|ed|ing)\b/gi,
    code: [/[\w$\])]\.nudge\b/g, /\bnudge(?=\??\s*:)/g],
  },
  { what: 'couch to 5k', re: /\bcouch[\s-]*to[\s-]*5\s*k\b|\bc25k\b/gi },
  { what: 'healthy', re: /\b(heart-)?health(y|ier|iest)\b/gi },
  // "Recovery" is the standard name of a cardio session type (shown as very easy), and the Privacy page names
  // Cloudflare's database recovery. Neither is a claim about the body.
  {
    what: 'recover',
    re: /\brecover(y|s|ed|ing)?\b/gi,
    code: [/'recovery'/gi],
    allow: ["Cloudflare's database recovery (D1 Time Travel)"],
  },
  // preventDefault and preventScroll are code, and the word boundary already leaves them out.
  { what: 'prevent', re: /\bprevent(s|ed|ing|ion|ive)?\b/gi },
  { what: 'boost', re: /\bboost\w*/gi },
  { what: 'burn', re: /\bburn\w*/gi },
  { what: 'detox', re: /\bdetox\w*/gi },
  // "Helps" as a claim ("...more than once a week helps"). "Help my running", "Help me choose" and the like never say
  // "helps", so the word boundary leaves them out.
  {
    what: 'helps',
    re: /\bhelps\b/gi,
    // Steps' info sheet (Tom, 29 Dec, from the web checks): what large studies found, opened only from its i button.
    allow: ['In large studies most of the benefit comes by about 7,000 a day, and more still helps.'],
  },
  // Referral words, with no-referrals' own exceptions: the person's own physio list, and the word as code.
  {
    what: 'referral',
    re: /\b(GPs?|doctors?|dietitians?|pharmacists?|physio(therapists?)?|health ?care professionals?)\b/gi,
    code: [
      /[\w$\]]\.physio\b/g,
      /\bphysio(?=\??\s*:)/g,
      /'physio'/g,
      /\/physio\.tsx?/gi,
      /\b(?:const|let)\s+physio\b/g,
      /\(physio\)/g,
      /=\s*physio\s*;/g,
    ],
    allow: [
      'My physio’s exercises',
      'From your physio',
      // Batch G (agreed Q2, Tom's review item 20): the person's own entries counted in a workout and in its weekly sets.
      'from your physio',
      'Your physio may teach this differently. Go with their version.',
      // What I share (Tom, 28 Dec): physio named as data that never leaves the phone, not a referral.
      'weight, measurements, meals, habits, physio.',
    ],
  },
];

const texts = [
  ...files(ROOT).map((f) => ({ f: f.slice(ROOT.length), t: said(readFileSync(f, 'utf8')) })),
  ...PAGES.map((f) => ({ f, t: said(readFileSync(join(TOP, f), 'utf8')) })),
];

describe('banned words, app-wide', () => {
  for (const b of BANNED)
    it(`no "${b.what}" in the app’s words`, () => {
      const found = texts.flatMap(({ f, t: whole }) => {
        let t = whole;
        for (const a of b.allow ?? []) t = t.split(a).join(' ');
        for (const c of b.code ?? []) t = t.replace(c, ' ');
        return [...t.matchAll(b.re)].map(
          (m) => `${f}: …${t.slice(Math.max(0, (m.index ?? 0) - 40), (m.index ?? 0) + 40)}…`,
        );
      });
      expect(found).toEqual([]);
    });
  it('each allowed line is still there (so the list is cleaned up when it goes)', () => {
    const all = texts.map((x) => x.t).join(' ');
    for (const b of BANNED) for (const a of b.allow ?? []) expect(all, a).toContain(a);
  });
});
