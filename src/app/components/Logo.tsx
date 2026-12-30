import type { ReactNode } from 'react';

/** The Slancio mark ("Leap"). Change the two colours here to restyle it everywhere in the app. */
export const LOGO = { ground: '#6b2d5c', mark: '#FBF3EA' };

/** The mark alone is drawn, not read: the name is beside it as text (Wordmark), wherever it shows. */
export function Logo({ size = 40, rounded = true }: { size?: number; rounded?: boolean }): ReactNode {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <rect width="100" height="100" rx={rounded ? 22 : 0} fill={LOGO.ground} />
      <g fill="none" stroke={LOGO.mark} strokeLinecap="round" strokeLinejoin="round">
        <path
          d="M66 31 C58 21 35 23 37 37 C39 49 66 48 63 63 C60 78 35 79 29 68"
          strokeWidth="10"
          transform="skewX(-10) translate(9 0)"
        />
        <path d="M13 42 H23 M10 58 H20" strokeWidth="6" opacity=".55" />
      </g>
    </svg>
  );
}

/** The icon with "Slancio" beside it as text, on one line (Tom, 30 Dec: before signing in, the name wasn't shown). */
export function Wordmark({ size = 40 }: { size?: number }): ReactNode {
  return (
    <div className="wordmark">
      <Logo size={size} />
      <span className="wmtext">Slancio</span>
    </div>
  );
}
