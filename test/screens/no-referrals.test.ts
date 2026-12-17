// No referral lines (owner, 16–17 Dec): the app tells no one to see a GP, dietitian, pharmacist or physio; where the
// evidence says a professional is needed, the app changes what it does instead. The pain card's line goes with the
// "This hurts" rebuild, so it is the one known exception left.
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
/** Text a person can read: string and JSX text, not comments. */
const shown = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const REFERRAL = /check with your GP|see a GP|your GP or|dietitian|pharmacist|physiotherapist/i;
// The pain card (coach.ts SEE_GP, gym.tsx's fallback): rebuilt with "This hurts" (backlog D5).
const LATER = ['shared/model/coach.ts', 'app/components/sheets/gym.tsx'];

describe('no referral lines', () => {
  it('none in the app’s words, apart from the pain card waiting for its rebuild', () => {
    const found = files(ROOT)
      .filter((f) => !LATER.some((l) => f.endsWith(l)))
      .flatMap((f) =>
        shown(readFileSync(f, 'utf8'))
          .split('\n')
          .filter((l) => REFERRAL.test(l))
          .map((l) => `${f.slice(ROOT.length)}: ${l.trim()}`),
      );
    expect(found).toEqual([]);
  });
});
