// Reminders by web push. Everything here uses the platform's own WebCrypto, so there is nothing extra to trust.
// - Which push services a phone's subscription may point at (the Worker never sends anywhere else).
// - When a reminder is due, in the phone's own time zone.
// - Signing (VAPID, RFC 8292) and encrypting (aes128gcm, RFC 8291) a push. The message itself only says which
//   reminder it is, so nothing from anyone's data goes through Apple's, Google's or anyone else's push servers.
import type { Db } from './api.ts';

export type Kind = 'm' | 'e' | 't';
/** Bytes in a plain ArrayBuffer, as WebCrypto wants them. */
type Bytes = Uint8Array<ArrayBuffer>;

export interface PushEnv {
  VAPID_PUBLIC?: string;
  VAPID_PRIVATE?: string;
  VAPID_SUBJECT?: string;
}

const B64U = /^[A-Za-z0-9_-]+$/;
export const fromB64u = (s: string): Bytes => {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
};
export const toB64u = (b: Bytes): string =>
  btoa(String.fromCharCode(...b))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
/** True if a phone's public key is a real point on the P-256 curve. */
export async function isPhoneKey(p256dh: unknown): Promise<boolean> {
  if (!isB64u(p256dh, 65)) return false;
  try {
    await crypto.subtle.importKey('raw', fromB64u(p256dh), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    return true;
  } catch {
    return false;
  }
}
/** A base64url string that decodes to exactly `bytes` bytes. */
export const isB64u = (s: unknown, bytes: number): s is string => {
  if (typeof s !== 'string' || !B64U.test(s) || s.length > 200) return false;
  try {
    return fromB64u(s).length === bytes;
  } catch {
    return false;
  }
};

/** The push services browsers use. A subscription pointing anywhere else is refused, so the Worker can't be made
 *  to send requests to other addresses. */
const PUSH_HOST = [
  /^fcm\.googleapis\.com$/,
  /^android\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /^[a-z0-9-]+\.push\.services\.mozilla\.com$/,
  /^web\.push\.apple\.com$/,
  /^[a-z0-9-]+\.notify\.windows\.com$/,
];
export const MAX_ENDPOINT = 1000;
export function isPushEndpoint(u: unknown): u is string {
  if (typeof u !== 'string' || u.length > MAX_ENDPOINT) return false;
  let url: URL;
  try {
    url = new URL(u);
  } catch {
    return false;
  }
  return (
    url.protocol === 'https:' &&
    !url.port &&
    !url.username &&
    !url.password &&
    url.href === u &&
    PUSH_HOST.some((r) => r.test(url.hostname))
  );
}

export const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
/** A time zone the platform knows, such as Europe/London. */
export function isTz(tz: unknown): tz is string {
  if (typeof tz !== 'string' || tz.length > 64 || !/^[A-Za-z0-9_+\-/]+$/.test(tz)) return false;
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Today's date and the minutes since midnight, in a time zone. */
export function localNow(now: Date, tz: string): { date: string; mins: number } {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(now)
      .map((x) => [x.type, x.value]),
  );
  return { date: `${p.year}-${p.month}-${p.day}`, mins: Number(p.hour) * 60 + Number(p.minute) };
}

export interface Sub {
  user: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  tz: string;
  morning: string | null;
  evening: string | null;
  m_sent: string | null;
  e_sent: string | null;
}

/** How late a reminder may still go out (the check runs every 15 minutes, and can itself run late). */
export const LATE_MINS = 60;
/** The reminders due now: their time has passed today, by less than an hour, and they have not been sent today. */
export function due(s: Sub, now: Date): ('m' | 'e')[] {
  const { date, mins } = localNow(now, s.tz),
    out: ('m' | 'e')[] = [];
  for (const [k, at, sent] of [
    ['m', s.morning, s.m_sent],
    ['e', s.evening, s.e_sent],
  ] as const) {
    if (!at || !TIME.test(at) || sent === date) continue;
    const [h, m] = at.split(':').map(Number),
      t = (h ?? 0) * 60 + (m ?? 0);
    if (mins >= t && mins < t + LATE_MINS) out.push(k);
  }
  return out;
}

/** The site's signing key, made from its reminder keys, or null if they are missing or don't belong together. */
const keyCache = new Map<string, Promise<CryptoKey | null>>();
function siteKey(env: PushEnv): Promise<CryptoKey | null> {
  if (!isB64u(env.VAPID_PUBLIC, 65) || !isB64u(env.VAPID_PRIVATE, 32)) return Promise.resolve(null);
  const id = `${env.VAPID_PUBLIC}.${env.VAPID_PRIVATE}`;
  let k = keyCache.get(id);
  if (!k) {
    const pub = fromB64u(env.VAPID_PUBLIC);
    const jwk = { kty: 'EC', crv: 'P-256', x: toB64u(pub.slice(1, 33)), y: toB64u(pub.slice(33, 65)) };
    k = (async () => {
      try {
        const key = await crypto.subtle.importKey(
          'jwk',
          { ...jwk, d: env.VAPID_PRIVATE },
          { name: 'ECDSA', namedCurve: 'P-256' },
          false,
          ['sign'],
        );
        // Importing alone doesn't prove the halves match, so sign and check with the public half.
        const pubKey = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, [
          'verify',
        ]);
        const probe = utf8('slancio'),
          alg = { name: 'ECDSA', hash: 'SHA-256' };
        return (await crypto.subtle.verify(alg, pubKey, await crypto.subtle.sign(alg, key, probe), probe)) ? key : null;
      } catch {
        return null;
      }
    })();
    keyCache.set(id, k);
  }
  return k;
}
/** True when this site has working reminder keys: both halves, belonging together, and a contact address. */
export const vapidReady = async (env: PushEnv): Promise<boolean> =>
  /^(https:\/\/|mailto:)\S+$/.test(env.VAPID_SUBJECT ?? '') && (await siteKey(env)) !== null;

