import type { ReactNode } from 'react';
import { go, type Tab, ui } from '../lib/ui.ts';

const TABS: { t: Tab; l: string; icon: ReactNode }[] = [
  {
    t: 'today',
    l: 'Today',
    icon: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M8 12.5l3 3 5-6" />
      </>
    ),
  },
  { t: 'gym', l: 'Gym', icon: <path d="M3 9v6M6.5 6v12M17.5 6v12M21 9v6M6.5 12h11" /> },
  {
    t: 'food',
    l: 'Food',
    icon: <path d="M4 11h16a8 8 0 0 1-16 0zM9 7.5c0-1.5 1.5-1.5 1.5-3M13.5 7.5c0-1.5 1.5-1.5 1.5-3" />,
  },
  { t: 'progress', l: 'Progress', icon: <path d="M5 20V11M11 20V5M17 20v-6M21 20H3" /> },
  {
    t: 'more',
    l: 'Settings',
    icon: (
      <>
        <path d="M4 7h9M19 7h1M4 17h1M11 17h9" />
        <circle cx="16" cy="7" r="2.5" />
        <circle cx="8" cy="17" r="2.5" />
      </>
    ),
  },
];

export function Tabs(): ReactNode {
  return (
    <nav id="tabs" aria-label="Sections">
      <div>
        {TABS.map((x) => (
          <button
            type="button"
            key={x.t}
            className={ui.tab === x.t ? 'on' : ''}
            aria-current={ui.tab === x.t ? 'page' : undefined}
            onClick={() => go(x.t)}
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
