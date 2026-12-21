// Try Slancio on your own computer: `npm run local`, then open http://127.0.0.1:8787
// This stands in for Cloudflare. It signs every request in as a test person and runs the real server code
// against a throwaway database in memory. Only your own computer can reach it. Nothing is kept when it stops.
import http from 'node:http';
import { gzipSync } from 'node:zlib';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import worker from '../src/worker/index.ts';
import { fakeD1 } from '../test/d1.ts';

const TEAM = 'https://local-test.cloudflareaccess.com',
  AUD = 'a'.repeat(64);
const PORT = Number(process.argv[2] ?? 8787);
const DIST = new URL('../dist/', import.meta.url).pathname;
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain',
};
const { db, sqlite } = fakeD1();
const ASSETS = {
  async fetch(req: Request): Promise<Response> {
    const p = normalize(decodeURIComponent(new URL(req.url).pathname)).replace(/^(\.\.[/\\])+/, '');
    const file = join(DIST, p === '/' ? 'index.html' : p);
    if (!file.startsWith(DIST)) return new Response('Not found', { status: 404 });
    try {
      return new Response(await readFile(file), {
        headers: { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' },
      });
    } catch {
      return new Response(await readFile(join(DIST, 'index.html')), {
        headers: { 'Content-Type': TYPES['.html'] as string },
      });
    }
  },
};

const kp = (await crypto.subtle.generateKey(
  { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
  true,
  ['sign', 'verify'],
)) as CryptoKeyPair;
const jwk = await crypto.subtle.exportKey('jwk', kp.publicKey);
const realFetch = globalThis.fetch;
globalThis.fetch = (async (u: string | URL | Request, o?: RequestInit) =>
  String(u) === `${TEAM}/cdn-cgi/access/certs`
    ? Response.json({ keys: [{ ...jwk, kid: 'k1' }] })
    : realFetch(u, o)) as typeof fetch;
const b64 = (x: string | Uint8Array) => Buffer.from(x).toString('base64url');
// Throwaway reminder keys, made fresh each time this runs, so the Reminders page works here. Pushes from here go
// nowhere useful: the push services need a real site.
const vapid = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
  'sign',
])) as CryptoKeyPair;
const VAPID = {
  VAPID_PUBLIC: b64(new Uint8Array(await crypto.subtle.exportKey('raw', vapid.publicKey))),
  VAPID_PRIVATE: (await crypto.subtle.exportKey('jwk', vapid.privateKey)).d ?? '',
  VAPID_SUBJECT: 'https://localhost.example',
};
async function jwt(email: string): Promise<string> {
  const n = Math.floor(Date.now() / 1000),
    h = b64(JSON.stringify({ alg: 'RS256', kid: 'k1' })),
    p = b64(JSON.stringify({ iss: TEAM, aud: [AUD], email, exp: n + 3600 }));
  return (
    h +
    '.' +
    p +
    '.' +
    b64(
      new Uint8Array(
        await crypto.subtle.sign('RSASSA-PKCS1-v1_5', kp.privateKey, new TextEncoder().encode(`${h}.${p}`)),
      ),
    )
  );
}

let user = process.env.SLANCIO_USER ?? 'you@example.com';
let mode: 'ok' | 'down' | 'expired' = 'ok';
const testHooks = process.env.SLANCIO_TEST === '1';
/** Who the worker lets in. In test mode, the made-up person a test signs in as (letters@example.com, by cookie) is let
 *  in too, so a new test needs no edit to one long shared list, which clashed between every PR (owner, 18 Dec). Only
 *  this local server does it: the real worker's list is unchanged. */
const allowedFor = (asked: string | undefined): string => {
  const base = process.env.SLANCIO_ALLOWED ?? 'you@example.com,friend@example.com';
  return testHooks && asked && !base.split(',').includes(asked) ? `${base},${asked}` : base;
};

http
  .createServer(async (req, res) => {
    const url = req.url ?? '/';
    if (testHooks && url.startsWith('/__')) {
      let s = '';
      for await (const c of req) s += c;
      if (url === '/__mode') mode = s as typeof mode;
      if (url === '/__user') user = s;
      // Stands in for Cloudflare's D1 query API (POST .../d1/database/<id>/query), so the e2e tests load recipes through
      // the real import script (scripts/recipe-import.ts) into this throwaway database.
      if (url === '/__d1') {
        res.setHeader('Content-Type', 'application/json');
        try {
          const { sql } = JSON.parse(s) as { sql: string };
          res.end(JSON.stringify({ success: true, errors: [], result: [{ results: sqlite.prepare(sql).all() }] }));
        } catch (e) {
          res.end(
            JSON.stringify({
              success: false,
              errors: [{ code: 7500, message: e instanceof Error ? e.message : 'the statement failed' }],
              result: [],
            }),
          );
        }
        return;
      }
      if (url === '/__db') {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(sqlite.prepare('SELECT user, name, t FROM docs ORDER BY user, name').all()));
        return;
      }
      res.end('ok');
      return;
    }
    if (url === '/cdn-cgi/access/logout') {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('Signed out (local test).');
      return;
    }
    if (mode === 'down' && url.startsWith('/api/')) {
      req.socket.destroy();
      return;
    }
    if (mode === 'expired') {
      res.writeHead(302, { Location: `${TEAM}/cdn-cgi/access/login` });
      res.end();
      return;
    }
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const h = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') h.set(k, v);
    // In test mode a browser can pick who it is signed in as, so two people can be tested side by side.
    const asked = testHooks
      ? /(?:^|;\s*)testuser=([a-z]+@example\.com)/.exec(req.headers.cookie ?? '')?.[1]
      : undefined;
    h.set('cf-access-jwt-assertion', await jwt(asked ?? user));
    const method = req.method ?? 'GET';
    const r = await worker.fetch(
      new Request(`http://127.0.0.1:${PORT}${url}`, {
        method,
        headers: h,
        body: ['GET', 'HEAD'].includes(method) ? null : Buffer.concat(chunks),
      }),
      {
        TEAM_DOMAIN: TEAM,
        POLICY_AUD: AUD,
        ALLOWED_EMAILS: allowedFor(asked),
        DB: db,
        ASSETS,
        ...VAPID,
      },
    );
    const headers = Object.fromEntries(r.headers);
    delete headers['strict-transport-security']; // plain http on your own computer
    let out = Buffer.from(await r.arrayBuffer());
    // Compress like Cloudflare does, so speed tests here are realistic.
    if (
      /gzip/.test(req.headers['accept-encoding'] ?? '') &&
      /text|javascript|json|svg|manifest/.test(headers['content-type'] ?? '')
    ) {
      out = gzipSync(out);
      headers['content-encoding'] = 'gzip';
      headers.vary = 'Accept-Encoding';
    }
    delete headers['content-length'];
    res.writeHead(r.status, headers);
    res.end(out);
  })
  .listen(PORT, '127.0.0.1', () =>
    console.log(`Slancio running at http://127.0.0.1:${PORT} (signed in as ${user}). Press Ctrl+C to stop.`),
  );
