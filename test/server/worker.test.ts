// Security tests for the server: forged sign-ins, wrong people, cross-site writes, oversized and malicious data.
import { describe, it, expect, beforeAll, vi } from 'vitest';
import worker from '../../src/worker/index.ts';
import { overLimit } from '../../src/worker/api.ts';
import { _resetKeysForTest } from '../../src/worker/access.ts';
import { MAX_DOCS } from '../../src/shared/limits.ts';
import { AUD, HOST, M, TEAM, call, doc, env, keys, sqlite, token, setUpServerTests } from '../harness.ts';

setUpServerTests();
let good = '';
const b64u = (b: string | Uint8Array) => Buffer.from(b).toString('base64url');
beforeAll(async () => {
  good = await token();
});

describe('sign-in', () => {
  it('refuses requests with no sign-in, for the app and the data', async () => {
    expect((await call('/')).status).toBe(403);
    expect((await call('/api/docs')).status).toBe(403);
  });
  it('serves the app to an allowed email, with strict security headers', async () => {
    const r = await call('/', { jwt: good });
    expect(r.status).toBe(200);
    const csp = r.headers.get('content-security-policy') ?? '';
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("style-src 'self'");
    expect(csp).toContain("connect-src 'self'");
    expect(csp).toContain("require-trusted-types-for 'script'");
    // One named policy only, the one that approves the service worker's address (17 Dec): no wildcard, no
    // duplicates, no default policy.
    expect(csp).toMatch(/(^|; )trusted-types slancio-sw(;|$)/);
    expect(csp).not.toContain('unsafe');
    expect(r.headers.get('x-frame-options')).toBe('DENY');
    expect(r.headers.get('cache-control')).toBe('no-store');
  });
  it('lets hashed app files be cached, but never the page or data', async () => {
    expect((await call('/assets/main-abc123.js', { jwt: good })).headers.get('cache-control')).toContain('immutable');
    expect((await call('/sw.js', { jwt: good })).headers.get('cache-control')).toBe('no-store');
    expect((await call('/api/docs', { jwt: good })).headers.get('cache-control')).toBe('no-store');
  });
  it('refuses a token signed with an attacker key', async () => {
    expect((await call('/', { jwt: await token({}, { key: keys.evil }) })).status).toBe(403);
  });
  it('refuses a tampered token (email swapped after signing)', async () => {
    const [h, , s] = good.split('.');
    const p = b64u(
      JSON.stringify({ iss: TEAM, aud: [AUD], email: 'sam@example.com', exp: Math.floor(Date.now() / 1000) + 3600 }),
    );
    expect((await call('/', { jwt: `${h}.${p}.${s}` })).status).toBe(403);
  });
  it('refuses "alg: none" and HS256 tokens', async () => {
    expect((await call('/', { jwt: await token({}, { alg: 'none', sig: '' }) })).status).toBe(403);
    expect((await call('/', { jwt: await token({}, { alg: 'HS256' }) })).status).toBe(403);
  });
  it('refuses expired and not-yet-valid tokens', async () => {
    expect((await call('/', { jwt: await token({ exp: Math.floor(Date.now() / 1000) - 3600 }) })).status).toBe(403);
    expect((await call('/', { jwt: await token({ nbf: Math.floor(Date.now() / 1000) + 3600 }) })).status).toBe(403);
  });
  it('refuses tokens for another Access app or another Cloudflare team', async () => {
    expect((await call('/', { jwt: await token({ aud: ['b'.repeat(64)] }) })).status).toBe(403);
    expect((await call('/', { jwt: await token({ iss: 'https://other.cloudflareaccess.com' }) })).status).toBe(403);
  });
  it('refuses a signed-in person who is not on the allowed list', async () => {
    expect((await call('/', { jwt: await token({ email: 'stranger@example.com' }) })).status).toBe(403);
  });
  it('refuses unknown key ids and garbage tokens', async () => {
    expect((await call('/', { jwt: await token({}, { kid: 'nope' }) })).status).toBe(403);
    for (const junk of ['abc', 'a.b.c', '...', 'x'.repeat(9000), '%%%.%%%.%%%'])
      expect((await call('/', { jwt: junk })).status).toBe(403);
  });
  it('refuses everything when a setting is missing (fails closed)', async () => {
    for (const bad of [
      { POLICY_AUD: '' },
      { TEAM_DOMAIN: 'http://testteam.cloudflareaccess.com' },
      { ALLOWED_EMAILS: '' },
      { DB: undefined },
      { ASSETS: undefined },
    ]) {
      const res = await worker.fetch(new Request(`${HOST}/`, { headers: { 'cf-access-jwt-assertion': good } }), {
        ...env,
        ...bad,
      });
      expect(res.status).toBe(503);
    }
  });
});

