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
/* The segments' icons (13 Dec, as You's tabs have): Today, Feed, and the three areas (the old bottom tabs' icons). */
export const SegToday = (): ReactNode => <Svg d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4" />;
export const SegFeed = (): ReactNode => <Svg d="M4 4h16v7H4zM4 15h16M4 19h11" />;
export const SegExercise = (): ReactNode => <Svg d="M3 9v6M6.5 6v12M17.5 6v12M21 9v6M6.5 12h11" />;
export const SegStudy = (): ReactNode => (
  <Svg d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5zM20 5.5A1.5 1.5 0 0 0 18.5 4H13v16h5.5a1.5 1.5 0 0 0 1.5-1.5z" />
);
export const SegDiet = (): ReactNode => (
  <Svg d="M4 11h16a8 8 0 0 1-16 0zM9 7.5c0-1.5 1.5-1.5 1.5-3M13.5 7.5c0-1.5 1.5-1.5 1.5-3" />
);
export const ChevronRight = (): ReactNode => <Svg d="M9 5l7 7-7 7" />;
export const ChevronDown = (): ReactNode => <Svg d="M6 9l6 6 6-6" />;
export const ChevronUp = (): ReactNode => <Svg d="M6 15l6-6 6 6" />;
/** "How to do it": a play triangle (Lucide's play, ISC licence). */
export const Play = (): ReactNode => <Svg d="M7 4.5v15l12-7.5z" />;
export const Plus = (): ReactNode => <Svg d="M12 5v14M5 12h14" />;
/** Shuffle: another meal idea. */
export const Shuffle = (): ReactNode => <Svg d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5" />;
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
/** Goals: a flag (Lucide's flag shape). */
export const Flag = (): ReactNode => <Svg d="M4 22V4M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1" />;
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
/** Phase J: Settings' "Seasonal fun" row. */
export const Sparkle = (): ReactNode => (
  <Svg d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 3v4M17 5h4M5 17v4M3 19h4" />
);
/* Phase L2, the Settings groups: Lucide's heart, footprints, moon and user (ISC licence). */
export const Heart = (): ReactNode => (
  <Svg d="M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7z" />
);
export const Footprints = (): ReactNode => (
  <Svg d="M4 16v-2.4C4 11.5 3 10.5 3 8c0-2.7 1.5-6 4.5-6C9.4 2 10 3.8 10 5.5c0 3.1-2 5.7-2 8.7V16a2 2 0 1 1-4 0zM20 20v-2.4c0-2.1 1-3.1 1-5.6 0-2.7-1.5-6-4.5-6C14.6 6 14 7.8 14 9.5c0 3.1 2 5.7 2 8.7V20a2 2 0 1 0 4 0zM16 17h4M4 13h4" />
);
export const Moon = (): ReactNode => <Svg d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z" />;
export const User = (): ReactNode => (
  <Svg d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2">
    <circle cx="12" cy="7" r="4" />
  </Svg>
);
/* Phase L4: a fixed cardio session's pin, the drag handle of "Your own" split's rows, and moving to another day
   (Lucide's pin, grip-vertical and arrow-right-left, ISC licence). */
export const Pin = (): ReactNode => (
  <Svg d="M12 17v5M9 10.8a2 2 0 0 1-1.1 1.8l-1.8.9A2 2 0 0 0 5 15.2V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.8a2 2 0 0 0-1.1-1.8l-1.8-.9A2 2 0 0 1 15 10.8V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
);
export const Grip = (): ReactNode => (
  <svg className="ic grip" viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="9" cy="6" r="1.4" />
    <circle cx="15" cy="6" r="1.4" />
    <circle cx="9" cy="12" r="1.4" />
    <circle cx="15" cy="12" r="1.4" />
    <circle cx="9" cy="18" r="1.4" />
    <circle cx="15" cy="18" r="1.4" />
  </svg>
);
export const MoveDay = (): ReactNode => <Svg d="M8 3 4 7l4 4M4 7h16M16 21l4-4-4-4M20 17H4" />;
/** The top bar's shortcuts (the owner's navigation, 11 Dec): Settings, workout history, the cardio plan. */
/** Settings: a cog, a toothed ring round a circle (Lucide's settings, ISC licence). Rays round a circle read as a sun
 *  or a light and dark switch (owner, 12 Dec). */
export const Gear = (): ReactNode => (
  <Svg d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z">
    <circle cx="12" cy="12" r="3" />
  </Svg>
);
/** Kudos (a heart, filled when given) and comments (a speech bubble), on a post. */
export const Kudos = ({ on }: { on: boolean }): ReactNode => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className={on ? 'ic heart on' : 'ic heart'}>
    <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />
  </svg>
);
export const Bubble = (): ReactNode => <Svg d="M4 5h16v11H9l-5 4z" />;
/** You's tabs (12 Dec): Progress as rising bars, Activity as a pulse line (Lucide's chart-column and activity, ISC
 *  licence); the Logbook is the Book. */
export const BarChart = (): ReactNode => <Svg d="M5 20V10M12 20V4M19 20v-7" />;
export const Activity = (): ReactNode => <Svg d="M3 12h4l3-7 4 14 3-7h4" />;
export const History = (): ReactNode => <Svg d="M4 12a8 8 0 1 0 2.5-5.8M4 4v4h4M12 8v4l3 2" />;
export const Route = (): ReactNode => (
  <Svg d="M8 18h7a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h7">
    <circle cx="6" cy="18" r="2" />
    <circle cx="18" cy="6" r="2" />
  </Svg>
);
/* Social, stage 1: Friends (Lucide's users) and the search box's magnifier (Lucide's search), ISC licence. */
export const People = (): ReactNode => (
  <Svg d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75">
    <circle cx="9" cy="7" r="4" />
  </Svg>
);
/** A camera: your profile picture can be changed (the badge on You's picture). */
export const Camera = (): ReactNode => (
  <Svg d="M4 8h3l2-3h6l2 3h3v11H4z">
    <circle cx="12" cy="13" r="3.5" />
  </Svg>
);
export const Search = (): ReactNode => (
  <Svg d="m21 21-4.3-4.3">
    <circle cx="11" cy="11" r="8" />
  </Svg>
);
