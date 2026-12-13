import type { ReactNode } from 'react';
import { tabShown } from '../lib/plan.ts';
import { friendsDot, requestsWords } from '../lib/social.ts';
import { displayName, initialOf } from '../lib/areas.ts';
import { account } from '../lib/sync.ts';
import { go, type TabName, ui } from '../lib/ui.ts';

/** The tabs (the owner's navigation, 11 Dec): Today, an area tab for each area switched on, and You, always last, with
 *  the person's initial as its icon. Settings is not a tab: it opens from You's top bar, and the bar is hidden while it
 *  is open. Friends opens from You's top bar too (13 Dec), so a follow request to answer puts a dot on You. */
const TABS: { t: TabName; l: string; icon: ReactNode }[] = [
  { t: 'today', l: 'Today', icon: <path d="M4 11l8-7 8 7M6 9.5V20h4.5v-5h3v5H18V9.5" /> },
  { t: 'gym', l: 'Exercise', icon: <path d="M3 9v6M6.5 6v12M17.5 6v12M21 9v6M6.5 12h11" /> },
  {
    t: 'study',
    l: 'Study',
    icon: (
      <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5zM20 5.5A1.5 1.5 0 0 0 18.5 4H13v16h5.5a1.5 1.5 0 0 0 1.5-1.5z" />
    ),
  },
  {
    t: 'food',
    l: 'Diet',
    icon: <path d="M4 11h16a8 8 0 0 1-16 0zM9 7.5c0-1.5 1.5-1.5 1.5-3M13.5 7.5c0-1.5 1.5-1.5 1.5-3" />,
  },
];

const MeIcon = (): ReactNode => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="9" r="3.5" />
    <path d="M5 19c1.5-3 4-4.5 7-4.5s5.5 1.5 7 4.5" />
  </svg>
);

function toTop(): void {
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({ top: 0, behavior: still ? 'auto' : 'smooth' });
}

export function Tabs(): ReactNode {
  const dot = friendsDot();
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
        <button
          type="button"
          className={`t-you${ui.tab === 'you' ? ' on' : ''}`}
          aria-current={ui.tab === 'you' ? 'page' : undefined}
          // With requests to answer, it says so (Friends is on You's top bar).
          aria-label={dot ? `You, ${requestsWords()}` : undefined}
          onClick={() => (ui.tab === 'you' ? toTop() : go('you'))}
        >
          {/* The initial (or a person, with no name or account to take one from) is drawn, not read: the tab says You. */}
          <span className="avt" aria-hidden="true">
            {initialOf(displayName(), account) || <MeIcon />}
            {dot ? <span className="tabdot" /> : null}
          </span>
          You
        </button>
      </div>
    </nav>
  );
}
