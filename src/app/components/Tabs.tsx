import type { ReactNode } from 'react';
import { tabShown } from '../lib/plan.ts';
import { go, type Tab, ui } from '../lib/ui.ts';

/** The five sections, less any switched off. Settings is not a tab: it opens over them from the initial button at the
 *  top of each tab, and the bar is hidden while it is open. */
const TABS: { t: Tab; l: string; icon: ReactNode }[] = [
  { t: 'today', l: 'Today', icon: <path d="M4 11l8-7 8 7M6 9.5V20h4.5v-5h3v5H18V9.5" /> },
  {
    t: 'study',
    l: 'Study',
    icon: (
      <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5zM20 5.5A1.5 1.5 0 0 0 18.5 4H13v16h5.5a1.5 1.5 0 0 0 1.5-1.5z" />
    ),
  },
  { t: 'gym', l: 'Train', icon: <path d="M3 9v6M6.5 6v12M17.5 6v12M21 9v6M6.5 12h11" /> },
  {
    t: 'food',
    l: 'Eat',
    icon: <path d="M4 11h16a8 8 0 0 1-16 0zM9 7.5c0-1.5 1.5-1.5 1.5-3M13.5 7.5c0-1.5 1.5-1.5 1.5-3" />,
  },
  { t: 'progress', l: 'Progress', icon: <path d="M5 20V11M11 20V5M17 20v-6M21 20H3" /> },
];

function toTop(): void {
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({ top: 0, behavior: still ? 'auto' : 'smooth' });
}

export function Tabs(): ReactNode {
  return (
    <nav id="tabs" aria-label="Sections">
      <div>
        {TABS.filter((x) => tabShown(x.t)).map((x) => (
          <button
            type="button"
            key={x.t}
            className={`t-${x.t}${ui.tab === x.t ? ' on' : ''}`}
            aria-current={ui.tab === x.t ? 'page' : undefined}
            // The tab you are on again: back to its top, as tab bars do.
            onClick={() => (ui.tab === x.t ? toTop() : go(x.t))}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              {x.icon}
            </svg>
            {x.l}
          </button>
        ))}
      </div>
    </nav>
  );
}
