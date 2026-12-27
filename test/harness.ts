// Shared set-up for the server tests: a throwaway database, a fake Cloudflare Access key, and a way to call the Worker.
import { beforeAll, beforeEach } from 'vitest';
import worker, { type Env } from '../src/worker/index.ts';
import { _resetLimitsForTest } from '../src/worker/api.ts';
import { fakeD1 } from './d1.ts';

export const TEAM = 'https://testteam.cloudflareaccess.com';
export const AUD = 'a'.repeat(64);
export const HOST = 'https://slancio.example.workers.dev';
export const { db, sqlite } = fakeD1();
const ASSETS = {
  fetch: async (r: Request) =>
    new Response(new URL(r.url).pathname === '/' ? '<html>app</html>' : 'js', {
      headers: { 'Content-Type': 'text/html' },
    }),
};
export const env: Env = {
  TEAM_DOMAIN: TEAM,
  POLICY_AUD: AUD,
  ALLOWED_EMAILS: 'Alex@Example.com, sam@example.com, kim@example.com, jo@example.com',
  DB: db,
  ASSETS,
};

const gen = () =>
  crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify'],
  ) as Promise<CryptoKeyPair>;
/** The real signing key, an attacker's key, and how many times the Worker has fetched the public keys. */
export const keys = {
  real: undefined as unknown as CryptoKeyPair,
  evil: undefined as unknown as CryptoKeyPair,
  certFetches: 0,
};
const b64u = (b: string | Uint8Array) => Buffer.from(b).toString('base64url');

/** A Cloudflare Access sign-in token for alex@example.com, with any claim or header changed. Pass undefined to drop a claim. */
export async function token(
  claims: Record<string, unknown> = {},
  opts: { alg?: string; kid?: string; key?: CryptoKeyPair; sig?: string } = {},
) {
  const now = Math.floor(Date.now() / 1000);
  const h = b64u(JSON.stringify({ alg: opts.alg ?? 'RS256', kid: opts.kid ?? 'k1', typ: 'JWT' }));
  const p = b64u(
    JSON.stringify({ iss: TEAM, aud: [AUD], email: 'alex@example.com', iat: now, exp: now + 3600, ...claims }),
  );
  const sig = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    (opts.key ?? keys.real).privateKey,
    new TextEncoder().encode(`${h}.${p}`),
  );
  return `${h}.${p}.${opts.sig ?? b64u(new Uint8Array(sig))}`;
}

/** Calls the Worker. A request with a body gets the headers the app sends unless the test sets its own (set one to '' to leave it out). */
export async function call(
  path: string,
  o: { method?: string; jwt?: string; body?: BodyInit; headers?: Record<string, string> } = {},
) {
  const h = new Headers(o.headers);
  if (o.jwt) h.set('cf-access-jwt-assertion', o.jwt);
  if (o.body !== undefined) {
    if (!h.has('Content-Type')) h.set('Content-Type', 'application/json');
    if (!h.has('Origin')) h.set('Origin', HOST);
    if (!h.has('X-Slancio-Account') && o.jwt)
      h.set(
        'X-Slancio-Account',
        JSON.parse(Buffer.from(o.jwt.split('.')[1] ?? '', 'base64url').toString() || '{}').email ?? '',
      );
  }
  // A header set to '' in the test means "leave this header out".
  for (const [k, v] of [...h]) if (v === '') h.delete(k);
  const res = await worker.fetch(
    new Request(HOST + path, {
      method: o.method ?? 'GET',
      headers: h,
      body: o.body ?? null,
      duplex: 'half',
    } as RequestInit),
    env,
  );
  return { status: res.status, headers: res.headers, text: await res.text() };
}
/** A save's body: the data, and the saved version it was made on (0: none yet). */
export const doc = (data: unknown = { '2026-11-20': { brisk: 30 } }, base = 0) => JSON.stringify({ data, base });
export const M = '/api/docs/m-2026-11';

/** Call once at the top of a test file. */
export function setUpServerTests(): void {
  beforeEach(() => _resetLimitsForTest());
  beforeAll(async () => {
    keys.real = await gen();
    keys.evil = await gen();
    const jwk = await crypto.subtle.exportKey('jwk', keys.real.publicKey);
    globalThis.fetch = (async (u: string) => {
      if (u === `${TEAM}/cdn-cgi/access/certs`) {
        keys.certFetches++;
        return Response.json({ keys: [{ ...jwk, kid: 'k1', alg: 'RS256' }] });
      }
      throw new Error(`unexpected fetch ${u}`);
    }) as typeof fetch;
  });
}
