// Attack probes from the security audit, kept as tests so a later change cannot quietly reopen them.
// The basic sign-in, cross-site, size and name checks live in worker.test.ts; these are the extra edge cases.
import { describe, it, expect, beforeAll } from 'vitest';
import { cleanDocs } from '../../src/shared/model/validate.ts';
import { buildIcs } from '../../src/app/lib/ics.ts';
import { defaultCfg } from '../../src/shared/model/defaults.ts';
import { AUD, call, doc, sqlite, token, setUpServerTests } from '../harness.ts';

setUpServerTests();
let alex = '',
  sam = '';
const now = () => Math.floor(Date.now() / 1000);
beforeAll(async () => {
  alex = await token();
  sam = await token({ email: 'sam@example.com' });
});

describe('sign-in token edge cases', () => {
  it('accepts the audience as a plain string as well as a list (both are valid tokens)', async () => {
    expect((await call('/api/docs', { jwt: await token({ aud: AUD }) })).status).toBe(200);
  });
  it('allows 60 seconds of clock difference on expiry, and no more', async () => {
    expect((await call('/api/docs', { jwt: await token({ exp: now() - 59 }) })).status).toBe(200);
    expect((await call('/api/docs', { jwt: await token({ exp: now() - 61 }) })).status).toBe(403);
  });
  it('refuses a token with no expiry, no email, or an email that is not a single string', async () => {
    for (const c of [{ exp: undefined }, { email: undefined, common_name: 'svc' }, { email: ['alex@example.com'] }])
      expect((await call('/api/docs', { jwt: await token(c) })).status).toBe(403);
  });
});

describe('one person cannot reach another', () => {
  it('ignores a user named in the address; the account always comes from the sign-in', async () => {
    await call('/api/docs/cfg', {
      method: 'PUT',
      jwt: alex,
      body: doc(Date.now(), { ...defaultCfg(), settings: { ...defaultCfg().settings, goal: 'alex-only' } }),
    });
    const r = await call('/api/docs?user=alex@example.com', { jwt: sam });
    expect(r.status).toBe(200);
    expect(r.text).not.toContain('alex-only');
  });
  it('never sends a cross-site sharing (CORS) header', async () => {
    const r = await call('/api/docs', { jwt: alex, headers: { Origin: 'https://evil.example' } });
    expect(r.headers.get('access-control-allow-origin')).toBeNull();
  });
});

describe('cross-site write variants', () => {
  it('refuses Origin "null" (sandboxed frames) and a write with no Origin or Sec-Fetch-Site at all', async () => {
    expect(
      (await call('/api/docs/cfg', { method: 'PUT', jwt: alex, body: doc(1), headers: { Origin: 'null' } })).status,
    ).toBe(403);
    const r = await call('/api/docs/cfg', {
      method: 'PUT',
      jwt: alex,
      body: doc(1),
      headers: { Origin: '', 'X-Slancio-Account': 'alex@example.com' },
    });
    expect(r.status).toBe(403);
  });
});

