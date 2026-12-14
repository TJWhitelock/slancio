import { type ReactNode, useState } from 'react';
import { friendsDot, myPic, newWords } from '../lib/social.ts';
import { displayName, initialOf } from '../lib/areas.ts';
import { account } from '../lib/sync.ts';
import { go, type Group, groupOf, healthTab, isAreaOn, ui } from '../lib/ui.ts';

/** The tabs (the owner, 13 Dec): Home (Today and Feed), Health (Exercise and Nutrition, opening on the one used last;
 *  called Health with one of them on), Study, and You last, with the person's initial or picture as its icon. Health
 *  and Study show only when something in them is on, so with nothing on the bar is Home and You. Settings is not a
 *  tab: it opens from You's top bar. Something new on Feed puts a dot on Home (Friends is on Feed's top bar). */
const HomeIcon = <path d="M4 11l8-7 8 7M6 9.5V20h4.5v-5h3v5H18V9.5" />;
const HealthIcon = (
  <path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.3a4.3 4.3 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20zM7.5 12.5h3l1.2-2.5 1.8 4 1.1-1.5h2" />
);
const StudyIcon = (
  <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5zM20 5.5A1.5 1.5 0 0 0 18.5 4H13v16h5.5a1.5 1.5 0 0 0 1.5-1.5z" />
);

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
  // Your picture, shown at once from this phone's copy while Friends loads (the owner, 13 Dec).
  const pic = myPic(),
    dot = friendsDot(),
    g = groupOf(ui.tab),
    health = healthTab(),
    study = isAreaOn('study');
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
          aria-label={dot ? `Home, ${newWords()}` : undefined}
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
        {health ? (
          <button
            type="button"
            className={`t-health${g === 'health' ? ' on' : ''}`}
            aria-current={g === 'health' ? 'page' : undefined}
            onClick={tap('health', () => go(health))}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              {HealthIcon}
            </svg>
            Health
          </button>
        ) : null}
        {study ? (
          <button
            type="button"
            className={`t-study${g === 'study' ? ' on' : ''}`}
            aria-current={g === 'study' ? 'page' : undefined}
            onClick={tap('study', () => go('study'))}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              {StudyIcon}
            </svg>
            Study
          </button>
        ) : null}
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
