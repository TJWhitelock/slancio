// Your profile picture, made on this phone: the photo you choose, cropped to its middle square, made 192 pixels a side,
// and saved again as a JPEG. Saving it again leaves out everything else a photo carries (where and when it was taken,
// the camera), so only the picture goes to the account. The server checks it is just that (src/worker/pics.ts).

/** The side of the picture, in pixels, and the most it may be, in bytes (the server takes up to 24 KB). */
export const PIC_SIDE = 192;
const MAX_BYTES = 22_000;

/** The JPEG with every segment that isn't the picture taken out: browsers add a colour profile (APP2) and may add
 *  others (APP1 to APP15, comments). Of the JFIF headers (APP0), only the first plain one is kept (no thumbnail), as
 *  the server takes no other (src/worker/pics.ts). Null if it isn't a JPEG as expected. */
export function onlyPicture(b: Uint8Array): Uint8Array | null {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  const keep: number[][] = [[0xff, 0xd8]];
  const JFIF = [0x4a, 0x46, 0x49, 0x46, 0];
  let i = 2,
    header = false;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return null;
    const m = b[i + 1] as number,
      len = ((b[i + 2] as number) << 8) | (b[i + 3] as number);
    if (m === 0xda) {
      keep.push([...b.subarray(i)]);
      return Uint8Array.from(keep.flat());
    }
    if (len < 2 || i + 2 + len > b.length) return null;
    const plain =
      m === 0xe0 && len === 16 && JFIF.every((x, k) => b[i + 4 + k] === x) && b[i + 16] === 0 && b[i + 17] === 0;
    if (plain && !header) {
      header = true;
      keep.push([...b.subarray(i, i + 2 + len)]);
    } else if (!((m >= 0xe0 && m <= 0xef) || m === 0xfe)) keep.push([...b.subarray(i, i + 2 + len)]);
    i += 2 + len;
  }
  return null;
}

/** The photo as a picture to send (base64), or null if this browser can't read it. Tries lower qualities until it is
 *  small enough. */
export async function makePic(file: Blob): Promise<string | null> {
  try {
    // Turned the way the photo was taken (phones store that separately), then the middle square.
    const img = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const side = Math.min(img.width, img.height);
    if (!side) return null;
    const c = document.createElement('canvas');
    c.width = c.height = PIC_SIDE;
    const g = c.getContext('2d');
    if (!g) return null;
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, PIC_SIDE, PIC_SIDE);
    img.close();
    for (const q of [0.86, 0.75, 0.6, 0.45]) {
      const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', q));
      if (blob?.type !== 'image/jpeg') return null;
      const bytes = onlyPicture(new Uint8Array(await blob.arrayBuffer()));
      if (!bytes) return null;
      if (bytes.length <= MAX_BYTES) {
        let s = '';
        for (const b of bytes) s += String.fromCharCode(b);
        return btoa(s);
      }
    }
    return null;
  } catch {
    return null;
  }
}