describe('hostile data', () => {
  it('accepts deeply nested JSON without crashing, and drops it because it is not a known field', async () => {
    const deep = `{"t":1,"data":{"a":${'['.repeat(50_000)}${']'.repeat(50_000)}}}`;
    expect((await call('/api/docs/m-2026-01', { method: 'PUT', jwt: alex, body: deep })).status).toBe(200);
    const r = await call('/api/docs', { jwt: alex });
    expect(r.status).toBe(200);
    expect(JSON.parse(r.text).docs['m-2026-01'].data).toEqual({});
  });
  it('refuses month names that are not real months', async () => {
    for (const n of ['m-2026-00', 'm-2026-13', 'm-9999-99'])
      expect((await call(`/api/docs/${n}`, { method: 'PUT', jwt: alex, body: doc(1, {}) })).status).toBe(400);
  });
  it('does not let a hostile backup pollute object prototypes or smuggle colours, numbers or calendar lines', () => {
    const hostile = JSON.parse(
      '{"cfg":{"t":1,"data":{"__proto__":{"isAdmin":true},"constructor":{"prototype":{"polluted":true}},' +
        '"schedule":{"1":[{"id":"x\\r\\nATTACH:http://evil","s":"09:00","e":"10:00","label":"a\\r\\nBEGIN:VEVENT","kind":"study"}]},' +
        '"settings":{"accent":"red;background:url(javascript:alert(1))","kcal":1e308,"protein":-5}}}}',
    );
    const c = cleanDocs(hostile).cfg?.data;
    expect(({} as Record<string, unknown>).isAdmin).toBeUndefined();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(c?.settings.look).toBe('berry');
    expect(c?.settings.kcal).toBeLessThanOrEqual(20_000);
    expect(c?.settings.protein).toBeGreaterThanOrEqual(0);
    const b = c?.schedule[1]?.[0];
    expect(b?.id).toMatch(/^[a-z0-9]+$/);
    expect(b?.label).not.toMatch(/[\r\n]/);
    if (!c) throw new Error('no cfg');
    const ics = buildIcs(c, '2026-11-16', '2026-11-22', new Date('2026-11-21T12:00:00Z'));
    expect(ics).not.toContain('ATTACH:');
    expect(ics.split('\r\n').filter((l) => l.startsWith('BEGIN:VEVENT')).length).toBe(
      ics.split('\r\n').filter((l) => l.startsWith('END:VEVENT')).length,
    );
  });
});

describe('recipe search', () => {
  const search = (body: string) => call('/api/recipes/search', { method: 'POST', jwt: alex, body });
  it('treats SQL in the search text as letters to look for', async () => {
    for (const q of ["'; DROP TABLE recipes; --", "%' OR 1=1 --", '" OR ""="', '\\%\\_'])
      expect(
        (await search(JSON.stringify({ diet: 'any', allergens: [], q, filters: { meal: 'dinner' } }))).status,
        q,
      ).toBe(200);
    expect(sqlite.prepare("SELECT name FROM sqlite_master WHERE name = 'recipes'").get()).toEqual({ name: 'recipes' });
  });
  it('refuses hostile bodies with a 400, never a crash', async () => {
    for (const body of [
      // Each with a meal, so it is refused for what is hostile in it, not for leaving the meal out.
      '{"diet":"any","allergens":[],"filters":{"meal":"dinner"},"__proto__":{"isAdmin":true}}',
      '{"diet":"any","allergens":[],"filters":{"meal":"dinner","constructor":{"prototype":{"polluted":true}}}}',
      `{"diet":"any","allergens":[],"filters":{"meal":"dinner"},"aim":${'['.repeat(1500)}${']'.repeat(1500)}}`,
      '{"diet":"any","allergens":[],"filters":{"meal":"dinner"},"aim":{"by":"kcal","value":1e999}}',
      '{"diet":"any","allergens":[],"filters":{"meal":"dinner","nutrients":[{"key":"__proto__","atMost":1}]}}',
      '{"diet":"toString","allergens":[],"filters":{"meal":"dinner"}}',
    ])
      expect((await search(body)).status, body.slice(0, 60)).toBe(400);
    expect(({} as Record<string, unknown>).isAdmin).toBeUndefined();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe('response headers', () => {
  it('sends the security headers even on a refusal, and no server banner', async () => {
    const r = await call('/');
    expect(r.status).toBe(403);
    expect(r.headers.get('content-security-policy')).toBeTruthy();
    expect(r.headers.get('strict-transport-security')).toContain('max-age=31536000');
    expect(r.headers.get('cache-control')).toBe('no-store');
    expect(r.headers.get('server')).toBeNull();
    expect(r.headers.get('x-powered-by')).toBeNull();
  });
  it('answers only the methods it uses', async () => {
    for (const [m, p] of [
      ['POST', '/api/docs/cfg'],
      ['PATCH', '/api/docs/cfg'],
      ['OPTIONS', '/api/docs/cfg'],
      ['GET', '/api/docs/cfg'],
      ['DELETE', '/api/docs/cfg'],
    ] as const)
      expect((await call(p, { method: m, jwt: alex })).status).toBe(404);
  });
});
