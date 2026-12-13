import { type ReactNode, useState } from 'react';
import { friendsDot, picUrl, requestsWords, social } from '../lib/social.ts';
import { displayName, initialOf } from '../lib/areas.ts';
import { account } from '../lib/sync.ts';
import { go, type Group, groupOf, trackTab, ui } from '../lib/ui.ts';

/** The tabs (layout D, the owner, 13 Dec): Home, Track and You, always the same three, whatever areas are on. Home
 *  holds Today and Feed; Track the areas switched on (it opens on the one used last); You is last, with the person's
 *  initial as its icon. Settings is not a tab: it opens from You's top bar. A follow request to answer puts a dot on
 *  Home (Friends is on Feed's top bar). */
const HomeIcon = <path d="M4 11l8-7 8 7M6 9.5V20h4.5v-5h3v5H18V9.5" />;
const TrackIcon = <path d="M4 6h16M4 12h16M4 18h10" />;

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
  const [broken, setBroken] = useState<string | null>(null);
  const me = social.loaded && !social.paused ? social.me : null,
    pic = me?.pic ? picUrl(me.handle, me.pic) : null,
    dot = friendsDot(),
    g = groupOf(ui.tab),
    track = trackTab();
  // The tab you are on again: back to its top, as tab bars do.
  const tap = (to: Group, open: () => void) => (): void => (g === to ? toTop() : open());
  return (
    <nav id="tabs" aria-label="Sections">
      <div>
        <button
          type="button"
          className={`t-home${g === 'home' ? ' on' : ''}`}
          aria-current={g === 'home' ? 'page' : undefined}
          // With requests to answer, it says so (they are on Feed).
          aria-label={dot ? `Home, ${requestsWords()}` : undefined}
          // Home opens on Today (Feed is a segment away).
          onClick={tap('home', () => go('today'))}
        >
          <span className="tabic" aria-hidden="true">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              {HomeIcon}
            </svg>
            {dot ? <span className="tabdot" /> : null}
          </span>
          Home
        </button>
        {/* Always there (three tabs, whatever is on): with no area on, it opens What you track to switch one on. */}
        <button
          type="button"
          className={`t-track${g === 'track' ? ' on' : ''}`}
          aria-current={g === 'track' ? 'page' : undefined}
          onClick={tap('track', () => (track ? go(track) : go('more', 'track')))}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            {TrackIcon}
          </svg>
          Track
        </button>
        <button
          type="button"
          className={`t-you${g === 'you' ? ' on' : ''}`}
          aria-current={g === 'you' ? 'page' : undefined}
          onClick={tap('you', () => go('you'))}
        >
          {/* The initial (or a person, with no name or account to take one from) is drawn, not read: the tab says You. */}
          <span className="avt" aria-hidden="true">
            {initialOf(displayName(), account) || <MeIcon />}
            {/* Your photo, once you have one (the owner, 13 Dec), over the initial. */}
            {pic && broken !== pic ? (
              // A picture that won't load leaves the initial (as Face does).
              <img src={pic} alt="" decoding="async" onError={() => setBroken(pic)} />
            ) : null}
          </span>
          You
        </button>
      </div>
    </nav>
  );
}
