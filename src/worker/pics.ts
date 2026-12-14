// Profile pictures (approved 13 Dec): anyone who may see your profile sees your picture.
//   PUT    /api/social/pic           { img }  your picture: a small square JPEG, as base64
//   DELETE /api/social/pic           {}       takes it away
//   GET    /api/social/pic/:handle            the picture of someone you may see (or your own), as image/jpeg
// Your phone makes the picture: cropped square, made small, and saved again as a JPEG, which leaves out everything a
// photo carries besides the picture (where and when it was taken, the camera). The server keeps it only if it is just
// that: a JPEG of the kind a browser's canvas makes, square, 96 to 256 pixels a side, at most MAX_PIC_BYTES, with at
// most one plain JFIF header (no thumbnail), one frame, no metadata or comment segments, and no other markers within
// the picture's data (it reads the file's markers; it never decodes the picture, so what the data itself holds is
// not checked: only the person's own app writes it, and it is only ever served as an image). Its version is random, so the
// address says nothing about when it was set; an address with an old version is not found. It is given back with the site's
// security headers (nothing can run it as a page) to exactly the people who may see the profile (social.ts visible):
// never to someone blocked either way, never while the profile is paused by a delete, and it goes when the profile
// goes (socialdb.ts). Keyed by the person, so it stays when they change their handle.
import { type ApiResult, checkWrite, type Db, isJsonType, overLimit, readBody, refuse } from './api.ts';
import { json, withHeaders } from './headers.ts';

/** The most a picture may be, in bytes. A 192-pixel square phone JPEG is about 10 KB. */
export const MAX_PIC_BYTES = 24_000;
const MIN_PIC_BYTES = 300;
/** Base64 of the largest picture, plus room for the JSON around it. */
const MAX_BODY = Math.ceil(MAX_PIC_BYTES / 3) * 4 + 256;
const SIDE = { min: 96, max: 256 };

/** The JFIF header a canvas writes, after its length: "JFIF\0", version, units, densities, and a 0-by-0 thumbnail. */
const JFIF_LEN = 16;
function plainJfif(b: Uint8Array, i: number, len: number): boolean {
  const id = [0x4a, 0x46, 0x49, 0x46, 0];
  return len === JFIF_LEN && id.every((x, k) => b[i + 4 + k] === x) && b[i + 16] === 0 && b[i + 17] === 0;
}
/** The picture's data from `i` (just after a scan's header) to the end: only the picture. A 0xFF in it is written
 *  FF 00; restarts (FF D0 to D7) and fill bytes may come between; a progressive JPEG's later tables and scans are
 *  segments within it. The end (FF D9) only as the last two bytes. */
function onlyData(b: Uint8Array, i: number): boolean {
  const last = b.length - 2;
  while (i < last) {
    if (b[i] !== 0xff) {
      i++;
      continue;
    }
    const m = b[i + 1] as number;
    if (m === 0x00 || (m >= 0xd0 && m <= 0xd7)) i += 2;
    else if (m === 0xff) i++;
    else if (m === 0xc4 || m === 0xda || m === 0xdb || m === 0xdd) {
      if (i + 4 > last) return false;
      const len = ((b[i + 2] as number) << 8) | (b[i + 3] as number);
      if (len < 2 || i + 2 + len > last || (m === 0xdd && len !== 4)) return false;
      i += 2 + len;
    } else return false;
  }
  return i === last;
}

/** The picture's side in pixels if it is a JPEG of the kind kept here; otherwise null. */
export function checkPic(b: Uint8Array): number | null {
  if (b.length < MIN_PIC_BYTES || b.length > MAX_PIC_BYTES) return null;
  if (b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff || b[b.length - 2] !== 0xff || b[b.length - 1] !== 0xd9)
    return null;
  let i = 2,
    side: number | null = null,
    headers = 0;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return null;
    const m = b[i + 1] as number;
    if (m === 0xff) {
      i++; // fill byte
      continue;
    }
    const len = ((b[i + 2] as number) << 8) | (b[i + 3] as number);
    if (len < 2 || i + 2 + len > b.length) return null;
    // Metadata and comments (EXIF, XMP, ICC and the like are APP1 to APP15; COM is a comment): never kept.
    if ((m >= 0xe1 && m <= 0xef) || m === 0xfe) return null;
    // At most one JFIF header, as a canvas writes it (a thumbnail or anything else in it: never kept).
    if (m === 0xe0 && (++headers > 1 || !plainJfif(b, i, len))) return null;
    // A restart interval is two bytes.
    if (m === 0xdd && len !== 4) return null;
    // The frame (only one): baseline or progressive, 8 bits, its height and width.
    if (m === 0xc0 || m === 0xc2) {
      if (side !== null || b[i + 4] !== 8 || len < 8) return null;
      const h = ((b[i + 5] as number) << 8) | (b[i + 6] as number),
        w = ((b[i + 7] as number) << 8) | (b[i + 8] as number);
      if (w !== h || w < SIDE.min || w > SIDE.max) return null;
      side = w;
    } else if (m >= 0xc1 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return null;
    // The scan: the picture's data follows, up to the end marker (already checked), and nothing else.
    if (m === 0xda) return side !== null && onlyData(b, i + 2 + len) ? side : null;
    // Anything else before the scan must be a segment JPEGs from phones carry.
    if (!(m === 0xe0 || m === 0xdb || m === 0xc4 || m === 0xdd || m === 0xc0 || m === 0xc2)) return null;
    i += 2 + len;
  }
  return null;
}

