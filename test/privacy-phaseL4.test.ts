// Phase L4 files hold no real personal data: the only email addresses allowed are at reserved test domains, and no
// tokens or account ids. It scans a fixed list of Phase L4 files only, so it never trips over the rest of the repo.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const FILES = [
  'src/shared/model/splits.ts',
  'src/shared/model/ownsplit.ts',
  'src/shared/model/cadence.ts',
  'src/shared/model/cardio.ts',
  'src/shared/model/cardiocards.ts',
  'src/shared/model/exercise.ts',
  'src/shared/model/exerciseplan.ts',
  'src/app/lib/exercise.ts',
  'src/app/lib/changes/exercise.ts',
  'test/splits.test.ts',
  'test/ownsplit.test.ts',
  'test/cardio.test.ts',
  'test/exerciseplan.test.ts',
  'test/goals-follow.test.ts',
  'test/review-L4-r1.test.ts',
  'test/review-L4-r2.test.ts',
];
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
/** Domains reserved for examples and tests (RFC 2606 and RFC 6761), in any case. */
const RESERVED = /@(?:[\w-]+\.)*(?:example\.(?:com|org|net)|[\w-]+\.(?:test|example|invalid|localhost))$/i;
/** Long hex or base64-looking runs: account ids, database ids and tokens. */
const SECRET = /\b(?:[a-f0-9]{32,}|[A-Za-z0-9_-]{40,})\b/;
const read = (f: string): string => readFileSync(fileURLToPath(new URL(`../${f}`, import.meta.url)), 'utf8');

describe('no real personal data in the Phase L4 files', () => {
  it.each(FILES)('%s has no real email addresses', (f) => {
    expect((read(f).match(EMAIL) ?? []).filter((m) => !RESERVED.test(m))).toEqual([]);
  });
  it.each(FILES)('%s has nothing that looks like a token or an account id', (f) => {
    expect(read(f).match(SECRET)).toBeNull();
  });
});