describe('data', () => {
  it('saves and loads her data', async () => {
    const saved = await call(M, { method: 'PUT', jwt: good, body: doc() });
    expect(saved.status).toBe(200);
    const r = JSON.parse((await call('/api/docs', { jwt: good })).text);
    expect(r.docs['m-2026-11']).toEqual({ t: JSON.parse(saved.text).t, data: { '2026-11-20': { brisk: 30 } } });
    expect(r.user).toBe('alex@example.com');
  });
  it('starts a new person blank and shows each person only their own data', async () => {
    const sam = await token({ email: 'sam@example.com' });
    const first = JSON.parse((await call('/api/docs', { jwt: sam })).text);
    expect(first.docs).toEqual({});
    expect(first.user).toBe('sam@example.com');
    await call(M, { method: 'PUT', jwt: sam, body: doc({ '2026-11-20': { brisk: 99 } }) });
    expect(JSON.parse((await call('/api/docs', { jwt: good })).text).docs['m-2026-11'].data).toEqual({
      '2026-11-20': { brisk: 30 },
    });
  });
  it('treats email case as the same account', async () => {
    const r = JSON.parse((await call('/api/docs', { jwt: await token({ email: 'ALEX@example.COM' }) })).text);
    expect(r.docs['m-2026-11']).toBeTruthy();
  });
  it('refuses a save with no saved version to build on, or one made on none when there is one', async () => {
    const t = JSON.parse((await call('/api/docs', { jwt: good })).text).docs['m-2026-11'].t as number;
    const r = await call(M, { method: 'PUT', jwt: good, body: doc({ '2026-11-21': { brisk: 1 } }) });
    expect(r.status).toBe(409);
    expect(JSON.parse(r.text).doc).toEqual({ t, data: { '2026-11-20': { brisk: 30 } } });
    const none = JSON.stringify({ data: { '2026-11-21': { brisk: 1 } } });
    expect((await call(M, { method: 'PUT', jwt: good, body: none })).status).toBe(400);
  });
  it('refuses writes from another website', async () => {
    expect(
      (await call(M, { method: 'PUT', jwt: good, body: doc(), headers: { Origin: 'https://evil.example' } })).status,
    ).toBe(403);
    const h = new Headers({
      'cf-access-jwt-assertion': good,
      'Content-Type': 'application/json',
      'Sec-Fetch-Site': 'cross-site',
      'X-Slancio-Account': 'alex@example.com',
    });
    expect((await worker.fetch(new Request(HOST + M, { method: 'PUT', headers: h, body: doc() }), env)).status).toBe(
      403,
    );
    const none = new Headers({
      'cf-access-jwt-assertion': good,
      'Content-Type': 'application/json',
      'X-Slancio-Account': 'alex@example.com',
    });
    expect((await worker.fetch(new Request(HOST + M, { method: 'PUT', headers: none, body: doc() }), env)).status).toBe(
      403,
    );
  });
  it('refuses a save labelled for a different account, or with no account', async () => {
    const t = JSON.parse((await call('/api/docs', { jwt: good })).text).docs['m-2026-11'].t as number;
    const r = await call(M, {
      method: 'PUT',
      jwt: good,
      body: doc(),
      headers: { 'X-Slancio-Account': 'sam@example.com' },
    });
    expect(r.status).toBe(403);
    expect(JSON.parse(r.text).error).toBe('wrong account');
    const h = new Headers({ 'cf-access-jwt-assertion': good, 'Content-Type': 'application/json', Origin: HOST });
    expect((await worker.fetch(new Request(HOST + M, { method: 'PUT', headers: h, body: doc() }), env)).status).toBe(
      400,
    );
    expect(JSON.parse((await call('/api/docs', { jwt: good })).text).docs['m-2026-11'].t).toBe(t);
  });
  it('refuses form posts, non-JSON bodies and look-alike content types', async () => {
    expect(
      (await call(M, { method: 'PUT', jwt: good, body: 'a=1', headers: { 'Content-Type': 'text/plain' } })).status,
    ).toBe(415);
    expect(
      (await call(M, { method: 'PUT', jwt: good, body: doc(), headers: { 'Content-Type': 'application/jsonx' } }))
        .status,
    ).toBe(415);
    const t = JSON.parse((await call('/api/docs', { jwt: good })).text).docs['m-2026-11'].t as number;
    expect(
      (
        await call(M, {
          method: 'PUT',
          jwt: good,
          body: doc({}, t),
          headers: { 'Content-Type': 'Application/JSON; charset=utf-8' },
        })
      ).status,
    ).toBe(200);
    expect((await call(M, { method: 'POST', jwt: good, body: doc() })).status).toBe(404);
  });
  it('refuses bad document names (path tricks, SQL, prototype keys)', async () => {
    const before = (sqlite.prepare('SELECT COUNT(*) c FROM docs').get() as { c: number }).c;
    for (const n of [
      '..%2Fx',
      'cfg;DROP TABLE docs',
      '__proto__',
      'constructor',
      'm-2026-13x',
      'CFG',
      "x' OR '1'='1",
    ]) {
      const s = (await call(`/api/docs/${n}`, { method: 'PUT', jwt: good, body: doc() })).status;
      expect([400, 404]).toContain(s);
    }
    expect((sqlite.prepare('SELECT COUNT(*) c FROM docs').get() as { c: number }).c).toBe(before);
  });
  it('refuses malformed documents', async () => {
    for (const b of [
      'not json',
      '[]',
      'null',
      '{"base":0}',
      '{"data":[],"base":0}',
      '{"data":{}}',
      '{"data":{},"base":"x"}',
      '{"data":{},"base":-1}',
      '{"data":{},"base":1e400}',
    ]) {
      expect((await call('/api/docs/body', { method: 'PUT', jwt: good, body: b })).status).toBe(400);
    }
  });
  it('refuses oversized documents, and stops reading a large upload early', async () => {
    const big = JSON.stringify({ base: 0, data: { x: 'a'.repeat(300000) } });
    expect((await call('/api/docs/body', { method: 'PUT', jwt: good, body: big })).status).toBe(413);
    let pulled = 0;
    const stream = new ReadableStream({
      pull(c) {
        pulled++;
        if (pulled > 80) {
          c.close();
          return;
        }
        c.enqueue(new Uint8Array(65536).fill(32));
      },
    });
    expect((await call('/api/docs/body', { method: 'PUT', jwt: good, body: stream })).status).toBe(413);
    expect(pulled).toBeLessThan(10); // 256 KB is 4 chunks of 64 KB; it stopped instead of reading all 5 MB
  });
  it('stores script in saved data as plain text, served only as JSON', async () => {
    const x = '<script>alert(1)</script>"><img src=x onerror=alert(1)>';
    const day = { '2026-11-22': { extra: [{ id: 'a1', label: x, kind: 'routine', s: '09:00', e: '', done: false }] } };
    const base = JSON.parse((await call('/api/docs', { jwt: good })).text).docs['m-2026-11'].t as number;
    expect((await call('/api/docs/m-2026-11', { method: 'PUT', jwt: good, body: doc(day, base) })).status).toBe(200);
    const r = await call('/api/docs', { jwt: good });
    expect(r.headers.get('content-type')).toMatch(/^application\/json/);
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
    expect(JSON.parse(r.text).docs['m-2026-11'].data['2026-11-22'].extra[0].label).toBe(x.slice(0, 80));
  });
  it('cleans documents on the server too, keeping only fields the app understands', async () => {
    const raw =
      '{"base":0,"data":{"meas":[{"d":"2026-11-01","waist":70}],"photos":["2026-11-01"],"junk":"x","__proto__":{"admin":true},"bloods":"nope"}}';
    expect((await call('/api/docs/body', { method: 'PUT', jwt: good, body: raw })).status).toBe(200);
    const b = JSON.parse((await call('/api/docs', { jwt: good })).text).docs.body.data;
    expect(b.junk).toBeUndefined();
    expect(Object.hasOwn(b, '__proto__')).toBe(false);
    expect(b.meas).toEqual([{ d: '2026-11-01', waist: 70, hips: null, chest: null, arm: null, thigh: null }]);
    // Progress photo dates went with the photos (batch F): never kept.
    expect(b.photos).toBeUndefined();
    // Blood results went too (final review S8): never kept.
    expect(b.bloods).toBeUndefined();
  });
  it('holds the storage cap per person', async () => {
    const other = await token({ email: 'sam@example.com' });
    let last = 0;
    for (let y = 2000; y < 2010 && last !== 507; y++)
      for (let m = 1; m <= 12 && last !== 507; m++) {
        last = (
          await call(`/api/docs/m-${y}-${String(m).padStart(2, '0')}`, { method: 'PUT', jwt: other, body: doc({}) })
        ).status;
      }
    expect(last).toBe(507);
    expect((sqlite.prepare("SELECT COUNT(*) c FROM docs WHERE user='sam@example.com'").get() as { c: number }).c).toBe(
      MAX_DOCS,
    );
  }, 30000);
  it('only lets GET and HEAD reach the app files; unknown API paths return 404', async () => {
    expect((await call('/', { method: 'DELETE', jwt: good })).status).toBe(405);
    expect((await call('/api/other', { jwt: good })).status).toBe(404);
  });
  it('caches signing keys instead of fetching them on every request', () => {
    expect(keys.certFetches).toBeLessThanOrEqual(2);
  });
});

