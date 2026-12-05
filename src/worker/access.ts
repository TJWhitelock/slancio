// Cloudflare Access sign-in check: an RS256 token signed by your team's keys,
// for this app, not expired, and for an email on the allowed list.
export interface AccessEnv {
  TEAM_DOMAIN: string;
  POLICY_AUD: string;
  ALLOWED_EMAILS: string;
}

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;
const CLOCK_SKEW = 60; // seconds
const KEY_TTL = 3_600_000; // 1 hour
const MISS_COOLDOWN = 60_000; // 1 minute

function b64url(s: string): Uint8Array<ArrayBuffer> {
  const b = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b + '==='.slice((b.length + 3) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function parsePart(p: string): unknown {
  return JSON.parse(new TextDecoder().decode(b64url(p)));
}
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

let keyCache: { team: string; at: number; keys: Map<string, CryptoKey> } = { team: '', at: 0, keys: new Map() };

async function signingKey(team: string, kid: string, fetchImpl: Fetch): Promise<CryptoKey | null> {
  const fresh = keyCache.team === team && Date.now() - keyCache.at < KEY_TTL;
  // An unknown key id only triggers a new download if the saved list is over a minute old,
  // so a stream of made-up key ids can't make the Worker download the keys on every request.
  if (fresh && !keyCache.keys.has(kid) && Date.now() - keyCache.at < MISS_COOLDOWN) return null;
  if (!fresh || !keyCache.keys.has(kid)) {
    const res = await fetchImpl(`${team}/cdn-cgi/access/certs`);
    if (!res.ok) throw new Error('certs unavailable');
    const body: unknown = await res.json();
    const keys = new Map<string, CryptoKey>();
    const list = isObj(body) && Array.isArray(body.keys) ? body.keys : [];
    for (const jwk of list) {
      if (
        !isObj(jwk) ||
        jwk.kty !== 'RSA' ||
        typeof jwk.kid !== 'string' ||
        typeof jwk.n !== 'string' ||
        typeof jwk.e !== 'string'
      )
        continue;
      const key = await crypto.subtle.importKey(
        'jwk',
        { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
        { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
        false,
        ['verify'],
      );
      keys.set(jwk.kid, key);
    }
    keyCache = { team, at: Date.now(), keys };
  }
  return keyCache.keys.get(kid) ?? null;
}

export async function verifyAccess(request: Request, env: AccessEnv, fetchImpl: Fetch = fetch): Promise<string | null> {
  const token = request.headers.get('cf-access-jwt-assertion');
  if (!token || token.length > 8192) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [h, p, s] = parts as [string, string, string];
  let header: unknown, payload: unknown, sig: Uint8Array<ArrayBuffer>;
  try {
    header = parsePart(h);
    payload = parsePart(p);
    sig = b64url(s);
  } catch {
    return null;
  }
  if (!isObj(header) || header.alg !== 'RS256' || typeof header.kid !== 'string') return null;
  if (!isObj(payload)) return null;
  const key = await signingKey(env.TEAM_DOMAIN, header.kid, fetchImpl);
  if (!key) return null;
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, sig, new TextEncoder().encode(`${h}.${p}`));
  if (!ok) return null;
  const now = Math.floor(Date.now() / 1000);
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (payload.iss !== env.TEAM_DOMAIN) return null;
  if (!aud.includes(env.POLICY_AUD)) return null;
  if (typeof payload.exp !== 'number' || payload.exp < now - CLOCK_SKEW) return null;
  if (typeof payload.nbf === 'number' && payload.nbf > now + CLOCK_SKEW) return null;
  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  const allowed = String(env.ALLOWED_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  if (!email || !allowed.includes(email)) return null;
  return email;
}

/** Tests only: forget the saved signing keys. */
export const _resetKeysForTest = (): void => {
  keyCache = { team: '', at: 0, keys: new Map() };
};
