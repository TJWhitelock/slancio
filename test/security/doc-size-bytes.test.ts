// Security A-6 (28 Dec audit): the 256 KB limit on a saved document counted characters, not bytes, so a document of
// three-byte characters could be stored at up to three times the limit. The Worker now measures the cleaned document
// in bytes (UTF-8, as D1 stores it), as parseCard does for a weekly card.
import { beforeAll, describe, expect, it } from 'vitest';
import { MAX_DOC_BYTES } from '../../src/shared/limits.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { cleanCfg, cleanDoc } from '../../src/shared/model/validate.ts';
import { docTooLarge } from '../../src/worker/api.ts';
import { call, setUpServerTests, sqlite, token } from '../harness.ts';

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

// Review (28 Dec): through the route too. The request is already capped in bytes (readBody), so only what cleaning
// adds can carry a document past the limit: here, a plan of three-byte labels whose blocks gain their ids, times and
// kinds as they are cleaned. Under the limit in characters, over it in bytes: refused, and nothing stored.
describe('a save over 256 KB in bytes is refused at the route', () => {
  setUpServerTests();
  let kim = '';
  beforeAll(async () => {
    kim = await token({ email: 'kim@example.com' });
  });
  it('a plan that cleaning takes over the limit in bytes, though not in characters', async () => {
    const c = cleanCfg(defaultCfg()) as unknown as Record<string, unknown> & { settings: Record<string, unknown> };
    c.settings.start = '2026-11-16';
    const label = '一'.repeat(80);
    const week = () => Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, Array(60).fill({ label })]));
    c.schedule = week();
    const changes: { on: string; before: { schedule: Record<number, unknown[]> } }[] = [];
    c.history = { v: 1, changes };
    const body = () => JSON.stringify({ data: c, base: 0 });
    const bytes = (s: string) => new TextEncoder().encode(s).length;
    // Days of the past, each with a full week of blocks, then one block at a time, up to just under the request cap.
    for (let i = 1; bytes(body()) < MAX_DOC_BYTES - 120_000; i++)
      changes.push({ on: `2026-10-${String(i).padStart(2, '0')}`, before: { schedule: week() } });
    const last = { on: '2026-10-28', before: { schedule: { 0: [] as unknown[] } } };
    changes.push(last);
    while (bytes(body()) < MAX_DOC_BYTES - 400) last.before.schedule[0]?.push({ label });
    expect(bytes(body())).toBeLessThanOrEqual(MAX_DOC_BYTES);
    const cleaned = JSON.stringify(cleanDoc('cfg', { t: 1, data: c }).data);
    expect(cleaned.length).toBeLessThanOrEqual(MAX_DOC_BYTES);
    expect(bytes(cleaned)).toBeGreaterThan(MAX_DOC_BYTES);

    const r = await call('/api/docs/cfg', { method: 'PUT', jwt: kim, body: body() });
    expect(r.status).toBe(413);
    expect(sqlite.prepare("SELECT 1 FROM docs WHERE user = 'kim@example.com'").get()).toBeUndefined();
  });
});
