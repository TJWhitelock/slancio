// Security A-10 (28 Dec audit): reminders are one job shared by everyone, run every minute. Each phone's part ran six
// at a time under Promise.all, and the one database write it didn't catch (forgetting a phone whose subscription has
// gone) ended the whole run, so the phones after it got nothing that minute. Now each phone's part is on its own: a
// failure is counted and logged (its type only) and the run goes on. Made-up people only.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../../src/worker/api.ts';
import { ensurePushTable, runReminders, toB64u } from '../../src/worker/push.ts';
import { db, env, setUpServerTests, sqlite } from '../harness.ts';

setUpServerTests();
const FCM = 'https://fcm.googleapis.com/fcm/send/';
const b = (x: ArrayBuffer) => new Uint8Array(x);
let p256dh = '',
  auth = '';
const vapid: Record<string, string> = {};

beforeAll(async () => {
  const site = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  vapid.VAPID_PUBLIC = toB64u(b(await crypto.subtle.exportKey('raw', site.publicKey)));
  vapid.VAPID_PRIVATE = (await crypto.subtle.exportKey('jwk', site.privateKey)).d ?? '';
  vapid.VAPID_SUBJECT = 'https://slancio.example.workers.dev';
  const ua = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
    'deriveBits',
  ])) as CryptoKeyPair;
  p256dh = toB64u(b(await crypto.subtle.exportKey('raw', ua.publicKey)));
  auth = toB64u(crypto.getRandomValues(new Uint8Array(16)));
  await ensurePushTable(db);
});
beforeEach(() => {
  for (const t of ['push', 'remind', 'remind_stamp', 'sent']) sqlite.exec(`DELETE FROM ${t}`);
});

/** A phone with the morning reminder at 07:30, London time. */
const phone = (id: string, user: string) =>
  sqlite
    .prepare(
      // Saved just before the run, as a phone in use is (the morning reminder stops after 7 days with the app not opened).
      `INSERT INTO push (endpoint, user, p256dh, auth, tz, morning, evening, t) VALUES (?, ?, ?, ?, 'Europe/London', '07:30', NULL, ${Date.parse('2026-12-08T07:00:00Z')})`,
    )
    .run(FCM + id, user, p256dh, auth);
/** The test database, but forgetting a phone fails, as a D1 error would. */
const failingDelete: Db = {
  prepare(sql) {
    const p = db.prepare(sql);
    if (!sql.startsWith('DELETE FROM push WHERE endpoint')) return p;
    return {
      bind: (...a: unknown[]) => ({
        ...p.bind(...a),
        run: () => Promise.reject(new TypeError('D1 failed')),
      }),
    };
  },
  batch: (l) => db.batch(l),
};

describe('one phone’s failure doesn’t stop the others’ reminders', () => {
  it('a gone phone whose row can’t be deleted, then six more phones: all six get their reminder', async () => {
    phone('gone', 'kim@example.com');
    for (let i = 0; i < 6; i++) phone(`ok${i}`, `p${i}@example.com`);
    const reached: string[] = [];
    const fetchFn = (async (u: string | URL | Request) => {
      const url = String(u);
      reached.push(url);
      return new Response(null, { status: url.endsWith('gone') ? 410 : 201 });
    }) as typeof fetch;
    const spy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const n = await runReminders({ ...env, ...vapid, DB: failingDelete }, new Date('2026-12-08T07:31:00Z'), fetchFn);
    const lines = spy.mock.calls.map((c) => String(c[0]));
    spy.mockRestore();
    expect(reached.length).toBe(7);
    expect(n).toEqual({ sent: 6, gone: 1, failed: 1 });
    // The failure is logged by its type only: nothing about the phone or the person.
    expect(lines.some((l) => l.includes('"error":"TypeError"'))).toBe(true);
    expect(lines.join(' ')).not.toMatch(/kim|example\.com|fcm/);
  });
});
