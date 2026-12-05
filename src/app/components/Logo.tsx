import type { ReactNode } from 'react';

/** The Slancio mark ("Leap"). Change the two colours here to restyle it everywhere in the app. */
export const LOGO = { ground: '#6b2d5c', mark: '#FBF3EA' };

export function Logo({ size = 40, rounded = true }: { size?: number; rounded?: boolean }): ReactNode {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" role="img" aria-label="Slancio">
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
