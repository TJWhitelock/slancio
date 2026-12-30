// No referral lines (owner, 16–17 Dec): the app tells no one to see a GP, doctor, dietitian, pharmacist or physio;
// where the evidence says a professional is needed, the app changes what it does instead. The pain card went with
// "This hurts" (owner, 21 Dec).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../../src/', import.meta.url));
const files = (d: string): string[] =>
  readdirSync(d).flatMap((f) => {
    const p = join(d, f);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) ? [p] : [];
  });
// What a file says, as one line: comment lines dropped (those starting with a slash-slash, slash-star or star), the
// rest joined, so copy wrapped over two lines is read whole. A string such as an image accept list is left alone.
const said = (src: string): string =>
  src
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => !/^(\/\/|\/\*|\*)/.test(l))
    .join(' ');
const REFERRAL = /\b(GPs?|doctors?|dietitians?|pharmacists?|physio(therapists?)?|health ?care professionals?)\b/gi;
/** Allowed, word for word (19 Dec: the pain card's line and the notes hint were rewritten). "My physio's exercises"
 *  (owner, 21 Dec) names the person's own list, and its demo line says to follow their version: neither points anyone
 *  to a person or a service. */
const ALLOWED: string[] = [
  'My physio’s exercises',
  'From your physio',
  // Batch G (agreed Q2, Tom's review item 20): the person's own entries counted in a workout and in its weekly sets.
  'from your physio',
  'Your physio may teach this differently. Go with their version.',
  // What I share (Tom, 28 Dec): physio named as data that never leaves the phone, not a referral.
  'weight, measurements, meals, habits, physio.',
];
/** "My physio's exercises" (owner, 21 Dec) is kept in the plan's `physio` key: the word as code (a property, an object
 *  key or type field, a quoted key, an import path, a variable) is not something the app says. Its copy is in ALLOWED. */
const CODE = [
  /[\w$\]]\.physio\b/g,
  /\bphysio(?=\??\s*:)/g,
  /'physio'/g,
  /\/physio\.tsx?/gi,
  /\b(?:const|let)\s+physio\b/g,
  /\(physio\)/g,
  /=\s*physio\s*;/g,
];

describe('no referral lines', () => {
  it('none in the app’s words', () => {
    const found = files(ROOT).flatMap((f) => {
      let t = said(readFileSync(f, 'utf8'));
      for (const a of ALLOWED) t = t.split(a).join('');
      for (const c of CODE) t = t.replace(c, ' ');
      return [...t.matchAll(REFERRAL)].map(
        (m) => `${f.slice(ROOT.length)}: …${t.slice(Math.max(0, (m.index ?? 0) - 40), (m.index ?? 0) + 40)}…`,
      );
    });
    expect(found).toEqual([]);
  });
  it('the exceptions are still there (so this list is cleaned up when the pain card is rebuilt)', () => {
    const all = files(ROOT)
      .map((f) => said(readFileSync(f, 'utf8')))
      .join(' ');
    for (const a of ALLOWED) expect(all, a).toContain(a);
  });
});
