// The app's small icons, all drawn at one stroke weight. Each is decorative (aria-hidden): the
// button it sits in carries the words.
import type { ReactNode } from 'react';

const Svg = ({ d, className = 'ic', children }: { d: string; className?: string; children?: ReactNode }): ReactNode => (
  <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
    <path d={d} />
    {children}
  </svg>
);
export const ChevronLeft = (): ReactNode => <Svg d="M15 5l-7 7 7 7" />;
export const ChevronRight = (): ReactNode => <Svg d="M9 5l7 7-7 7" />;
export const ChevronDown = (): ReactNode => <Svg d="M6 9l6 6 6-6" />;
export const ChevronUp = (): ReactNode => <Svg d="M6 15l6-6 6 6" />;
/** "How to do it": a play triangle (Lucide's play, ISC licence). */
export const Play = (): ReactNode => <Svg d="M7 4.5v15l12-7.5z" />;
export const Plus = (): ReactNode => <Svg d="M12 5v14M5 12h14" />;
export const Minus = (): ReactNode => <Svg d="M5 12h14" />;
/** A circled "i", for a button that explains a screen. */
export const Info = (): ReactNode => (
  <Svg d="M12 11v5.5M12 7.6v.1">
    <circle cx="12" cy="12" r="9" />
  </Svg>
);

/* Row icons for Settings and the rows that open a feature (review V9): Lucide shapes (ISC licence), copied as paths
   so there is no dependency. Drawn in a 30px tile by `.itile`. */
export const Sliders = (): ReactNode => (
  <Svg d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1">
    <circle cx="15" cy="6" r="2" />
    <circle cx="9" cy="12" r="2" />
    <circle cx="17" cy="18" r="2" />
  </Svg>
);
export const Clock = (): ReactNode => (
  <Svg d="M12 7v5l3 2">
    <circle cx="12" cy="12" r="9" />
  </Svg>
);
export const Dumbbell = (): ReactNode => <Svg d="M6.5 6.5v11M17.5 6.5v11M3 9.5v5M21 9.5v5M6.5 12h11" />;
export const Utensils = (): ReactNode => (
  <Svg d="M5 3v6a2.5 2.5 0 0 0 5 0V3M7.5 11.5V21M7.5 3v5M17 3c-2 1.6-3 4.2-3 7.5V13h3zM17 13v8" />
);
export const Target = (): ReactNode => (
  <Svg d="M12 12h.01">
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="5" />
  </Svg>
);
export const Repeat = (): ReactNode => (
  <Svg d="M17 2l4 4-4 4M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v1a4 4 0 0 1-4 4H3" />
);
/** Appearance: a circle, half filled. */
export const Contrast = (): ReactNode => (
  <Svg d="M12 3a9 9 0 0 0 0 18z" className="ic half">
    <circle cx="12" cy="12" r="9" />
  </Svg>
);
export const Bell = (): ReactNode => (
  <Svg d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0" />
);
export const Calendar = (): ReactNode => (
  <Svg d="M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" />
);
export const Download = (): ReactNode => <Svg d="M12 3v12M7 10l5 5 5-5M5 21h14" />;
export const Upload = (): ReactNode => <Svg d="M12 15V3M7 8l5-5 5 5M5 21h14" />;
export const Shield = (): ReactNode => <Svg d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />;
export const LogOut = (): ReactNode => <Svg d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />;
export const Book = (): ReactNode => (
  <Svg d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20" />
);
export const Copy = (): ReactNode => (
  <Svg d="M4 16a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2">
    <rect x="8" y="8" width="14" height="14" rx="2" />
  </Svg>
);
export const Table = (): ReactNode => (
  <Svg d="M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM3 9h18M3 15h18M9 3v18" />
);
export const Share = (): ReactNode => <Svg d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M16 6l-4-4-4 4M12 2v13" />;
export const Reset = (): ReactNode => <Svg d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5" />;
export const Trash = (): ReactNode => (
  <Svg d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
);
export const Lightbulb = (): ReactNode => (
  <Svg d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5M9 18h6M10 22h4" />
);
export const Basket = (): ReactNode => (
  <Svg d="M2 3h2l2.7 12.4a2 2 0 0 0 2 1.6h9.7a2 2 0 0 0 2-1.6L22 7H5.1">
    <circle cx="8" cy="21" r="1" />
    <circle cx="19" cy="21" r="1" />
  </Svg>
);
export const Clipboard = (): ReactNode => (
  <Svg d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M12 11h4M12 16h4M8 11h.01M8 16h.01">
    <rect x="8" y="2" width="8" height="4" rx="1" />
  </Svg>
);
