// The bar at the top of a pushed page (a Settings page, Pick a programme, Meal ideas, the shopping list): a back
// chevron, the page's title in the middle, and room for one action at the end. It stays at the top as the page
// scrolls, so the way back is always in reach.
import type { ReactNode } from 'react';
import { back, backTitle, closeSettings } from '../lib/ui.ts';
import { ChevronLeft } from './icons.tsx';

export function NavBar({ title, trailing }: { title: string; trailing?: ReactNode }): ReactNode {
  return (
    <header className="navbar">
      <button
        type="button"
        className="iconbtn"
        aria-label={`Back to ${backTitle()}`}
        // The second click of a double tap (detail 2) would go back a second page.
        onClick={(e) => {
          if (e.detail < 2) back();
        }}
      >
        <ChevronLeft />
      </button>
      <h1 tabIndex={-1}>{title}</h1>
      <span className="trail">{trailing}</span>
    </header>
  );
}

/** The top of Settings itself: Done at the end (where the initial button was), then the large title. */
export function SettingsBar(): ReactNode {
  return (
    <>
      <header className="navbar">
        <span />
        <span />
        <span className="trail">
          <button type="button" className="textbtn" onClick={closeSettings}>
            Done
          </button>
        </span>
      </header>
      <h1 className="title1" tabIndex={-1}>
        Settings
      </h1>
    </>
  );
}
