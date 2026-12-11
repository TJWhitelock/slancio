// Phase J source files hold no real personal data: the only email addresses allowed are at reserved test domains.
// It scans a fixed list of Phase J files only, so it never trips over the rest of the repo.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const FILES = [
  'src/app/lib/logbook.ts',
  'src/app/lib/logsource.ts',
  'src/app/lib/seasons.ts',
  'src/app/lib/games/types.ts',
  'src/app/lib/games/catch.ts',
  'src/app/lib/games/pairs.ts',
  'src/app/lib/games/hunt.ts',
  // Phase J integration.
  'src/shared/model/rewards.ts',
  'src/app/lib/rewards.ts',
  'src/app/components/Games.tsx',
  'src/app/views/Advent.tsx',
  'src/app/views/Logbook.tsx',
  'test/integrate-phaseJ.test.ts',
  'e2e/advent.spec.ts',
  // J-int r1 review fixes.
  'test/review-phaseJ-r1.test.ts',
  'src/shared/model/merge.ts',
  'src/app/lib/changes/files.ts',
];
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
/** Domains reserved for examples and tests (RFC 2606 and RFC 6761), in any case. */
const RESERVED = /@(?:[\w-]+\.)*(?:example\.(?:com|org|net)|[\w-]+\.(?:test|example|invalid|localhost))$/i;

/** Email addresses in a text that are not at a reserved test domain. */
const realEmails = (text: string): string[] => (text.match(EMAIL) ?? []).filter((m) => !RESERVED.test(m));

describe('no real personal data in the Phase J files', () => {
  it('tells test addresses from real ones, whatever the case', () => {
    // Put together here, so this file passes its own scan and the repo-wide one (privacy.test.ts allows only letters
    // at example.com), as the Phase I and K scans do.
    const at = '@';
    expect(
      realEmails(`a${at}example.com B${at}Example.ORG c${at}sub.example.net d${at}x.test e${at}y.invalid`),
    ).toEqual([]);
    expect(realEmails(`pw${at}fcm.googleapis.com and someone${at}mail.co.uk`)).toEqual([
      `pw${at}fcm.googleapis.com`,
      `someone${at}mail.co.uk`,
    ]);
    expect(realEmails(`fake${at}example.com.evil.io`)).toEqual([`fake${at}example.com.evil.io`]);
  });
  it.each(FILES)('%s has no real email addresses', (f) => {
    const text = readFileSync(fileURLToPath(new URL(`../${f}`, import.meta.url)), 'utf8');
    expect(realEmails(text)).toEqual([]);
  });
});
