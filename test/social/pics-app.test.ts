// The phone's side of profile pictures: what a browser's JPEG carries besides the picture is taken out before it is
// sent (pics.ts onlyPicture), so the server's strict check (src/worker/pics.ts) passes and nothing else leaves.
import { describe, expect, it } from 'vitest';
import { onlyPicture } from '../../src/app/lib/pics.ts';
import { checkPic } from '../../src/worker/pics.ts';

const seg = (m: number, body: number[]): number[] => [
  0xff,
  m,
  (body.length + 2) >> 8,
  (body.length + 2) & 255,
  ...body,
];
const ascii = (s: string): number[] => [...s].map((c) => c.charCodeAt(0));
/** A JPEG laid out as Chrome writes one (JFIF, a colour profile, tables, frame, scan), plus EXIF and a comment. */
const browserJpeg = (): Uint8Array =>
  Uint8Array.from([
    0xff,
    0xd8,
    ...seg(0xe0, [...ascii('JFIF'), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]),
    ...seg(0xe2, [...ascii('ICC_PROFILE'), 0, 1, 1, ...Array.from({ length: 400 }, (_, i) => i % 200)]),
    ...seg(0xe1, [...ascii('Exif'), 0, 0, ...ascii('GPS 51.5N 0.1W')]),
    ...seg(0xfe, ascii('taken on a phone')),
    ...seg(0xdb, [0, ...Array.from({ length: 64 }, () => 1)]),
    ...seg(0xc0, [8, 0, 192, 0, 192, 1, 1, 0x11, 0]),
    ...seg(0xc4, [0, ...Array.from({ length: 16 }, () => 0), 0]),
    ...seg(0xda, [1, 1, 0, 0, 63, 0]),
    ...Array.from({ length: 3000 }, (_, i) => (i * 13) % 250),
    0xff,
    0xd9,
  ]);
const has = (b: Uint8Array, s: string): boolean => Buffer.from(b).includes(Buffer.from(s));

describe('a picture as the phone sends it', () => {
  it('keeps the picture and drops the colour profile, EXIF and comments', () => {
    const raw = browserJpeg();
    expect(checkPic(raw)).toBeNull();
    const kept = onlyPicture(raw);
    expect(kept).not.toBeNull();
    for (const s of ['ICC_PROFILE', 'Exif', 'GPS', 'taken on a phone'])
      expect(has(kept as Uint8Array, s), s).toBe(false);
    expect(has(kept as Uint8Array, 'JFIF')).toBe(true);
    expect(checkPic(kept as Uint8Array)).toBe(192);
    // The picture's data is untouched.
    expect(Buffer.from(kept as Uint8Array).subarray(-3002)).toEqual(Buffer.from(raw).subarray(-3002));
  });
  it('keeps one plain JFIF header only: a thumbnail, another kind of header or a second one is left out', () => {
    const raw = browserJpeg();
    const jfif = seg(0xe0, [...ascii('JFIF'), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]);
    const thumb = seg(0xe0, [...ascii('JFIF'), 0, 1, 2, 0, 0, 1, 0, 1, 1, 1, 9, 9, 9]);
    const jfxx = seg(0xe0, [...ascii('JFXX'), 0, 0x10, ...ascii('a small picture')]);
    // A second plain header, then the others, after the first.
    const extra = Uint8Array.from([...raw.subarray(0, 20), ...jfif, ...thumb, ...jfxx, ...raw.subarray(20)]);
    const kept = onlyPicture(extra) as Uint8Array;
    expect(checkPic(kept)).toBe(192);
    expect(has(kept, 'JFXX')).toBe(false);
    expect(Buffer.from(kept).indexOf(Buffer.from('JFIF'))).toBe(Buffer.from(kept).lastIndexOf(Buffer.from('JFIF')));
    // Only a header with a thumbnail: no header at all (which the server takes).
    const only = Uint8Array.from([0xff, 0xd8, ...thumb, ...raw.subarray(20)]);
    const k2 = onlyPicture(only) as Uint8Array;
    expect(has(k2, 'JFIF')).toBe(false);
    expect(checkPic(k2)).toBe(192);
  });
  it('refuses what isn’t a JPEG laid out as expected', () => {
    expect(onlyPicture(Uint8Array.from([0x89, 0x50, 0x4e, 0x47]))).toBeNull();
    expect(onlyPicture(Uint8Array.from([0xff, 0xd8, 0x00, 0x01, 0x02]))).toBeNull();
    expect(onlyPicture(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x40, 1, 2]))).toBeNull();
  });
});
