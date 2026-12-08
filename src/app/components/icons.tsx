// The app's small icons, all drawn at one stroke weight. Each is decorative (aria-hidden): the
// button it sits in carries the words.
import type { ReactNode } from 'react';

const Svg = ({ d, className = 'ic' }: { d: string; className?: string }): ReactNode => (
  <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
    <path d={d} />
  </svg>
);
export const ChevronLeft = (): ReactNode => <Svg d="M15 5l-7 7 7 7" />;
export const ChevronRight = (): ReactNode => <Svg d="M9 5l7 7-7 7" />;
export const Plus = (): ReactNode => <Svg d="M12 5v14M5 12h14" />;
export const Minus = (): ReactNode => <Svg d="M5 12h14" />;
