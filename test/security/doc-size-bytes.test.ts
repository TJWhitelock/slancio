// Security A-6 (28 Dec audit): the 256 KB limit on a saved document counted characters, not bytes, so a document of
// three-byte characters could be stored at up to three times the limit. The Worker now measures the cleaned document
// in bytes (UTF-8, as D1 stores it), as parseCard does for a weekly card.
import { describe, expect, it } from 'vitest';
import { MAX_DOC_BYTES } from '../../src/shared/limits.ts';
import { docTooLarge } from '../../src/worker/api.ts';

describe('the document size limit counts bytes', () => {
  it('100,000 three-byte characters are too large (300,000 bytes)', () => {
    expect(docTooLarge('一'.repeat(100_000))).toBe(true);
  });
  it('a four-byte character counts as four', () => {
    expect(docTooLarge('😀'.repeat(MAX_DOC_BYTES / 4))).toBe(false);
    expect(docTooLarge(`${'😀'.repeat(MAX_DOC_BYTES / 4)}a`)).toBe(true);
  });
  it('plain text up to the limit is still fine', () => {
    expect(docTooLarge('a'.repeat(MAX_DOC_BYTES))).toBe(false);
    expect(docTooLarge('a'.repeat(MAX_DOC_BYTES + 1))).toBe(true);
  });
});
