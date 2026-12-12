// Phase L6 files hold no real personal data: the only email addresses allowed are at reserved test domains. It scans a
// fixed list of Phase K files only, so it never trips over the rest of the repo.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const FILES = [
  'src/shared/model/diet.ts',
  'src/shared/model/nutrition.ts',
  'src/app/lib/diet.ts',
  'src/app/lib/mealtimes.ts',
  'test/diet-phaseL6.test.ts',
  'test/mealtimes-phaseL6.test.ts',
  'src/shared/model/carry.ts',
  'test/review-L6-r1.test.ts',
  'test/carry-L6.test.ts',
  'test/review-L6-r2.test.ts',
  'test/carry-L456.test.ts',
  'test/integrate-L456.test.ts',
  'test/review-L6ui-r1.test.ts',
];
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
/** Domains reserved for examples and tests (RFC 2606 and RFC 6761), in any case. */
const RESERVED = /@(?:[\w-]+\.)*(?:example\.(?:com|org|net)|[\w-]+\.(?:test|example|invalid|localhost))$/i;
const realEmails = (text: string): string[] => (text.match(EMAIL) ?? []).filter((m) => !RESERVED.test(m));

describe('no real personal data in the Phase L6 files', () => {
  it('tells test addresses from real ones', () => {
    // Put together here, so this file passes the repo-wide scan too (privacy.test.ts: letters only, at example.com).
    const at = '@';
    expect(realEmails(`a@example.com B@Example.ORG d${at}x.test`)).toEqual([]);
    expect(realEmails(`someone${at}mail.co.uk fake${at}example.com.evil.io`)).toEqual([
      `someone${at}mail.co.uk`,
      `fake${at}example.com.evil.io`,
    ]);
  });
  it.each(FILES)('%s has no real email addresses, tokens or account ids', (f) => {
    const text = readFileSync(fileURLToPath(new URL(`../${f}`, import.meta.url)), 'utf8');
    expect(realEmails(text)).toEqual([]);
    // Nothing that looks like a key, token or Cloudflare id (long hex or base64 runs).
    expect(text.match(/\b[0-9a-f]{32,}\b|\b[A-Za-z0-9+/_-]{40,}={0,2}/g) ?? []).toEqual([]);
  });
});
