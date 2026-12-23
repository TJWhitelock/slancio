// Your Friends profile's parts (moved out of About you, owner, 23 Dec): the photo chosen, drawn on this phone, and the
// username checked as it is typed. Used by the profile sheet Friends opens the first time (sheets/social.tsx).
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { HANDLE_MAX, handleProblem } from '../../shared/social.ts';
import { handleFree } from '../lib/social.ts';

export type Check = 'idle' | 'checking' | 'free' | 'taken';
/** The photo chosen, drawn here (the page may only show pictures from the site itself, so not as an image). */
export function Preview({ file, failed }: { file: Blob; failed: () => void }): ReactNode {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let gone = false;
    void createImageBitmap(file, { imageOrientation: 'from-image' })
      .then((img) => {
        const c = ref.current,
          g = c?.getContext('2d'),
          side = Math.min(img.width, img.height);
        if (!gone && c && g && side) {
          g.imageSmoothingQuality = 'high';
          g.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, c.width, c.height);
        }
        img.close();
      })
      .catch(() => {
        if (!gone) failed();
      });
    return () => {
      gone = true;
    };
  }, [file, failed]);
  return <canvas ref={ref} width={128} height={128} />;
}

/** Whether a handle is free, a moment after typing stops; only the latest answer counts. `follow`: a suggestion that
 *  is taken moves on to the next (robin_kerr2, 3…), at most a few tries. */
export function useHandleCheck(handle: string, on: boolean, follow: boolean, next: (h: string) => void): Check {
  const [check, setCheck] = useState<Check>('idle'),
    seq = useRef(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `follow` is read at the answer, not a reason to check again
  useEffect(() => {
    const n = ++seq.current;
    if (!on || handleProblem(handle)) {
      setCheck('idle');
      return undefined;
    }
    setCheck('checking');
    const t = setTimeout(() => {
      void handleFree(handle).then((r) => {
        if (n !== seq.current) return;
        const m = /^(.*?)(\d?)$/.exec(handle),
          tries = Number(m?.[2] || 1);
        if (r === false && follow && m && tries < 4) {
          next(`${(m[1] ?? '').slice(0, HANDLE_MAX - 1)}${tries + 1}`);
          return;
        }
        setCheck(r === true ? 'free' : r === false ? 'taken' : 'idle');
      });
    }, 500);
    return () => clearTimeout(t);
  }, [handle, on]);
  return check;
}
export const statusOf = (typed: string | null, check: Check): string =>
  typed ??
  (check === 'checking'
    ? 'Checking…'
    : check === 'free'
      ? 'Available'
      : check === 'taken'
        ? 'That username is taken'
        : '');