/** Base64 (either alphabet) to bytes, or null if it isn't base64. */
function fromB64(s: unknown): Uint8Array | null {
  if (typeof s !== 'string' || s.length > MAX_BODY || !/^[A-Za-z0-9+/_-]+={0,2}$/.test(s)) return null;
  try {
    const t = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
    return Uint8Array.from(t, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

/** PUT or DELETE /api/social/pic, once social.ts has found the profile shown (`shown`). */
export async function changePic(
  request: Request,
  db: Db,
  url: URL,
  user: string,
  shown: (db: Db, user: string) => Promise<boolean>,
): Promise<ApiResult> {
  const bad = checkWrite(request, url, user);
  if (bad) return bad;
  if (!isJsonType(request.headers.get('Content-Type'))) return refuse(415, 'json only', 'not json');
  if (overLimit(user, 'write')) return refuse(429, 'too many requests', 'rate limit');
  const b = await readBody(request, MAX_BODY);
  if (b.tooBig) return refuse(413, 'too large', 'too large');
  const v = b.value as { img?: unknown } | null;
  if (!v || typeof v !== 'object' || Array.isArray(v)) return refuse(400, 'bad request', 'bad pic body');
  if (request.method === 'DELETE') {
    await db.prepare('DELETE FROM pics WHERE user = ?').bind(user).run();
    return { res: json(200, { ok: true }) };
  }
  const img = fromB64(v.img);
  if (!img || checkPic(img) === null) return refuse(400, 'bad picture', 'bad pic');
  if (!(await shown(db, user))) return refuse(409, 'no profile', 'no social profile');
  // Only while the profile is shown: a delete landing meanwhile leaves no new picture behind (and the phone is told).
  const r = (await db
    .prepare(
      `INSERT INTO pics (user, img, v) SELECT ?, ?, ? WHERE EXISTS (SELECT 1 FROM profiles WHERE user = ? AND until IS NULL)
       ON CONFLICT(user) DO UPDATE SET img = excluded.img, v = excluded.v`,
    )
    .bind(user, btoa(String.fromCharCode(...img)), picVersion(), user)
    .run()) as { meta?: { changes?: number } } | null;
  if (!r?.meta?.changes) return refuse(409, 'no profile', 'profile hidden meanwhile');
  return { res: json(200, { ok: true }) };
}
/** A new picture's version: random (1 to 2^48), so it says nothing about when the picture was set. */
function picVersion(): number {
  const b = crypto.getRandomValues(new Uint8Array(6));
  return 1 + b.reduce((n, x) => n * 256 + x, 0);
}

/** GET /api/social/pic/:handle: `who` is the person, once social.ts has checked you may see them (or it is you).
 *  `v`, when the address has one, must be the picture's version: a list loaded before a handle changed hands never
 *  shows the new owner's face. Null when there is no picture to give (social.ts answers "not found"). */
export async function servePic(db: Db, who: string, v: string | null): Promise<ApiResult | null> {
  const row = await db.prepare('SELECT img, v FROM pics WHERE user = ?').bind(who).first<{ img: string; v: number }>();
  if (!row || (v !== null && v !== String(row.v))) return null;
  const bytes = Uint8Array.from(atob(row.img), (c) => c.charCodeAt(0));
  const res = withHeaders(new Response(bytes, { status: 200, headers: { 'Content-Type': 'image/jpeg' } }));
  // A few minutes in this browser only: the address names the picture's version, and a block takes effect soon.
  res.headers.set('Cache-Control', 'private, max-age=300');
  return { res };
}