describe('versions set by the server', () => {
  const cur = async (): Promise<number> =>
    JSON.parse((await call('/api/docs', { jwt: good })).text).docs['m-2026-11'].t as number;
  it('saves when the change is based on the latest copy, and stamps it with the server clock', async () => {
    const base = await cur(),
      before = Date.now();
    const r = await call(M, {
      method: 'PUT',
      jwt: good,
      body: doc({ '2026-11-20': { brisk: 31 } }, base),
    });
    expect(r.status).toBe(200);
    const t = JSON.parse(r.text).t as number;
    expect(t).toBeGreaterThan(base);
    expect(t).toBeLessThan(before + 60_000); // a phone clock 23 hours fast does not push the version ahead
    expect(await cur()).toBe(t);
  });
  it('refuses a change based on an older copy and sends the latest back, so the app can merge', async () => {
    const latest = await cur();
    const r = await call(M, {
      method: 'PUT',
      jwt: good,
      body: doc({ '2026-11-21': { brisk: 5 } }, latest - 1),
    });
    expect(r.status).toBe(409);
    expect(JSON.parse(r.text).doc.t).toBe(latest);
    expect(
      (await call(M, { method: 'PUT', jwt: good, body: doc({ '2026-11-21': { brisk: 5 } }, latest) })).status,
    ).toBe(200);
  });
});

