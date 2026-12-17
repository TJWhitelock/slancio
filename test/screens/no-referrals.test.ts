// No referral lines (owner, 16–17 Dec): the app tells no one to see a GP, doctor, dietitian, pharmacist or physio;
// where the evidence says a professional is needed, the app changes what it does instead. The pain card's line goes
// with the "This hurts" rebuild, so it is the one known exception left.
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
/** Allowed, word for word: the pain card until its rebuild (backlog D5), and a hint for the person's own notes. */
const ALLOWED = ['If the pain carries on, see a GP or physio.', 'GP advice, supplement dose'];

describe('no referral lines', () => {
  it('none in the app’s words, apart from the pain card waiting for its rebuild', () => {
    const found = files(ROOT).flatMap((f) => {
      let t = said(readFileSync(f, 'utf8'));
      for (const a of ALLOWED) t = t.split(a).join('');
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
