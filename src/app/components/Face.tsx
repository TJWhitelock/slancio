// A person's circle: their profile picture when they have one, otherwise the first letter of their name. Read as
// nothing by screen readers (the name is always written next to it). A picture that can't be loaded (a block since,
// or no signal) leaves the letter showing.
import { type ReactNode, useState } from 'react';
import { initialOf } from '../lib/areas.ts';
import { picUrl } from '../lib/social.ts';

export function Face(p: {
  name: string;
  handle?: string;
  pic?: number;
  size?: 'sm' | 'big';
  fallback?: string;
  /** A picture's address given whole (your own, kept on this phone: social.ts myPic). */
  src?: string | null;
}): ReactNode {
  const [broken, setBroken] = useState<string | null>(null),
    url = p.src ?? (p.handle && p.pic ? picUrl(p.handle, p.pic) : null);
  return (
    <span className={p.size ? `av ${p.size}` : 'av'} aria-hidden="true">
      {initialOf(p.name, p.fallback ?? '') || '·'}
      {url && broken !== url ? (
        <img src={url} alt="" loading="lazy" decoding="async" onError={() => setBroken(url)} />
      ) : null}
    </span>
  );
}