describe('deleting my data', () => {
  it("needs the same checks as saving, then removes only that person's documents", async () => {
    const sam = await token({ email: 'sam@example.com' });
    expect(
      (await call('/api/docs', { method: 'DELETE', jwt: sam, body: '', headers: { Origin: 'https://evil.example' } }))
        .status,
    ).toBe(403);
    expect(
      (
        await call('/api/docs', {
          method: 'DELETE',
          jwt: sam,
          body: '',
          headers: { 'X-Slancio-Account': 'alex@example.com' },
        })
      ).status,
    ).toBe(403);
    const alex = (sqlite.prepare("SELECT COUNT(*) c FROM docs WHERE user='alex@example.com'").get() as { c: number }).c;
    const r = await call('/api/docs', { method: 'DELETE', jwt: sam, body: '' });
    expect(r.status).toBe(200);
    expect(JSON.parse(r.text).deleted).toBe(MAX_DOCS);
    expect(JSON.parse((await call('/api/docs', { jwt: sam })).text).docs).toEqual({});
    expect((sqlite.prepare("SELECT COUNT(*) c FROM docs WHERE user='alex@example.com'").get() as { c: number }).c).toBe(
      alex,
    );
  });
});

describe('abuse limits and logging', () => {
  it('limits how fast one person can save, per minute', () => {
    const t0 = 1_000_000;
    let refused = 0;
    for (let i = 0; i < 130; i++) if (overLimit('x@example.com', 'write', t0 + i)) refused++;
    expect(refused).toBe(10);
    expect(overLimit('x@example.com', 'write', t0 + 61_000)).toBe(false);
    expect(overLimit('y@example.com', 'write', t0 + 1)).toBe(false);
  });
  it('does not download the signing keys again for a stream of made-up key ids', async () => {
    _resetKeysForTest();
    const start = keys.certFetches;
    await call('/api/docs', { jwt: good });
    for (let i = 0; i < 20; i++)
      expect((await call('/api/docs', { jwt: await token({}, { kid: `made-up-${i}` }) })).status).toBe(403);
    expect(keys.certFetches - start).toBe(1);
  });
  it('logs refusals with a reason but never the email or the data', async () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    await call(M, {
      method: 'PUT',
      jwt: good,
      body: doc({ '2026-11-20': { brisk: 77 } }),
      headers: { Origin: 'https://evil.example' },
    });
    await call('/', {});
    const lines = spy.mock.calls.map((c) => String(c[0]));
    spy.mockRestore();
    expect(lines.length).toBe(2);
    const a = JSON.parse(lines[0] ?? '{}'),
      b = JSON.parse(lines[1] ?? '{}');
    expect(a).toMatchObject({ route: '/api/docs/:name', status: 403, reason: 'cross-site' });
    expect(a.who).toMatch(/^[0-9a-f]{8}$/);
    expect(b).toMatchObject({ route: 'app', status: 403, reason: 'no valid sign-in', who: null });
    expect(lines.join(' ')).not.toMatch(/alex|example\.com|77/);
  });
});
