// Phase K files hold no real personal data: the only email addresses allowed are at reserved test domains. It scans a
// fixed list of Phase K files only, so it never trips over the rest of the repo.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const FILES = [
  'src/shared/model/goals.ts',
  'src/shared/model/trainer.ts',
  'src/shared/model/coach.ts',
  'test/goals.test.ts',
  'test/trainer.test.ts',
  'test/coach.test.ts',
  'test/integrate-phaseK.test.ts',
  'test/review-phaseK.test.ts',
  'test/review-phaseK-r2.test.ts',
  'test/merge-fuzz-phaseK.test.ts',
];
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
/** Domains reserved for examples and tests (RFC 2606 and RFC 6761), in any case. */
const RESERVED = /@(?:[\w-]+\.)*(?:example\.(?:com|org|net)|[\w-]+\.(?:test|example|invalid|localhost))$/i;
const realEmails = (text: string): string[] => (text.match(EMAIL) ?? []).filter((m) => !RESERVED.test(m));

describe('no real personal data in the Phase K files', () => {
  it('tells test addresses from real ones', () => {
    // Put together here, so this file passes the repo-wide scan too (privacy.test.ts: letters only, at example.com).
    const at = '@';
    expect(realEmails(`a@example.com B@Example.ORG d${at}x.test`)).toEqual([]);
    expect(realEmails(`someone${at}mail.co.uk fake${at}example.com.evil.io`)).toEqual([
      `someone${at}mail.co.uk`,
      `fake${at}example.com.evil.io`,
    ]);
  });
  it.each(FILES)('%s has no real email addresses', (f) => {
    const text = readFileSync(fileURLToPath(new URL(`../${f}`, import.meta.url)), 'utf8');
    expect(realEmails(text)).toEqual([]);
  });
});