const enc = new TextEncoder();
const utf8 = (t: string): Bytes => new Uint8Array(enc.encode(t));

/** The Authorization header for one push service: a short-lived token signed with the site's private key. */
export async function vapidAuth(endpoint: string, env: PushEnv, now = Date.now()): Promise<string> {
  const key = await siteKey(env);
  if (!key) throw new Error('reminder keys not set up');
  const h = toB64u(utf8(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const c = toB64u(
    utf8(
      JSON.stringify({
        aud: new URL(endpoint).origin,
        exp: Math.floor(now / 1000) + 12 * 3600,
        sub: env.VAPID_SUBJECT,
      }),
    ),
  );
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, utf8(`${h}.${c}`)));
  return `vapid t=${h}.${c}.${toB64u(sig)}, k=${env.VAPID_PUBLIC}`;
}

const cat = (...a: Bytes[]): Bytes => {
  const out = new Uint8Array(a.reduce((n, x) => n + x.length, 0));
  let at = 0;
  for (const x of a) {
    out.set(x, at);
    at += x.length;
  }
  return out;
};
const hkdf = async (salt: Bytes, ikm: Bytes, info: Bytes, bytes: number): Promise<Bytes> =>
  new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'HKDF', hash: 'SHA-256', salt, info },
      await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']),
      bytes * 8,
    ),
  );

