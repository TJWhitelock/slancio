// The app's own size checks count bytes, as the Worker does (security A-6): a plan of curly apostrophes, accents or
// other non-ASCII text is three bytes a character in places, so a check that counted characters let the app send a
// plan the server then refused, and let the history grow past its budget unseen.
import { describe, expect, it } from 'vitest';
import { payloadTooLarge } from '../../src/app/lib/sync.ts';
import { MAX_DOC_BYTES, utf8Bytes } from '../../src/shared/limits.ts';
import { MAX_HISTORY_BYTES, historyBytes, overBudget } from '../../src/shared/model/history.ts';
import type { Cfg } from '../../src/shared/model/types.ts';

describe('the app counts a plan’s size in bytes', () => {
  it('utf8Bytes counts each character as UTF-8 stores it', () => {
    expect(utf8Bytes('a')).toBe(1);
    expect(utf8Bytes('’')).toBe(3);
    expect(utf8Bytes('😀')).toBe(4);
  });
  it('a save under the limit in characters but over it in bytes is not sent', () => {
    const s = '’'.repeat(Math.floor(MAX_DOC_BYTES / 2));
    expect(s.length).toBeLessThan(MAX_DOC_BYTES);
    expect(payloadTooLarge(s)).toBe(true);
    expect(payloadTooLarge('a'.repeat(MAX_DOC_BYTES))).toBe(false);
    expect(payloadTooLarge('a'.repeat(MAX_DOC_BYTES + 1))).toBe(true);
  });
  it('the history’s budget counts bytes too', () => {
    const label = '’'.repeat(60);
    const changes = Array.from({ length: Math.ceil(MAX_HISTORY_BYTES / 150) }, (_, i) => ({
      on: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`,
      before: { settings: { name: label } },
    }));
    const history = { v: 1, changes },
      c = { history } as unknown as Cfg;
    expect(JSON.stringify(history).length).toBeLessThan(MAX_HISTORY_BYTES);
    expect(historyBytes(c)).toBeGreaterThan(MAX_HISTORY_BYTES);
    expect(overBudget(c)).toBe(true);
  });
});

describe('the save check is the one sync uses', () => {
  it('sync.ts refuses a save with payloadTooLarge, not a character count', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync(new URL('../../src/app/lib/sync.ts', import.meta.url), 'utf8');
    expect(src).toMatch(/if \(payloadTooLarge\(payload\)\)/);
    expect(src).not.toMatch(/payload\.length\s*>\s*MAX_DOC_BYTES/);
  });
});