/** Encrypts a message for one phone (RFC 8291, aes128gcm, one record). Only that phone can read it. */
export async function encrypt(
  message: Bytes,
  p256dh: string,
  auth: string,
  salt: Bytes = crypto.getRandomValues(new Uint8Array(16)),
  serverKeys?: CryptoKeyPair, // only for checking against the RFC's worked example
): Promise<Bytes> {
  const ua = fromB64u(p256dh),
    secret = fromB64u(auth);
  const mine =
    serverKeys ??
    ((await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair);
  const asPub = new Uint8Array((await crypto.subtle.exportKey('raw', mine.publicKey)) as ArrayBuffer);
  const theirs = await crypto.subtle.importKey('raw', ua, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(
    await crypto.subtle.deriveBits(
      // The standard name is `public`; the Workers type definitions spell it `$public`.
      { name: 'ECDH', public: theirs } as unknown as Parameters<typeof crypto.subtle.deriveBits>[0],
      mine.privateKey,
      256,
    ),
  );
  const ikm = await hkdf(secret, shared, cat(utf8('WebPush: info\0'), ua, asPub), 32);
  const cek = await hkdf(salt, ikm, utf8('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, utf8('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const body = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, cat(message, new Uint8Array([2]))),
  );
  const rs = new Uint8Array([0, 0, 16, 0]); // record size 4096
  return cat(salt, rs, new Uint8Array([asPub.length]), asPub, body);
}

/** Sends one reminder to one phone. Returns the push service's status (0 if it couldn't be reached). */
export async function sendPush(
  s: Pick<Sub, 'endpoint' | 'p256dh' | 'auth'>,
  kind: Kind,
  env: PushEnv,
  fetchFn: typeof fetch = fetch,
): Promise<number> {
  if (!isPushEndpoint(s.endpoint)) return 0;
  try {
    const body = await encrypt(utf8(JSON.stringify({ k: kind })), s.p256dh, s.auth);
    const r = await fetchFn(s.endpoint, {
      method: 'POST',
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
      headers: {
        Authorization: await vapidAuth(s.endpoint, env),
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: String(LATE_MINS * 60),
        Urgency: 'normal',
      },
      body,
    });
    return r.status;
  } catch {
    return 0;
  }
}

/** The reminders table. Deploys don't run schema.sql, so the Worker makes it on first use (once per instance). */
let ready = false;
export async function ensurePushTable(db: Db): Promise<void> {
  if (ready) return;
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS push (
        endpoint TEXT PRIMARY KEY,
        user     TEXT NOT NULL,
        p256dh   TEXT NOT NULL,
        auth     TEXT NOT NULL,
        tz       TEXT NOT NULL,
        morning  TEXT,
        evening  TEXT,
        m_sent   TEXT,
        e_sent   TEXT,
        t        INTEGER NOT NULL
      )`,
    )
    .bind()
    .run();
  await db.prepare('CREATE INDEX IF NOT EXISTS push_user ON push (user)').bind().run();
  ready = true;
}
export const _resetPushTableForTest = (): void => {
  ready = false;
};

/** The scheduled run: sends what is due, forgets phones whose subscription has gone, and logs one line of counts. */
export async function runReminders(
  env: PushEnv & { DB?: Db },
  now = new Date(),
  fetchFn: typeof fetch = fetch,
): Promise<{ sent: number; gone: number; failed: number }> {
  const n = { sent: 0, gone: 0, failed: 0 },
    codes: Record<string, number> = {};
  if (!env.DB || !(await vapidReady(env))) return n;
  const db = env.DB;
  await ensurePushTable(db);
  const { results } = await db.prepare('SELECT * FROM push').bind().all<Sub>();
  const jobs: (() => Promise<void>)[] = [];
  for (const s of results) {
    if (!isTz(s.tz)) continue;
    for (const k of due(s, now))
      jobs.push(async () => {
        const col = k === 'm' ? 'm_sent' : 'e_sent',
          date = localNow(now, s.tz).date;
        // Claim today's reminder first, so two overlapping runs can never both send it.
        const claimed = await db
          .prepare(
            `UPDATE push SET ${col} = ? WHERE endpoint = ? AND (${col} IS NULL OR ${col} <> ?) RETURNING endpoint`,
          )
          .bind(date, s.endpoint, date)
          .first();
        if (!claimed) return;
        const status = await sendPush(s, k, env, fetchFn);
        if (status >= 200 && status < 300) n.sent++;
        else if (status === 404 || status === 410) {
          n.gone++;
          await db.prepare('DELETE FROM push WHERE endpoint = ?').bind(s.endpoint).run();
        } else {
          // Not delivered: give it back, so the next run can try again while it is still within the hour.
          n.failed++;
          codes[status] = (codes[status] ?? 0) + 1;
          await db
            .prepare(`UPDATE push SET ${col} = ? WHERE endpoint = ?`)
            .bind(k === 'm' ? s.m_sent : s.e_sent, s.endpoint)
            .run();
        }
      });
  }
  // A few at a time, so a slow push service can't hold everything up.
  for (let i = 0; i < jobs.length; i += 6) await Promise.all(jobs.slice(i, i + 6).map((j) => j()));
  // Counts and push service status codes only: nothing about anyone.
  if (jobs.length) console.log(JSON.stringify({ at: 'slancio', job: 'reminders', ...n, codes }));
  return n;
}
